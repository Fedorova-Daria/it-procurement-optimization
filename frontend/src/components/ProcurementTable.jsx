import React from 'react';

function formatNumber(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return String(value);
  }

  return number.toLocaleString('ru-RU', {
    maximumFractionDigits: 2,
  });
}

function formatMoney(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return String(value);
  }

  return `${number.toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₽`;
}

function getExtraFields(item) {
  if (!item.extra_fields || typeof item.extra_fields !== 'object') {
    return [];
  }

  return Object.entries(item.extra_fields).filter(
    ([key, value]) =>
      key && value !== null && value !== undefined && value !== '',
  );
}

export default function ProcurementTable({
  items = [],
  loading = false,
  onEdit,
  onDelete,
}) {
  if (loading) {
    return (
      <div className='table-container'>
        <div className='table-state'>
          <div className='loading-spinner' />
          <p>Загрузка записей...</p>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className='table-container'>
        <div className='table-state'>
          <div className='empty-state__icon'>▤</div>
          <h3>Записи не найдены</h3>
          <p>В этой таблице пока нет записей или поиск не дал результатов.</p>
        </div>
      </div>
    );
  }

  return (
    <div className='table-container'>
      <div className='procurement-table-wrapper'>
        <table className='procurement-table'>
          <thead>
            <tr>
              <th className='table-number'>№</th>
              <th>Номенклатура</th>
              <th>Количество</th>
              <th>Ед. изм.</th>
              <th>Цена за единицу</th>
              <th>Общая стоимость</th>
              <th>Подразделение / получатель</th>
              <th>Назначение</th>
              <th>Дополнительные данные</th>
              <th className='table-actions-heading'>Действия</th>
            </tr>
          </thead>

          <tbody>
            {items.map((item, index) => {
              const extraFields = getExtraFields(item);

              return (
                <tr key={item.id}>
                  <td className='table-number'>{index + 1}</td>

                  <td className='table-nomenclature'>
                    <strong>{item.nomenclature || 'Без названия'}</strong>
                  </td>

                  <td>{formatNumber(item.quantity)}</td>

                  <td>{item.unit || '—'}</td>

                  <td>{formatMoney(item.unit_price)}</td>

                  <td className='table-amount'>
                    {formatMoney(item.total_amount)}
                  </td>

                  <td>{item.destination || '—'}</td>

                  <td className='table-purpose'>{item.purpose || '—'}</td>

                  <td>
                    {extraFields.length > 0 ? (
                      <details className='extra-fields'>
                        <summary>Полей: {extraFields.length}</summary>

                        <div className='extra-fields__content'>
                          {extraFields.map(([key, value]) => (
                            <div className='extra-fields__item' key={key}>
                              <strong>{key}:</strong>
                              <span>{String(value)}</span>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : (
                      '—'
                    )}
                  </td>

                  <td className='table-actions'>
                    <button
                      type='button'
                      className='table-action table-action--edit'
                      title='Редактировать запись'
                      aria-label={`Редактировать ${item.nomenclature}`}
                      onClick={() => onEdit?.(item)}
                    >
                      ✎
                    </button>

                    <button
                      type='button'
                      className='table-action table-action--delete'
                      title='Удалить запись'
                      aria-label={`Удалить ${item.nomenclature}`}
                      onClick={() => onDelete?.(item)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className='table-footer'>
        <span>
          Отображается записей: <strong>{items.length}</strong>
        </span>
      </div>
    </div>
  );
}
