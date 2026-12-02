from collections import defaultdict
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Count, DecimalField, ExpressionWrapper, F, Q, Sum
from django.db.models.functions import Coalesce, Trim

from .models import DataImport, ProcurementItem

DATA_TYPES = tuple(key for key, _ in DataImport.DATA_TYPE_CHOICES)
ZERO = Decimal(0)


@dataclass
class _Totals:
    rows: int = 0
    priced_rows: int = 0
    amount: Decimal = ZERO
    quantity: Decimal | None = None
    weighted_cost: Decimal = ZERO
    priced_quantity: Decimal = ZERO

    def add(self, row: dict) -> None:
        self.rows += row["rows"]
        self.priced_rows += row["priced_rows"]
        self.amount += row["amount"] or ZERO
        if row["quantity_total"] is not None:
            self.quantity = (self.quantity or ZERO) + row["quantity_total"]
        self.weighted_cost += row["weighted_cost"] or ZERO
        self.priced_quantity += row["priced_quantity"] or ZERO

    def money(self, has_source: bool) -> Decimal | None:
        # Нет строк в известном источнике — 0; нет источника или цены — неизвестно.
        if self.priced_rows or (has_source and not self.rows):
            return self.amount
        return None

    def average_price(self) -> Decimal | None:
        return self.weighted_cost / self.priced_quantity if self.priced_quantity else None


def _rounded(value: Decimal | None, places: int = 2) -> Decimal | None:
    if value is None:
        return None
    return value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def _percent(value: Decimal | int | None, base: Decimal | int | None) -> Decimal | None:
    return Decimal(value) * 100 / base if value is not None and base else None


def _price_change(price: Decimal | None, base: Decimal | None) -> Decimal | None:
    if price is None or base is None or base <= 0:
        return None
    return _percent(price - base, base)


def _by_type() -> defaultdict:
    return defaultdict(_Totals)


def _amounts(totals, sources: set) -> dict:
    return {kind: totals[kind].money(kind in sources) for kind in DATA_TYPES}


def _rounded_amounts(amounts: dict) -> dict:
    return {kind: _rounded(value) for kind, value in amounts.items()}


def _grouped_rows(items, destination, purpose):
    unit_cost = ExpressionWrapper(F("unit_price") * F("quantity"), output_field=DecimalField())
    # Для оборота важна итоговая сумма из Excel, для цены — цена за единицу.
    items = items.order_by().annotate(
        year=F("data_import__year"),
        data_type=F("data_import__data_type"),
        item_name=Trim("nomenclature"),
        item_unit=Trim("unit"),
        item_destination=Trim("destination"),
        item_purpose=Trim("purpose"),
        row_amount=Coalesce("total_amount", unit_cost),
    )
    if destination is not None:
        items = items.filter(item_destination=destination)
    if purpose is not None:
        items = items.filter(item_purpose=purpose)

    price_rows = Q(quantity__gt=0) & (Q(unit_price__isnull=False) | Q(total_amount__isnull=False))
    return items.values(
        "year", "data_type", "item_name", "item_unit", "item_destination", "item_purpose",
    ).annotate(
        rows=Count("pk"),
        priced_rows=Count("row_amount"),
        amount=Sum("row_amount"),
        quantity_total=Sum("quantity"),
        weighted_cost=Sum(Coalesce(unit_cost, "total_amount"), filter=price_rows),
        priced_quantity=Sum("quantity", filter=price_rows),
    ).iterator(chunk_size=2000)


def _ranked(amounts: dict) -> list:
    return sorted(amounts.items(), key=lambda item: (-item[1], item[0]))


def _cost_charts(destination_items, purpose_costs, item_costs, purchased) -> dict:
    treemap = []
    destination_costs = {key: sum(items.values(), ZERO) for key, items in destination_items.items()}
    for destination, cost in _ranked(destination_costs):
        treemap.append({
            "destination": destination,
            "amount": _rounded(cost),
            "items": [
                {"nomenclature": name, "amount": _rounded(amount), "share_percent": _rounded(_percent(amount, cost))}
                for name, amount in _ranked(destination_items[destination])
            ],
        })

    def purpose_slice(purpose, amount):
        return {"purpose": purpose, "amount": _rounded(amount), "share_percent": _rounded(_percent(amount, purchased))}

    ranked_purposes = _ranked(purpose_costs)
    donut = [{**purpose_slice(purpose, amount), "items": []} for purpose, amount in ranked_purposes[:7]]
    others = ranked_purposes[7:]
    if others:
        donut.append({
            **purpose_slice(None, sum((amount for _, amount in others), ZERO)),
            "items": [purpose_slice(purpose, amount) for purpose, amount in others],
        })

    cumulative = ZERO
    pareto_items = []
    for name, amount in _ranked(item_costs)[:15]:
        cumulative += amount
        pareto_items.append({
            "nomenclature": name,
            "amount": _rounded(amount),
            "cumulative_percent": _rounded(_percent(cumulative, purchased)),
        })
    return {"treemap": treemap, "donut": donut, "pareto": {"threshold_percent": 80, "items": pareto_items}}


def _heatmap(by_destination, sources) -> list[dict]:
    cells = []
    for destination, totals in sorted(by_destination.items()):
        amounts = _amounts(totals, sources)
        peak = max((amount for amount in amounts.values() if amount is not None), default=ZERO)
        normalized = {
            kind: _rounded(value / peak if peak > 0 else ZERO, 4) if value is not None else None
            for kind, value in amounts.items()
        }
        cells.append({"destination": destination, "amounts": _rounded_amounts(amounts), "normalized": normalized})
    return cells


def _price_trends(history, years: list[int]) -> list[dict]:
    candidates = []
    for position, totals in history.items():
        prices = {year: total.average_price() for year, total in totals.items()}
        if any(price is not None for price in prices.values()):
            turnover = sum((total.amount for total in totals.values()), ZERO)
            candidates.append((-turnover, position, prices))
    return [
        {
            "nomenclature": name,
            "unit": unit,
            "points": [
                {
                    "year": year,
                    "price": _rounded(prices.get(year)),
                    "yoy_percent": _rounded(_price_change(prices.get(year), prices.get(year - 1))),
                }
                for year in years
            ],
        }
        for _, (name, unit), prices in sorted(candidates)[:5]
    ]


def _item_charts(by_item, planned_years, purchased_names, purchased_years) -> dict:
    scatter, quantities, coverage, alerts = [], [], [], []

    def alert(position, kind, severity, percent=None):
        alerts.append({**position, "kind": kind, "severity": severity, "percent": _rounded(percent)})

    for (name, unit), totals in sorted(by_item.items()):
        position = {"nomenclature": name, "unit": unit}
        counts = {kind: totals[kind].quantity for kind in DATA_TYPES}
        if any(quantity is not None for quantity in counts.values()):
            quantities.append({**position, **{kind: _rounded(qty, 4) for kind, qty in counts.items()}})

        planned_price = totals["planned"].average_price()
        purchased_price = totals["purchased"].average_price()
        if planned_price is not None and purchased_price is not None:
            deviation = _price_change(purchased_price, planned_price)
            scatter.append({
                **position,
                "planned_price": _rounded(planned_price),
                "purchased_price": _rounded(purchased_price),
                "deviation_percent": _rounded(deviation),
            })
            if deviation is not None and deviation > 20:
                alert(position, "overpayment", "critical", deviation)
            elif deviation is not None and deviation < -10:
                alert(position, "price_savings", "positive", deviation)

        purchased_qty, stock_qty = counts["purchased"], counts["stock"]
        if purchased_qty is not None or stock_qty is not None:
            share = _percent(stock_qty, purchased_qty) if purchased_qty and purchased_qty > 0 else None
            coverage.append({
                **position,
                "purchased_quantity": _rounded(purchased_qty, 4),
                "stock_quantity": _rounded(stock_qty, 4),
                "coverage_percent": _rounded(share),
            })
            if share is not None and share > 50:
                alert(position, "stock_excess", "warning", share)

    for name, years in planned_years.items():
        # Не делаем вывод о недозакупке, пока нет факта за годы этой позиции.
        if name not in purchased_names and years <= purchased_years:
            alert({"nomenclature": name, "unit": None}, "not_purchased", "warning")

    priority = {"critical": 0, "warning": 1, "positive": 2}
    alerts.sort(key=lambda item: (priority[item["severity"]], item["nomenclature"], item["unit"] or "", item["kind"]))
    coverage.sort(key=lambda item: (item["coverage_percent"] is None, -(item["coverage_percent"] or ZERO)))
    return {"quantities": quantities, "scatter": scatter, "stock_coverage": coverage, "alerts": alerts}


def _gauges(amounts, savings, planned_names, purchased_names, sources) -> dict:
    def gauge(value, in_range):
        return {"percent": _rounded(value), "in_range": in_range(value) if value is not None else None}

    return {
        # В ТЗ явно указано «план / факт», а не «факт / план».
        "budget_execution": gauge(_percent(amounts["planned"], amounts["purchased"]), lambda p: 90 <= p <= 105),
        "item_execution": gauge(
            _percent(len(planned_names & purchased_names), len(planned_names)) if "purchased" in sources else None,
            lambda p: p > 85,
        ),
        "stock_share": gauge(_percent(amounts["stock"], amounts["purchased"]), lambda p: p < 20),
        "savings": gauge(_percent(savings, amounts["planned"]), lambda p: p > 0),
    }


def build_dashboard(*, year=None, data_type=None, destination=None, purpose=None) -> dict:
    filters = {}
    if year:
        filters["year__in"] = year
    if data_type:
        filters["data_type"] = data_type

    sources = defaultdict(set)
    for period, kind in DataImport.objects.filter(**filters).order_by().values_list("year", "data_type").distinct():
        sources[period].add(kind)
    available_types = set().union(*sources.values())
    purchased_years = {period for period, kinds in sources.items() if "purchased" in kinds}

    overall = _by_type()
    by_year, by_destination, by_item = (defaultdict(_by_type) for _ in range(3))
    planned_years, purchased_names, purposes = defaultdict(set), set(), set()
    item_costs, purpose_costs = defaultdict(Decimal), defaultdict(Decimal)
    destination_items = defaultdict(lambda: defaultdict(Decimal))
    price_history = defaultdict(lambda: defaultdict(_Totals))
    items = ProcurementItem.objects.filter(**{f"data_import__{key}": value for key, value in filters.items()})
    for row in _grouped_rows(items, destination, purpose):
        kind, period = row["data_type"], row["year"]
        dest, goal, name = row["item_destination"], row["item_purpose"], row["item_name"]
        position = (name, row["item_unit"])
        purposes.add(goal)
        for totals in (overall, by_year[period], by_destination[dest], by_item[position]):
            totals[kind].add(row)
        if kind == "planned":
            planned_years[name].add(period)
        elif kind == "purchased":
            purchased_names.add(name)
            if row["amount"] is not None:
                item_costs[name] += row["amount"]
                purpose_costs[goal] += row["amount"]
                destination_items[dest][name] += row["amount"]
            if period is not None:
                price_history[position][period].add(row)

    amounts = _amounts(overall, available_types)
    planned, purchased = amounts["planned"], amounts["purchased"]
    savings = planned - purchased if planned is not None and purchased is not None else None
    years = sorted(period for period in sources if period is not None)
    grouped_years = [*years, None] if None in sources else years
    return {
        "options": {"years": years, "destinations": sorted(by_destination), "purposes": sorted(purposes)},
        "summary": {
            **_rounded_amounts(amounts),
            "savings": _rounded(savings),
            "positions": len({name for name, _ in by_item}),
            "rows": sum(total.rows for total in overall.values()),
            "unpriced_rows": sum(total.rows - total.priced_rows for total in overall.values()),
        },
        "grouped_bar": [
            {"year": period, **_rounded_amounts(_amounts(by_year[period], sources[period]))}
            for period in grouped_years
        ],
        "waterfall": [
            {"step": "planned", "amount": _rounded(planned)},
            {"step": "purchased", "amount": _rounded(-purchased if purchased is not None else None)},
            {"step": "remaining", "amount": _rounded(savings)},
        ],
        **_cost_charts(destination_items, purpose_costs, item_costs, purchased),
        "heatmap": _heatmap(by_destination, available_types),
        **_item_charts(by_item, planned_years, purchased_names, purchased_years),
        "price_trends": _price_trends(price_history, [period for period in years if period in purchased_years]),
        "gauges": _gauges(amounts, savings, set(planned_years), purchased_names, available_types),
    }
