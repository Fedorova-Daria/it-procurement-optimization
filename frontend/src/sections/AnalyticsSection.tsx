import { AlertTriangle, BarChart3, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';

import {
  getAnalytics,
  type AnalyticsFilters,
  type AnalyticsResponse,
  type ProcurementDataType,
} from '@/api/procurement';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

const BAR_CONFIG = {
  planned: { label: 'План', color: '#0d7a6f' },
  purchased: { label: 'Факт', color: '#12141f' },
  stock: { label: 'Остатки', color: '#5b8fb9' },
} satisfies ChartConfig;

const PARETO_CONFIG = {
  amount: { label: 'Сумма факта', color: '#0d7a6f' },
} satisfies ChartConfig;

const DONUT_COLORS = [
  '#0d7a6f',
  '#12141f',
  '#3b82f6',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#dc2626',
  '#64748b',
];

const ALERT_KIND_LABELS: Record<
  AnalyticsResponse['alerts'][number]['kind'],
  string
> = {
  overpayment: 'Превышение цены факта над планом',
  not_purchased: 'Запланировано, но не закуплено',
  stock_excess: 'Высокий остаток относительно закупки',
  price_savings: 'Экономия на цене единицы',
};

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;
}

export default function AnalyticsSection() {
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(
    async (currentFilters: AnalyticsFilters) => {
      setLoading(true);
      setError('');
      try {
        const response = await getAnalytics(currentFilters);
        setData(response);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Не удалось загрузить аналитику',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadAnalytics(filters);
  }, [filters, loadAnalytics]);

  const toggleYear = (yr: number) => {
    setFilters((prev) => {
      const current = prev.year ?? [];
      const exists = current.includes(yr);
      const nextYears = exists
        ? current.filter((item) => item !== yr)
        : [...current, yr].sort((a, b) => a - b);
      return {
        ...prev,
        year: nextYears.length ? nextYears : undefined,
      };
    });
  };

  const resetFilters = () => {
    setFilters({});
  };

  const donutChartData = useMemo(() => {
    if (!data?.donut?.length) return [];
    const config: ChartConfig = {};
    const rows = data.donut.map((slice, index) => {
      const key = `slice_${index}`;
      const label = slice.purpose || 'Прочее / не указано';
      const fill = DONUT_COLORS[index % DONUT_COLORS.length];
      config[key] = { label, color: fill };
      return {
        key,
        name: label,
        amount: slice.amount,
        share_percent: slice.share_percent,
        fill,
      };
    });
    return { rows, config };
  }, [data?.donut]);

  const paretoRows = useMemo(
    () =>
      (data?.pareto?.items ?? []).slice(0, 10).map((item) => ({
        name:
          item.nomenclature.length > 26
            ? `${item.nomenclature.slice(0, 26)}…`
            : item.nomenclature,
        fullName: item.nomenclature,
        amount: item.amount,
        cumulative_percent: item.cumulative_percent,
      })),
    [data?.pareto?.items],
  );

  const hasActiveFilters = Boolean(
    filters.year?.length ||
    filters.data_type ||
    filters.destination ||
    filters.purpose,
  );

  return (
    <div>
      <div className='section-head'>
        <div>
          <h2>Аналитика</h2>
          <p>План, факт, остатки, экономия и отклонения по закупкам</p>
        </div>
        {hasActiveFilters && (
          <div className='section-head__actions'>
            <button
              type='button'
              className='btn btn--ghost'
              onClick={resetFilters}
            >
              <RotateCcw size={15} />
              Сбросить фильтры
            </button>
          </div>
        )}
      </div>

      {/* Панель фильтров */}
      <div className='analytics-filters'>
        {!!data?.options?.years?.length && (
          <div className='analytics-filter'>
            <label>Годы</label>
            <div className='analytics-years'>
              {data.options.years.map((yr) => {
                const active = Boolean(filters.year?.includes(yr));
                return (
                  <button
                    key={yr}
                    type='button'
                    className={`table-pill${active ? ' table-pill--active' : ''}`}
                    style={{ padding: '5px 11px', fontSize: 12 }}
                    onClick={() => toggleYear(yr)}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className='analytics-filter'>
          <label htmlFor='filter-datatype'>Тип данных</label>
          <select
            id='filter-datatype'
            className='input'
            value={filters.data_type ?? ''}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                data_type: (e.target.value || undefined) as
                  | ProcurementDataType
                  | undefined,
              }))
            }
          >
            <option value=''>Все типы</option>
            <option value='planned'>Планируемые закупки</option>
            <option value='purchased'>Приобретённые товары</option>
            <option value='stock'>Складские остатки</option>
          </select>
        </div>

        <div className='analytics-filter'>
          <label htmlFor='filter-destination'>Направление</label>
          <select
            id='filter-destination'
            className='input'
            value={filters.destination ?? ''}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                destination: e.target.value || undefined,
              }))
            }
          >
            <option value=''>Все направления</option>
            {(data?.options?.destinations ?? []).map((dest) => (
              <option key={dest || '__empty__'} value={dest}>
                {dest || 'Не указано'}
              </option>
            ))}
          </select>
        </div>

        <div className='analytics-filter'>
          <label htmlFor='filter-purpose'>Назначение / цель</label>
          <select
            id='filter-purpose'
            className='input'
            value={filters.purpose ?? ''}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                purpose: e.target.value || undefined,
              }))
            }
          >
            <option value=''>Все цели</option>
            {(data?.options?.purposes ?? []).map((purpose) => (
              <option key={purpose || '__empty__'} value={purpose}>
                {purpose || 'Не указано'}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className='alert alert--error' style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button
            type='button'
            className='btn btn--ghost'
            onClick={() => loadAnalytics(filters)}
          >
            Повторить
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className='analytics-placeholder'>
          <div className='analytics-card'>
            <h3>Загрузка аналитики…</h3>
            <div className='skeleton-chart' aria-hidden='true'>
              <span style={{ height: '45%' }} />
              <span style={{ height: '72%' }} />
              <span style={{ height: '55%' }} />
              <span style={{ height: '84%' }} />
            </div>
          </div>
          <div className='analytics-card'>
            <h3>Подготовка показателей…</h3>
            <div className='skeleton-lines' aria-hidden='true'>
              <span style={{ width: '80%' }} />
              <span style={{ width: '65%' }} />
              <span style={{ width: '75%' }} />
            </div>
          </div>
        </div>
      ) : !data ? null : (
        <>
          {/* KPI-карточки */}
          <div className='stats'>
            <div className='stat'>
              <div className='stat__label'>Плановый бюджет</div>
              <div className='stat__value'>
                {formatMoney(data.summary.planned)}
              </div>
              <div className='stat__hint'>
                Исполнение (план/факт):{' '}
                {formatPercent(data.gauges.budget_execution.percent)}
              </div>
            </div>

            <div className='stat'>
              <div className='stat__label'>Фактические закупки</div>
              <div className='stat__value'>
                {formatMoney(data.summary.purchased)}
              </div>
              <div className='stat__hint'>
                Позиций: {data.summary.positions.toLocaleString('ru-RU')} ·
                строк: {data.summary.rows.toLocaleString('ru-RU')}
              </div>
            </div>

            <div className='stat'>
              <div className='stat__label'>Складские остатки</div>
              <div className='stat__value'>
                {formatMoney(data.summary.stock)}
              </div>
              <div className='stat__hint'>
                Доля остатков к факту:{' '}
                {formatPercent(data.gauges.stock_share.percent)}
              </div>
            </div>

            <div className='stat'>
              <div className='stat__label'>Разница / экономия</div>
              <div className='stat__value'>
                {formatMoney(data.summary.savings)}
              </div>
              <div className='stat__hint'>
                Доля от плана: {formatPercent(data.gauges.savings.percent)}
              </div>
            </div>
          </div>

          {/* Графики */}
          <div className='analytics-grid'>
            <div className='analytics-card'>
              <h3>
                <BarChart3 size={16} />
                План, факт и остатки по годам
              </h3>
              {data.grouped_bar.length ? (
                <div className='analytics-chart-box'>
                  <ChartContainer config={BAR_CONFIG}>
                    <BarChart data={data.grouped_bar}>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey='year'
                        tickFormatter={(val) =>
                          val === null || val === undefined
                            ? 'Без года'
                            : String(val)
                        }
                      />
                      <YAxis
                        tickFormatter={(val) =>
                          typeof val === 'number'
                            ? `${Math.round(val / 1000).toLocaleString('ru-RU')}к`
                            : ''
                        }
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar
                        dataKey='planned'
                        fill='var(--color-planned)'
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey='purchased'
                        fill='var(--color-purchased)'
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey='stock'
                        fill='var(--color-stock)'
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                </div>
              ) : (
                <div className='analytics-empty'>
                  Нет данных по годам для выбранных фильтров
                </div>
              )}
            </div>

            <div className='analytics-card'>
              <h3>Структура фактических закупок по целям</h3>
              {Array.isArray(donutChartData) || !donutChartData.rows.length ? (
                <div className='analytics-empty'>
                  Нет данных по целям для выбранных фильтров
                </div>
              ) : (
                <div className='analytics-chart-box'>
                  <ChartContainer config={donutChartData.config}>
                    <PieChart>
                      <ChartTooltip
                        content={<ChartTooltipContent nameKey='name' />}
                      />
                      <ChartLegend
                        content={<ChartLegendContent nameKey='name' />}
                      />
                      <Pie
                        data={donutChartData.rows}
                        dataKey='amount'
                        nameKey='name'
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {donutChartData.rows.map((entry) => (
                          <Cell key={entry.key} fill={entry.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                </div>
              )}
            </div>

            <div className='analytics-card analytics-card--wide'>
              <h3>Топ позиций по фактическим затратам (Парето)</h3>
              {paretoRows.length ? (
                <div className='analytics-chart-box'>
                  <ChartContainer config={PARETO_CONFIG}>
                    <BarChart
                      data={paretoRows}
                      layout='vertical'
                      margin={{ left: 20 }}
                    >
                      <CartesianGrid horizontal={false} />
                      <XAxis type='number' />
                      <YAxis type='category' dataKey='name' width={190} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        dataKey='amount'
                        fill='var(--color-amount)'
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                </div>
              ) : (
                <div className='analytics-empty'>
                  Нет позиций с фактическими затратами
                </div>
              )}
            </div>

            {!!data.alerts.length && (
              <div className='analytics-card analytics-card--wide'>
                <h3>
                  <AlertTriangle size={16} />
                  Сигналы и отклонения ({data.alerts.length})
                </h3>
                <div className='analytics-alerts'>
                  {data.alerts.slice(0, 12).map((alert, idx) => (
                    <div
                      key={`${alert.nomenclature}-${alert.kind}-${idx}`}
                      className={`analytics-alert analytics-alert--${alert.severity}`}
                    >
                      <div>
                        <strong>{alert.nomenclature}</strong>
                        <div
                          style={{ color: 'var(--ink-muted)', fontSize: 12 }}
                        >
                          {ALERT_KIND_LABELS[alert.kind]}
                          {alert.unit ? ` · ед.: ${alert.unit}` : ''}
                        </div>
                      </div>
                      <span className='mono'>
                        {formatPercent(alert.percent)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
