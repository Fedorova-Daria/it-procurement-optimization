from rest_framework import serializers

from .models import DataImport


class AnalyticsQuerySerializer(serializers.Serializer):
    year = serializers.ListField(
        child=serializers.IntegerField(min_value=2000, max_value=2100),
        required=False,
        allow_empty=False,
        help_text="Годы импорта. Для нескольких лет повторите параметр year.",
    )
    data_type = serializers.ChoiceField(choices=DataImport.DATA_TYPE_CHOICES, required=False)
    destination = serializers.CharField(required=False, allow_blank=True, help_text="Точное значение направления.")
    purpose = serializers.CharField(required=False, allow_blank=True, help_text="Точное значение цели.")


class AnalyticsOptionsSerializer(serializers.Serializer):
    years = serializers.ListField(child=serializers.IntegerField())
    destinations = serializers.ListField(child=serializers.CharField(allow_blank=True))
    purposes = serializers.ListField(child=serializers.CharField(allow_blank=True))


class AnalyticsDataTypesSerializer(serializers.Serializer):
    planned = serializers.FloatField(allow_null=True)
    purchased = serializers.FloatField(allow_null=True)
    stock = serializers.FloatField(allow_null=True)


class AnalyticsSummarySerializer(AnalyticsDataTypesSerializer):
    savings = serializers.FloatField(allow_null=True)
    positions = serializers.IntegerField()
    rows = serializers.IntegerField()
    unpriced_rows = serializers.IntegerField()


class YearAmountsSerializer(AnalyticsDataTypesSerializer):
    year = serializers.IntegerField(allow_null=True)


class WaterfallStepSerializer(serializers.Serializer):
    step = serializers.ChoiceField(choices=["planned", "purchased", "remaining"])
    amount = serializers.FloatField(allow_null=True)


class TreemapItemSerializer(serializers.Serializer):
    nomenclature = serializers.CharField()
    amount = serializers.FloatField()
    share_percent = serializers.FloatField(allow_null=True)


class TreemapGroupSerializer(serializers.Serializer):
    destination = serializers.CharField(allow_blank=True)
    amount = serializers.FloatField()
    items = TreemapItemSerializer(many=True)


class PurposeAmountSerializer(serializers.Serializer):
    purpose = serializers.CharField(allow_blank=True, allow_null=True)
    amount = serializers.FloatField()
    share_percent = serializers.FloatField(allow_null=True)


class DonutSliceSerializer(PurposeAmountSerializer):
    items = PurposeAmountSerializer(many=True)


class HeatmapRowSerializer(serializers.Serializer):
    destination = serializers.CharField(allow_blank=True)
    amounts = AnalyticsDataTypesSerializer()
    normalized = AnalyticsDataTypesSerializer()


class ParetoItemSerializer(serializers.Serializer):
    nomenclature = serializers.CharField()
    amount = serializers.FloatField()
    cumulative_percent = serializers.FloatField(allow_null=True)


class ParetoSerializer(serializers.Serializer):
    threshold_percent = serializers.IntegerField()
    items = ParetoItemSerializer(many=True)


class AnalyticsPositionSerializer(serializers.Serializer):
    nomenclature = serializers.CharField()
    unit = serializers.CharField(allow_blank=True)


class QuantityRowSerializer(AnalyticsPositionSerializer, AnalyticsDataTypesSerializer):
    pass


class ScatterPointSerializer(AnalyticsPositionSerializer):
    planned_price = serializers.FloatField()
    purchased_price = serializers.FloatField()
    deviation_percent = serializers.FloatField(allow_null=True)


class PriceTrendPointSerializer(serializers.Serializer):
    year = serializers.IntegerField()
    price = serializers.FloatField(allow_null=True)
    yoy_percent = serializers.FloatField(allow_null=True)


class PriceTrendSerializer(AnalyticsPositionSerializer):
    points = PriceTrendPointSerializer(many=True)


class GaugeSerializer(serializers.Serializer):
    percent = serializers.FloatField(allow_null=True)
    in_range = serializers.BooleanField(allow_null=True)


class DashboardGaugesSerializer(serializers.Serializer):
    budget_execution = GaugeSerializer()
    item_execution = GaugeSerializer()
    stock_share = GaugeSerializer()
    savings = GaugeSerializer()


class StockCoverageSerializer(AnalyticsPositionSerializer):
    purchased_quantity = serializers.FloatField(allow_null=True)
    stock_quantity = serializers.FloatField(allow_null=True)
    coverage_percent = serializers.FloatField(allow_null=True)


class ProcurementAlertSerializer(AnalyticsPositionSerializer):
    unit = serializers.CharField(allow_blank=True, allow_null=True)
    kind = serializers.ChoiceField(choices=["overpayment", "not_purchased", "stock_excess", "price_savings"])
    severity = serializers.ChoiceField(choices=["critical", "warning", "positive"])
    percent = serializers.FloatField(allow_null=True)


class AnalyticsResponseSerializer(serializers.Serializer):
    options = AnalyticsOptionsSerializer()
    summary = AnalyticsSummarySerializer()
    grouped_bar = YearAmountsSerializer(many=True)
    waterfall = WaterfallStepSerializer(many=True)
    treemap = TreemapGroupSerializer(many=True)
    donut = DonutSliceSerializer(many=True)
    heatmap = HeatmapRowSerializer(many=True)
    pareto = ParetoSerializer()
    quantities = QuantityRowSerializer(many=True)
    scatter = ScatterPointSerializer(many=True)
    price_trends = PriceTrendSerializer(many=True)
    gauges = DashboardGaugesSerializer()
    stock_coverage = StockCoverageSerializer(many=True)
    alerts = ProcurementAlertSerializer(many=True)
