import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  Treemap as TreemapChart,
  XAxis,
  YAxis,
} from 'recharts';

import * as procurementApi from '@/api/procurement';
import type {
  AnalyticsFilters,
  AnalyticsOptions,
  AnalyticsResponse,
  Gauge,
  ProcurementAlert,
} from '@/api/procurement';

// ---------------------------------------------------------------------------
// Форматирование
// ---------------------------------------------------------------------------

const compactFormatter = new Intl.NumberFormat('ru-RU', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

function fmtMoney(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  const abs = Math.abs(v).toLocaleString('ru-RU', { maximumFractionDigits: 0 });
  return `${v < 0 ? '−' : ''}${abs} ₽`;
}

function fmtCompact(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  return compactFormatter.format(v);
}

function fmtNumber(v: number | null | undefined, places = 2): string {
  if (v == null || Number.isNaN(v)) return '—';
  return v.toLocaleString('ru-RU', { maximumFractionDigits: places });
}

function fmtPercent(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;
}

// ---------------------------------------------------------------------------
// Палитра и подписи
// ---------------------------------------------------------------------------

const C = {
  planned: 'var(--teal)',
  purchased: 'var(--ink-soft)',
  stock: 'var(--amber)',
  danger: 'var(--danger)',
  amber: 'var(--amber)',
  teal: 'var(--teal)',
  ink: 'var(--ink)',
  inkSoft: 'var(--ink-soft)',
  inkMuted: 'var(--ink-muted)',
  mist: 'var(--mist-deep)',
};

const SERIES_PALETTE = [
  '#0d7a6f',
  '#c2372f',
  '#8a6d00',
  '#2a6f97',
  '#7b2d8e',
  '#5b5e70',
];

const tooltipStyle = {
  background: 'var(--paper)',
  border: '1px solid var(--line)',
  borderRadius: 10,
  boxShadow: 'var(--shadow-pop)',
  fontSize: 12,
  padding: '8px 10px',
} as const;

const ALERT_LABELS: Record<ProcurementAlert['kind'], string> = {
  overpayment: 'Переплата',
  not_purchased: 'Не закуплено',
  stock_excess: 'Избыток остатков',
  price_savings: 'Экономия по цене',
};

const ALERT_COLORS: Record<ProcurementAlert['severity'], string> = {
  critical: 'var(--danger)',
  warning: 'var(--amber)',
  positive: 'var(--teal)',
};

// ---------------------------------------------------------------------------
// Мелкие компоненты
// ---------------------------------------------------------------------------

function KpiCard({
  label,
  value,
  tone = 'default',
  hint,
}: {
  label: string;
  value: number | null | undefined;
  tone?: 'default' | 'teal' | 'danger' | 'amber';
  hint?: string;
}) {
  const color =
    tone === 'teal'
      ? 'var(--teal)'
      : tone === 'danger'
        ? 'var(--danger)'
        : tone === 'amber'
          ? 'var(--amber)'
          : 'var(--ink)';
  return (
    <div className='an-kpi'>
      <div className='an-kpi-label'>{label}</div>
      <div className='an-kpi-value' style={{ color }}>
        {fmtMoney(value)}
      </div>
      {hint && <div className='an-kpi-hint'>{hint}</div>}
    </div>
  );
}

function GaugeCard({
  label,
  gauge,
  target,
}: {
  label: string;
  gauge: Gauge;
  target: string;
}) {
  const value =
    gauge.percent == null ? null : Math.max(0, Math.min(100, gauge.percent));
  const ok = gauge.in_range === true;
  const color =
    gauge.in_range == null
      ? 'var(--ink-faint)'
      : ok
        ? 'var(--teal)'
        : 'var(--danger)';
  return (
    <div className='an-gauge-card'>
      <div className='an-gauge-title'>{label}</div>
      <div className='an-gauge-chart'>
        <ResponsiveContainer width='100%' height={140}>
          <RadialBarChart
            cx='50%'
            cy='80%'
            innerRadius='75%'
            outerRadius='100%'
            barSize={14}
            data={[{ name: label, value: value ?? 0 }]}
            startAngle={180}
            endAngle={0}
          >
            <PolarAngleAxis type='number' domain={[0, 100]} tick={false} />
            <RadialBar
              dataKey='value'
              background={{ fill: 'var(--mist-deep)' }}
              fill={color}
              cornerRadius={7}
            />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className='an-gauge-value' style={{ color }}>
          {fmtPercent(gauge.percent)}
        </div>
      </div>
      <div className='an-gauge-target'>Цель: {target}</div>
    </div>
  );
}

function AlertRow({ alert }: { alert: ProcurementAlert }) {
  const color = ALERT_COLORS[alert.severity];
  return (
    <div className='an-alert-row'>
      <span className='an-alert-dot' style={{ background: color }} />
      <span className='an-alert-name'>
        {alert.nomenclature}
        {alert.unit ? (
          <span className='an-alert-unit'> · {alert.unit}</span>
        ) : null}
      </span>
      <span className='an-alert-kind' style={{ color }}>
        {ALERT_LABELS[alert.kind]}
      </span>
      <span className='an-alert-value'>{fmtPercent(alert.percent)}</span>
    </div>
  );
}

function HeatCell({
  value,
  normalized,
}: {
  value: number | null | undefined;
  normalized: number | null | undefined;
}) {
  if (normalized == null) {
    return (
      <span className='an-heat-cell' style={{ color: 'var(--ink-faint)' }}>
        —
      </span>
    );
  }
  const alpha = 0.06 + normalized * 0.7;
  const color = normalized > 0.55 ? '#fff' : 'var(--ink)';
  return (
    <span
      className='an-heat-cell'
      style={{
        background: `rgba(13, 122, 111, ${alpha.toFixed(2)})`,
        color,
      }}
    >
      {fmtCompact(value)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Основной компонент
// ---------------------------------------------------------------------------

export default function AnalyticsSection() {
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [options, setOptions] = useState<AnalyticsOptions | null>(null);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Опции фильтров подтягиваем один раз без фильтров, чтобы не «сжимались».
  useEffect(() => {
    procurementApi
      .getAnalytics()
      .then((res) => setOptions(res.options))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    procurementApi
      .getAnalytics(filters)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || 'Не удалось загрузить аналитику');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, refreshKey]);

  // ---- data-memo -----------------------------------------------------------

  const barData = useMemo(
    () =>
      (data?.grouped_bar ?? []).map((row) => ({
        ...row,
        label: row.year != null ? String(row.year) : 'б/г',
      })),
    [data],
  );

  const waterfallData = useMemo(() => {
    if (!data) return [];
    const planned =
      data.waterfall.find((s) => s.step === 'planned')?.amount ?? 0;
    const purchasedAbs = Math.abs(
      data.waterfall.find((s) => s.step === 'purchased')?.amount ?? 0,
    );
    const remaining =
      data.waterfall.find((s) => s.step === 'remaining')?.amount ?? 0;
    return [
      {
        name: 'План',
        base: 0,
        value: planned,
        total: planned,
        fill: C.planned,
      },
      {
        name: 'Факт',
        base: Math.max(0, planned - purchasedAbs),
        value: purchasedAbs,
        total: -purchasedAbs,
        fill: C.danger,
      },
      {
        name: 'Остаток',
        base: 0,
        value: Math.abs(remaining),
        total: remaining,
        fill: remaining >= 0 ? C.teal : C.danger,
      },
    ];
  }, [data]);

  const treemapData = useMemo(() => {
    if (!data) return [];
    return data.treemap.map((group) => ({
      name: group.destination || '—',
      size: group.amount,
      children: group.items.map((item) => ({
        name: item.nomenclature,
        size: item.amount,
      })),
    }));
  }, [data]);

  const donutData = useMemo(() => {
    if (!data) return [];
    return data.donut.map((slice) => ({
      name: slice.purpose ?? 'Прочее',
      value: slice.amount,
      share: slice.share_percent,
    }));
  }, [data]);

  const paretoData = useMemo(() => data?.pareto.items ?? [], [data]);

  const scatterData = useMemo(
    () =>
      (data?.scatter ?? []).filter(
        (p) =>
          Number.isFinite(p.planned_price) &&
          Number.isFinite(p.purchased_price),
      ),
    [data],
  );

  const scatterBounds = useMemo(() => {
    if (!scatterData.length) return null;
    const all = scatterData.flatMap((p) => [
      p.planned_price,
      p.purchased_price,
    ]);
    const min = Math.min(...all);
    const max = Math.max(...all);
    return { min, max };
  }, [scatterData]);

  const priceTrendYears = useMemo(() => {
    const set = new Set<number>();
    data?.price_trends.forEach((trend) =>
      trend.points.forEach((point) => set.add(point.year)),
    );
    return Array.from(set).sort((a, b) => a - b);
  }, [data]);

  const priceTrendData = useMemo(() => {
    if (!data) return [];
    return priceTrendYears.map((year) => {
      const row: Record<string, number | null> & { year: number } = { year };
      data.price_trends.forEach((trend, i) => {
        const point = trend.points.find((p) => p.year === year);
        row[`series${i}`] = point?.price ?? null;
      });
      return row;
    });
  }, [data, priceTrendYears]);

  // ---- helpers -------------------------------------------------------------

  const toggleYear = (year: number) => {
    setFilters((prev) => {
      const current = prev.year ?? [];
      const next = current.includes(year)
        ? current.filter((y) => y !== year)
        : [...current, year];
      return { ...prev, year: next.length ? next : undefined };
    });
  };

  const updateFilter = <K extends keyof AnalyticsFilters>(
    key: K,
    value: AnalyticsFilters[K] | undefined,
  ) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value === undefined || value === '') delete next[key];
      else next[key] = value;
      return next;
    });
  };

  const resetFilters = () => setFilters({});

  const hasActiveFilters =
    !!filters.data_type ||
    !!filters.destination ||
    !!filters.purpose ||
    (filters.year && filters.year.length > 0);

  const isEmpty = data != null && data.summary.rows === 0;

  // ---- render --------------------------------------------------------------

  return (
    <div className='an-page'>
      <style>{ANALYTICS_CSS}</style>

      <div className='section-head'>
        <div>
          <h2>Аналитика</h2>
          <p>Дашборд по закупкам — витрина показателей и динамики расходов</p>
        </div>
        <button
          type='button'
          className='an-btn'
          onClick={() => setRefreshKey((k) => k + 1)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'an-spin' : ''} />
          Обновить
        </button>
      </div>

      {/* ---------------- Filters ---------------- */}
      <div className='an-filters'>
        <div className='an-filter-group an-filter-years'>
          <span className='an-filter-label'>Годы</span>
          <div className='an-chips'>
            {(options?.years ?? []).map((year) => {
              const active = (filters.year ?? []).includes(year);
              return (
                <button
                  type='button'
                  key={year}
                  className={`an-chip ${active ? 'is-active' : ''}`}
                  onClick={() => toggleYear(year)}
                >
                  {year}
                  {active && <X size={10} />}
                </button>
              );
            })}
            {!options?.years.length && (
              <span className='an-filter-empty'>—</span>
            )}
          </div>
        </div>

        <label className='an-filter-group'>
          <span className='an-filter-label'>Тип данных</span>
          <select
            value={filters.data_type ?? ''}
            onChange={(e) =>
              updateFilter(
                'data_type',
                (e.target.value || undefined) as AnalyticsFilters['data_type'],
              )
            }
          >
            <option value=''>Все типы</option>
            <option value='planned'>План</option>
            <option value='purchased'>Факт</option>
            <option value='stock'>Остатки</option>
          </select>
        </label>

        <label className='an-filter-group'>
          <span className='an-filter-label'>Направление</span>
          <select
            value={filters.destination ?? ''}
            onChange={(e) =>
              updateFilter('destination', e.target.value || undefined)
            }
          >
            <option value=''>Все направления</option>
            {(options?.destinations ?? []).map((d) => (
              <option key={d || '__empty'} value={d}>
                {d || '— без значения —'}
              </option>
            ))}
          </select>
        </label>

        <label className='an-filter-group'>
          <span className='an-filter-label'>Цель</span>
          <select
            value={filters.purpose ?? ''}
            onChange={(e) =>
              updateFilter('purpose', e.target.value || undefined)
            }
          >
            <option value=''>Все цели</option>
            {(options?.purposes ?? []).map((p) => (
              <option key={p || '__empty'} value={p}>
                {p || '— без значения —'}
              </option>
            ))}
          </select>
        </label>

        {hasActiveFilters && (
          <button
            type='button'
            className='an-btn an-btn-ghost'
            onClick={resetFilters}
          >
            <X size={12} />
            Сбросить
          </button>
        )}
      </div>

      {/* ---------------- States ---------------- */}
      {loading && !data && (
        <div className='an-state'>
          <RefreshCw size={16} className='an-spin' />
          Загрузка аналитики…
        </div>
      )}

      {error && (
        <div className='an-state an-state-error'>
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {isEmpty && !error && (
        <div className='an-state'>
          <Info size={16} />
          Нет данных по выбранным фильтрам. Загрузите таблицы в разделе
          «Загрузка файлов» или сбросьте фильтры.
        </div>
      )}

      {/* ---------------- Dashboard ---------------- */}
      {data && !isEmpty && (
        <>
          {/* KPI */}
          <div className='an-kpis'>
            <KpiCard
              label='План'
              value={data.summary.planned}
              tone='teal'
              hint={`позиций: ${data.summary.positions}`}
            />
            <KpiCard
              label='Факт'
              value={data.summary.purchased}
              tone='default'
            />
            <KpiCard label='Остатки' value={data.summary.stock} tone='amber' />
            <KpiCard
              label='Экономия'
              value={data.summary.savings}
              tone={
                data.summary.savings == null
                  ? 'default'
                  : data.summary.savings >= 0
                    ? 'teal'
                    : 'danger'
              }
              hint={`строк: ${data.summary.rows.toLocaleString('ru-RU')} · без цены: ${data.summary.unpriced_rows}`}
            />
          </div>

          {/* Gauges */}
          <div className='an-gauges'>
            <GaugeCard
              label='Исполнение бюджета'
              gauge={data.gauges.budget_execution}
              target='90–105%'
            />
            <GaugeCard
              label='Исполнение по позициям'
              gauge={data.gauges.item_execution}
              target='> 85%'
            />
            <GaugeCard
              label='Доля остатков'
              gauge={data.gauges.stock_share}
              target='< 20%'
            />
            <GaugeCard
              label='Экономия'
              gauge={data.gauges.savings}
              target='> 0%'
            />
          </div>

          {/* Bar + Waterfall */}
          <div className='an-grid'>
            <div className='an-card an-col-7'>
              <h3>Динамика по годам</h3>
              <p className='an-card-sub'>
                Суммы план / факт / остатки по годам. Пустые годы означают, что
                соответствующий тип данных не загружен.
              </p>
              <div className='an-chart'>
                <ResponsiveContainer width='100%' height={300}>
                  <BarChart data={barData} barCategoryGap='22%'>
                    <CartesianGrid stroke='var(--line)' vertical={false} />
                    <XAxis dataKey='label' tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtCompact} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number, name: string) => [
                        fmtMoney(v),
                        name,
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey='planned'
                      name='План'
                      fill={C.planned}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey='purchased'
                      name='Факт'
                      fill={C.purchased}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey='stock'
                      name='Остатки'
                      fill={C.stock}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className='an-card an-col-5'>
              <h3>Водопад: план → факт → остаток</h3>
              <p className='an-card-sub'>
                Показывает, какая часть плана уже израсходована и что осталось.
              </p>
              <div className='an-chart'>
                <ResponsiveContainer width='100%' height={300}>
                  <BarChart data={waterfallData} barCategoryGap='28%'>
                    <CartesianGrid stroke='var(--line)' vertical={false} />
                    <XAxis dataKey='name' tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtCompact} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(_v, _n, item) => {
                        const total = (item?.payload?.total as number) ?? 0;
                        return [fmtMoney(total), 'Сумма'];
                      }}
                    />
                    <Bar dataKey='base' stackId='w' fill='transparent' />
                    <Bar dataKey='value' stackId='w' radius={[4, 4, 0, 0]}>
                      {waterfallData.map((entry, index) => (
                        <Cell key={index} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Treemap + Donut */}
          <div className='an-grid'>
            <div className='an-card an-col-7'>
              <h3>Структура по направлениям</h3>
              <p className='an-card-sub'>
                Площадь — сумма закупок по направлению, вложенность — по
                номенклатуре (факт).
              </p>
              <div className='an-chart'>
                {treemapData.length ? (
                  <ResponsiveContainer width='100%' height={320}>
                    <TreemapChart
                      data={treemapData}
                      dataKey='size'
                      aspectRatio={4 / 3}
                      stroke='var(--paper)'
                    >
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: number) => fmtMoney(v)}
                      />
                    </TreemapChart>
                  </ResponsiveContainer>
                ) : (
                  <div className='an-chart-empty'>Нет данных о закупках</div>
                )}
              </div>
            </div>

            <div className='an-card an-col-5'>
              <h3>Структура по целям</h3>
              <p className='an-card-sub'>
                Топ-7 целей + «Прочее». Проценты — от общей суммы факта.
              </p>
              <div className='an-chart'>
                {donutData.length ? (
                  <ResponsiveContainer width='100%' height={320}>
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey='value'
                        nameKey='name'
                        cx='50%'
                        cy='50%'
                        innerRadius={60}
                        outerRadius={110}
                        paddingAngle={1}
                      >
                        {donutData.map((_entry, index) => (
                          <Cell
                            key={index}
                            fill={SERIES_PALETTE[index % SERIES_PALETTE.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: number, name: string) => [
                          fmtMoney(v),
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className='an-chart-empty'>Нет данных о закупках</div>
                )}
              </div>
            </div>
          </div>

          {/* Heatmap */}
          <div className='an-card'>
            <h3>Тепловая карта: направления × типы данных</h3>
            <p className='an-card-sub'>
              Цвет — нормированная интенсивность внутри строки (1.0 — максимум).
            </p>
            {data.heatmap.length ? (
              <div className='an-heatmap'>
                <div className='an-heatmap-row an-heatmap-head'>
                  <span>Направление</span>
                  <span>План</span>
                  <span>Факт</span>
                  <span>Остатки</span>
                </div>
                {data.heatmap.map((row) => (
                  <div
                    key={row.destination || '__empty'}
                    className='an-heatmap-row'
                  >
                    <span className='an-heatmap-name'>
                      {row.destination || '— без значения —'}
                    </span>
                    <HeatCell
                      value={row.amounts.planned}
                      normalized={row.normalized.planned}
                    />
                    <HeatCell
                      value={row.amounts.purchased}
                      normalized={row.normalized.purchased}
                    />
                    <HeatCell
                      value={row.amounts.stock}
                      normalized={row.normalized.stock}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className='an-chart-empty'>
                Нет данных для тепловой карты
              </div>
            )}
          </div>

          {/* Pareto */}
          <div className='an-card'>
            <h3>
              Парето: топ-15 номенклатур{' '}
              <span className='an-badge'>
                порог {data.pareto.threshold_percent}%
              </span>
            </h3>
            <p className='an-card-sub'>
              Столбцы — вклад позиции в факт, линия — накопленный процент.
            </p>
            {paretoData.length ? (
              <div className='an-chart'>
                <ResponsiveContainer width='100%' height={340}>
                  <ComposedChart
                    data={paretoData}
                    margin={{ top: 10, right: 20, bottom: 60, left: 10 }}
                  >
                    <CartesianGrid stroke='var(--line)' vertical={false} />
                    <XAxis
                      dataKey='nomenclature'
                      tick={{ fontSize: 10 }}
                      interval={0}
                      angle={-30}
                      textAnchor='end'
                      height={80}
                    />
                    <YAxis
                      yAxisId='left'
                      tick={{ fontSize: 11 }}
                      tickFormatter={fmtCompact}
                    />
                    <YAxis
                      yAxisId='right'
                      orientation='right'
                      domain={[0, 100]}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number, name: string) =>
                        name === 'Сумма'
                          ? [fmtMoney(v), name]
                          : [fmtPercent(v), name]
                      }
                    />
                    <Bar
                      yAxisId='left'
                      dataKey='amount'
                      name='Сумма'
                      fill={C.teal}
                      radius={[3, 3, 0, 0]}
                    />
                    <Line
                      yAxisId='right'
                      type='monotone'
                      dataKey='cumulative_percent'
                      name='Накоплено'
                      stroke={C.danger}
                      strokeWidth={2}
                      dot={false}
                    />
                    <ReferenceLine
                      yAxisId='right'
                      y={data.pareto.threshold_percent}
                      stroke={C.amber}
                      strokeDasharray='4 4'
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className='an-chart-empty'>
                Нет позиций для диаграммы Парето
              </div>
            )}
          </div>

          {/* Scatter + Price trends */}
          <div className='an-grid'>
            <div className='an-card an-col-6'>
              <h3>Цена: план vs факт</h3>
              <p className='an-card-sub'>
                Точки выше диагонали — переплата, ниже — экономия по цене.
              </p>
              <div className='an-chart'>
                {scatterData.length && scatterBounds ? (
                  <ResponsiveContainer width='100%' height={340}>
                    <ScatterChart
                      margin={{ top: 10, right: 20, bottom: 20, left: 10 }}
                    >
                      <CartesianGrid stroke='var(--line)' />
                      <XAxis
                        type='number'
                        dataKey='planned_price'
                        name='План, ₽'
                        tick={{ fontSize: 11 }}
                        tickFormatter={fmtCompact}
                      />
                      <YAxis
                        type='number'
                        dataKey='purchased_price'
                        name='Факт, ₽'
                        tick={{ fontSize: 11 }}
                        tickFormatter={fmtCompact}
                      />
                      <Tooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        contentStyle={tooltipStyle}
                        formatter={(v: number, name: string) => [
                          fmtMoney(v),
                          name,
                        ]}
                      />
                      <ReferenceLine
                        segment={[
                          { x: scatterBounds.min, y: scatterBounds.min },
                          { x: scatterBounds.max, y: scatterBounds.max },
                        ]}
                        stroke='var(--ink-faint)'
                        strokeDasharray='4 4'
                      />
                      <Scatter data={scatterData} fill={C.teal} />
                    </ScatterChart>
                  </ResponsiveContainer>
                ) : (
                  <div className='an-chart-empty'>
                    Нет позиций с ценами и плана, и факта
                  </div>
                )}
              </div>
            </div>

            <div className='an-card an-col-6'>
              <h3>Динамика цен по годам</h3>
              <p className='an-card-sub'>
                Средневзвешенная цена закупки по позициям (топ-5 по обороту).
              </p>
              <div className='an-chart'>
                {data.price_trends.length ? (
                  <ResponsiveContainer width='100%' height={340}>
                    <LineChart data={priceTrendData}>
                      <CartesianGrid stroke='var(--line)' vertical={false} />
                      <XAxis dataKey='year' tick={{ fontSize: 12 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={fmtCompact}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: number, name: string) => [
                          fmtMoney(v),
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {data.price_trends.map((trend, i) => (
                        <Line
                          key={`${trend.nomenclature}-${trend.unit}`}
                          type='monotone'
                          dataKey={`series${i}`}
                          name={`${trend.nomenclature}${trend.unit ? ` · ${trend.unit}` : ''}`}
                          stroke={SERIES_PALETTE[i % SERIES_PALETTE.length]}
                          strokeWidth={2}
                          connectNulls
                          dot={{ r: 3 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className='an-chart-empty'>
                    Нет истории цен по выбранным данным
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Tables */}
          <div className='an-grid'>
            <div className='an-card an-col-6'>
              <h3>Количества по позициям</h3>
              {data.quantities.length ? (
                <div className='an-table-wrap'>
                  <table className='an-table'>
                    <thead>
                      <tr>
                        <th>Номенклатура</th>
                        <th>Ед.</th>
                        <th>План</th>
                        <th>Факт</th>
                        <th>Остаток</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.quantities.slice(0, 40).map((row, i) => (
                        <tr key={`${row.nomenclature}-${row.unit}-${i}`}>
                          <td>{row.nomenclature}</td>
                          <td>{row.unit || '—'}</td>
                          <td className='an-num'>{fmtNumber(row.planned)}</td>
                          <td className='an-num'>{fmtNumber(row.purchased)}</td>
                          <td className='an-num'>{fmtNumber(row.stock)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className='an-chart-empty'>Нет количественных данных</div>
              )}
            </div>

            <div className='an-card an-col-6'>
              <h3>Покрытие остатками</h3>
              <p className='an-card-sub'>
                Остаток к факту закупки. Больше 50% — потенциальный избыток.
              </p>
              {data.stock_coverage.length ? (
                <div className='an-table-wrap'>
                  <table className='an-table'>
                    <thead>
                      <tr>
                        <th>Номенклатура</th>
                        <th>Ед.</th>
                        <th>Факт</th>
                        <th>Остаток</th>
                        <th>Покрытие</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.stock_coverage.slice(0, 40).map((row, i) => {
                        const p = row.coverage_percent ?? 0;
                        const color =
                          p > 50
                            ? 'var(--danger)'
                            : p > 0
                              ? 'var(--teal)'
                              : 'var(--ink-faint)';
                        return (
                          <tr key={`${row.nomenclature}-${row.unit}-${i}`}>
                            <td>{row.nomenclature}</td>
                            <td>{row.unit || '—'}</td>
                            <td className='an-num'>
                              {fmtNumber(row.purchased_quantity)}
                            </td>
                            <td className='an-num'>
                              {fmtNumber(row.stock_quantity)}
                            </td>
                            <td className='an-num' style={{ color }}>
                              {fmtPercent(row.coverage_percent)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className='an-chart-empty'>Нет данных об остатках</div>
              )}
            </div>
          </div>

          {/* Alerts */}
          <div className='an-card'>
            <h3>
              Рекомендации{' '}
              {data.alerts.length > 0 && (
                <span className='an-badge'>{data.alerts.length}</span>
              )}
            </h3>
            <p className='an-card-sub'>
              Автоматические сигналы по отклонениям цен, остаткам и
              недозакупкам.
            </p>
            {data.alerts.length ? (
              <div className='an-alerts'>
                {data.alerts.map((alert, i) => (
                  <AlertRow key={i} alert={alert} />
                ))}
              </div>
            ) : (
              <div className='an-empty-inline'>
                <CheckCircle2 size={16} style={{ color: 'var(--teal)' }} />
                Существенных отклонений не обнаружено.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

const ANALYTICS_CSS = `
.an-page { display: flex; flex-direction: column; gap: 14px; }
.an-page .section-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }

.an-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 12px; border: 1px solid var(--line);
  background: var(--paper); color: var(--ink); border-radius: var(--radius-s);
  font: inherit; font-size: 12.5px; cursor: pointer;
  transition: background .15s ease, border-color .15s ease;
}
.an-btn:hover:not(:disabled) { background: var(--mist); border-color: var(--line-strong); }
.an-btn:disabled { opacity: .6; cursor: default; }
.an-btn-ghost { background: transparent; }
.an-spin { animation: an-spin 1s linear infinite; }
@keyframes an-spin { to { transform: rotate(360deg); } }

.an-filters {
  display: flex; flex-wrap: wrap; gap: 12px;
  background: var(--paper); border: 1px solid var(--line);
  border-radius: var(--radius-m); padding: 12px 14px;
  box-shadow: var(--shadow-card);
}
.an-filter-group { display: flex; flex-direction: column; gap: 4px; min-width: 140px; }
.an-filter-years { min-width: 260px; flex: 1; }
.an-filter-label { font-size: 11.5px; color: var(--ink-muted); font-weight: 500; }
.an-filter-group select {
  font: inherit; font-size: 12.5px;
  padding: 6px 10px; border-radius: var(--radius-s);
  border: 1px solid var(--line); background: var(--paper);
  color: var(--ink); cursor: pointer;
}
.an-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.an-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 9px; border-radius: var(--radius-pill);
  border: 1px solid var(--line-strong); background: var(--paper);
  color: var(--ink-soft); font-size: 12px; cursor: pointer;
  transition: background .15s ease, color .15s ease, border-color .15s ease;
}
.an-chip:hover { border-color: var(--teal-border); }
.an-chip.is-active {
  background: var(--teal); color: #fff; border-color: var(--teal-strong);
}
.an-filter-empty { color: var(--ink-faint); font-size: 12px; }

.an-state {
  display: flex; align-items: center; gap: 8px;
  background: var(--paper); border: 1px dashed var(--line-strong);
  border-radius: var(--radius-m); padding: 20px 16px;
  color: var(--ink-muted); font-size: 13px;
}
.an-state-error { border-color: var(--danger-soft); color: var(--danger-strong); background: var(--danger-soft); }

.an-kpis {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px;
}
@media (max-width: 900px) { .an-kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } }
.an-kpi {
  background: var(--paper); border: 1px solid var(--line);
  border-radius: var(--radius-m); padding: 14px 16px;
  box-shadow: var(--shadow-card);
}
.an-kpi-label { font-size: 11.5px; color: var(--ink-muted); text-transform: uppercase; letter-spacing: .04em; }
.an-kpi-value { font-size: 22px; font-weight: 600; margin-top: 6px; letter-spacing: -.01em; }
.an-kpi-hint { font-size: 11px; color: var(--ink-faint); margin-top: 6px; }

.an-gauges {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px;
}
@media (max-width: 900px) { .an-gauges { grid-template-columns: repeat(2, minmax(0,1fr)); } }
.an-gauge-card {
  background: var(--paper); border: 1px solid var(--line);
  border-radius: var(--radius-m); padding: 12px 14px;
  box-shadow: var(--shadow-card);
}
.an-gauge-title { font-size: 12.5px; color: var(--ink-soft); font-weight: 500; }
.an-gauge-chart { position: relative; margin-top: 4px; }
.an-gauge-value {
  position: absolute; left: 0; right: 0; bottom: 22px;
  text-align: center; font-size: 20px; font-weight: 600;
}
.an-gauge-target { font-size: 11px; color: var(--ink-faint); text-align: center; }

.an-grid {
  display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px;
}
.an-col-5 { grid-column: span 5; }
.an-col-6 { grid-column: span 6; }
.an-col-7 { grid-column: span 7; }
.an-col-12 { grid-column: span 12; }
@media (max-width: 1024px) {
  .an-col-5, .an-col-6, .an-col-7 { grid-column: span 12; }
}

.an-card {
  background: var(--paper); border: 1px solid var(--line);
  border-radius: var(--radius-m); padding: 14px 16px;
  box-shadow: var(--shadow-card);
}
.an-card h3 {
  font-size: 14px; font-weight: 600; margin: 0 0 4px;
  display: flex; align-items: center; gap: 8px;
}
.an-card-sub { font-size: 12px; color: var(--ink-muted); margin: 0 0 10px; }
.an-chart { width: 100%; }
.an-chart-empty {
  display: flex; align-items: center; justify-content: center;
  height: 220px; color: var(--ink-faint); font-size: 12.5px;
  border: 1px dashed var(--line-strong); border-radius: var(--radius-s);
}

.an-badge {
  display: inline-flex; align-items: center;
  padding: 2px 8px; border-radius: var(--radius-pill);
  background: var(--teal-soft); color: var(--teal-strong);
  font-size: 11px; font-weight: 500;
}

.an-heatmap {
  display: flex; flex-direction: column; gap: 2px;
  font-size: 12px;
}
.an-heatmap-row {
  display: grid;
  grid-template-columns: minmax(160px, 1.6fr) repeat(3, 1fr);
  gap: 2px; align-items: stretch;
}
.an-heatmap-head {
  color: var(--ink-muted); font-size: 11px; font-weight: 500;
  text-transform: uppercase; letter-spacing: .04em;
  padding-bottom: 4px;
}
.an-heatmap-head > span { padding: 4px 8px; }
.an-heatmap-name {
  padding: 8px 10px; background: var(--mist);
  border-radius: var(--radius-s);
  color: var(--ink-soft); font-size: 12.5px;
  display: flex; align-items: center;
}
.an-heat-cell {
  padding: 8px 10px; border-radius: var(--radius-s);
  text-align: right; font-variant-numeric: tabular-nums;
  display: flex; align-items: center; justify-content: flex-end;
}

.an-table-wrap { max-height: 420px; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-s); }
.an-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.an-table thead th {
  position: sticky; top: 0; background: var(--mist);
  text-align: left; font-weight: 500; color: var(--ink-muted);
  padding: 8px 10px; border-bottom: 1px solid var(--line);
  font-size: 11px; text-transform: uppercase; letter-spacing: .03em;
}
.an-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
.an-table tr:last-child td { border-bottom: 0; }
.an-table tr:hover td { background: var(--mist); }
.an-table .an-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

.an-alerts { display: flex; flex-direction: column; gap: 6px; max-height: 340px; overflow: auto; }
.an-alert-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto auto;
  align-items: center; gap: 10px;
  padding: 8px 10px; border-radius: var(--radius-s);
  background: var(--mist); font-size: 12.5px;
}
.an-alert-dot { width: 8px; height: 8px; border-radius: 50%; }
.an-alert-name { color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.an-alert-unit { color: var(--ink-faint); }
.an-alert-kind { font-weight: 500; white-space: nowrap; }
.an-alert-value { font-variant-numeric: tabular-nums; color: var(--ink-soft); }

.an-empty-inline {
  display: flex; align-items: center; gap: 8px;
  padding: 14px; border-radius: var(--radius-s);
  background: var(--teal-soft); color: var(--teal-strong);
  font-size: 12.5px;
}
`;
