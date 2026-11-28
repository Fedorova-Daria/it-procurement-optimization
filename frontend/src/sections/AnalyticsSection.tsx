import { BarChart3, Info } from 'lucide-react';
import { useEffect, useState } from 'react';

import * as procurementApi from '@/api/procurement';

export default function AnalyticsSection() {
  const [totals, setTotals] = useState<{
    imports: number;
    rows: number;
  } | null>(null);

  useEffect(() => {
    procurementApi
      .getImports()
      .then((response) => ({
        imports: response.results.length,
        rows: response.results.reduce(
          (sum, item) => sum + (item.row_count || 0),
          0,
        ),
      }))
      .then(setTotals)
      .catch(() => undefined);
  }, []);

  return (
    <div>
      <div className='section-head'>
        <div>
          <h2>Аналитика</h2>
          <p>Дашборд по закупкам — витрина показателей и динамики расходов</p>
        </div>
      </div>

      <div className='analytics-placeholder'>
        <div className='analytics-card'>
          <h3>
            Динамика закупок по кварталам
            <span className='badge'>скоро</span>
          </h3>
          <div className='skeleton-chart' aria-hidden='true'>
            <span style={{ height: '42%' }} />
            <span style={{ height: '68%' }} />
            <span style={{ height: '51%' }} />
            <span style={{ height: '86%' }} />
            <span style={{ height: '63%' }} />
            <span style={{ height: '74%' }} />
            <span style={{ height: '58%' }} />
            <span style={{ height: '92%' }} />
          </div>
        </div>

        <div className='analytics-card'>
          <h3>
            Структура расходов
            <span className='badge'>скоро</span>
          </h3>
          <div className='skeleton-lines' aria-hidden='true'>
            <span style={{ width: '82%' }} />
            <span style={{ width: '64%' }} />
            <span style={{ width: '71%' }} />
            <span style={{ width: '48%' }} />
            <span style={{ width: '57%' }} />
          </div>
        </div>

        <div className='analytics-note'>
          <Info size={16} style={{ flexShrink: 0, color: 'var(--teal)' }} />
          <span>
            Здесь появится дашборд аналитики: графики динамики, структура
            расходов по подразделениям, отклонения плана от факта и рекомендации
            по оптимизации.
            {totals && (
              <>
                {' '}
                Сейчас в системе: <strong>{totals.imports}</strong> таблиц,{' '}
                <strong>{totals.rows.toLocaleString('ru-RU')}</strong> записей.
              </>
            )}
          </span>
        </div>
      </div>

      <div
        className='analytics-card'
        style={{
          marginTop: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 42,
            height: 42,
            borderRadius: 12,
            background: 'var(--teal-soft)',
            color: 'var(--teal-strong)',
            flexShrink: 0,
          }}
        >
          <BarChart3 size={20} />
        </span>
        <div>
          <h3 style={{ marginBottom: 3 }}>Модуль в разработке</h3>
          <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Визуализации будут строиться на данных загруженных таблиц из раздела
            «Загрузка файлов».
          </p>
        </div>
      </div>
    </div>
  );
}
