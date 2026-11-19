import React, { useEffect, useMemo, useState } from 'react';
import { procurementApi } from '../api/procurement';

const MODEL_FIELDS = [
  {
    value: 'nomenclature',
    label: 'Номенклатура',
    required: true,
    aliases: [
      'номенклатура',
      'наименование',
      'название',
      'товар',
      'услуга',
      'предмет закупки',
      'наименование товара',
      'наименование продукции',
    ],
  },
  {
    value: 'quantity',
    label: 'Количество',
    aliases: ['количество', 'кол-во', 'колво', 'объем', 'объём'],
  },
  {
    value: 'total_amount',
    label: 'Общая стоимость',
    aliases: [
      'общая стоимость',
      'сумма',
      'итого',
      'стоимость',
      'сумма закупки',
      'цена всего',
    ],
  },
  {
    value: 'destination',
    label: 'Подразделение / получатель',
    aliases: [
      'подразделение',
      'получатель',
      'заказчик',
      'филиал',
      'место поставки',
      'назначение',
    ],
  },
  {
    value: 'purpose',
    label: 'Назначение закупки',
    aliases: [
      'назначение закупки',
      'цель закупки',
      'цель',
      'обоснование',
      'назначение',
    ],
  },
  {
    value: 'unit',
    label: 'Единица измерения',
    aliases: [
      'единица измерения',
      'ед изм',
      'ед. изм.',
      'единица',
      'ед',
      'ед.изм',
    ],
  },
  {
    value: 'unit_price',
    label: 'Цена за единицу',
    aliases: [
      'цена за единицу',
      'цена за ед',
      'цена',
      'стоимость за единицу',
      'стоимость за ед',
    ],
  },
];

function normalizeColumn(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function detectMapping(columns) {
  const mapping = {};
  const usedFields = new Set();

  columns.forEach((column) => {
    const normalizedColumn = normalizeColumn(column);

    const matchedField = MODEL_FIELDS.find((field) => {
      if (usedFields.has(field.value)) return false;

      return field.aliases.some((alias) => {
        const normalizedAlias = normalizeColumn(alias);

        return normalizedColumn === normalizedAlias;
      });
    });

    if (matchedField) {
      mapping[column] = matchedField.value;
      usedFields.add(matchedField.value);
    }
  });

  return mapping;
}

export default function ColumnMappingModal({
  uploadData,
  metadata,
  onClose,
  onCommitted,
}) {
  const initialSheet = uploadData?.sheets?.[0] || '';

  const [sheetName, setSheetName] = useState(initialSheet);
  const [columns, setColumns] = useState(uploadData?.columns || []);
  const [preview, setPreview] = useState(uploadData?.preview || []);
  const [totalRows, setTotalRows] = useState(0);

  const [mapping, setMapping] = useState(() =>
    detectMapping(uploadData?.columns || []),
  );

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const usedFields = useMemo(
    () => new Set(Object.values(mapping).filter(Boolean)),
    [mapping],
  );

  const nomenclatureMapped = Object.values(mapping).includes('nomenclature');

  const mappedCount = Object.values(mapping).filter(Boolean).length;

  // Получение предпросмотра выбранного листа
  const loadSheetPreview = async (selectedSheet) => {
    if (!selectedSheet) return;

    setLoadingPreview(true);
    setError('');

    try {
      const response = await procurementApi.getPreview(
        uploadData.upload_id,
        selectedSheet,
      );

      const nextColumns = response.columns || [];
      setColumns(nextColumns);
      setPreview(response.preview || []);
      setTotalRows(response.total_rows || 0);
      setMapping(detectMapping(nextColumns));
    } catch (err) {
      setError(`Не удалось загрузить лист: ${err.message}`);
    } finally {
      setLoadingPreview(false);
    }
  };

  // Если первоначальный ответ не содержит предпросмотр,
  // запрашиваем его после открытия окна
  useEffect(() => {
    if (!uploadData?.preview?.length && initialSheet) {
      loadSheetPreview(initialSheet);
    }
    // Запрос выполняется только при открытии окна.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSheetChange = (event) => {
    const selectedSheet = event.target.value;

    setSheetName(selectedSheet);
    loadSheetPreview(selectedSheet);
  };

  const handleMappingChange = (column, fieldValue) => {
    setMapping((previous) => ({
      ...previous,
      [column]: fieldValue,
    }));

    setError('');
    setSuccessMessage('');
  };

  const handleAutoMapping = () => {
    setMapping(detectMapping(columns));
    setError('');
    setSuccessMessage('Автоматическое сопоставление выполнено.');
  };

  const handleCommit = async () => {
    setError('');
    setSuccessMessage('');

    if (!nomenclatureMapped) {
      setError('Необходимо сопоставить хотя бы один столбец с номенклатурой.');
      return;
    }

    const finalMapping = Object.fromEntries(
      Object.entries(mapping).filter(([, value]) => Boolean(value)),
    );

    setCommitting(true);

    try {
      const result = await procurementApi.commitImport(uploadData.upload_id, {
        name: metadata.name,
        data_type: metadata.data_type,
        year: metadata.year,
        sheet_name: sheetName,
        mapping: finalMapping,
      });

      onCommitted(result);
    } catch (err) {
      setError(`Не удалось сохранить импорт: ${err.message}`);
    } finally {
      setCommitting(false);
    }
  };

  const getFieldLabel = (fieldValue) => {
    return (
      MODEL_FIELDS.find((field) => field.value === fieldValue)?.label ||
      fieldValue
    );
  };

  return (
    <div
      className='modal-overlay modal-overlay--wide'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !committing) {
          onClose();
        }
      }}
    >
      <div
        className='modal mapping-modal'
        role='dialog'
        aria-modal='true'
        aria-labelledby='mapping-modal-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='mapping-modal-title'>Сопоставление столбцов</h2>
            <p>Настройте соответствие между Excel-файлом и полями системы</p>
          </div>

          <button
            type='button'
            className='modal-close'
            onClick={onClose}
            disabled={committing}
            aria-label='Закрыть'
          >
            ×
          </button>
        </div>

        <div className='modal-body mapping-modal__body'>
          <div className='mapping-file-info'>
            <div className='mapping-file-info__icon'>XLS</div>

            <div>
              <strong>{uploadData.filename}</strong>
              <span>
                {metadata.name} ·{' '}
                {metadata.data_type === 'planned'
                  ? 'Планируемые закупки'
                  : metadata.data_type === 'purchased'
                    ? 'Совершённые закупки'
                    : 'Остатки'}
                {metadata.year ? ` · ${metadata.year}` : ''}
              </span>
            </div>
          </div>

          {uploadData.sheets?.length > 0 && (
            <div className='form-group'>
              <label htmlFor='excel-sheet'>Лист Excel</label>

              <select
                id='excel-sheet'
                className='form-input'
                value={sheetName}
                onChange={handleSheetChange}
                disabled={loadingPreview || committing}
              >
                {uploadData.sheets.map((sheet) => (
                  <option key={sheet} value={sheet}>
                    {sheet}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className='mapping-heading'>
            <div>
              <h3>Сопоставление полей</h3>
              <p>
                Укажите, какие столбцы Excel соответствуют полям системы.
                Неиспользуемые столбцы будут сохранены в дополнительных данных.
              </p>
            </div>

            <button
              type='button'
              className='button button--secondary button--small'
              onClick={handleAutoMapping}
              disabled={loadingPreview || committing}
            >
              ↻ Автосопоставление
            </button>
          </div>

          {loadingPreview ? (
            <div className='empty-state'>Загрузка предпросмотра...</div>
          ) : (
            <div className='mapping-list'>
              {columns.map((column) => {
                const selectedValue = mapping[column] || '';

                return (
                  <div className='mapping-row' key={column}>
                    <div className='mapping-row__source'>
                      <span className='mapping-row__label'>Столбец Excel</span>
                      <strong title={column}>{column}</strong>
                    </div>

                    <div className='mapping-row__arrow'>→</div>

                    <div className='mapping-row__target'>
                      <label
                        className='mapping-row__label'
                        htmlFor={`mapping-${column}`}
                      >
                        Поле системы
                      </label>

                      <select
                        id={`mapping-${column}`}
                        className='form-input'
                        value={selectedValue}
                        onChange={(event) =>
                          handleMappingChange(column, event.target.value)
                        }
                        disabled={committing}
                      >
                        <option value=''>Не использовать</option>

                        {MODEL_FIELDS.map((field) => {
                          const alreadyUsed =
                            usedFields.has(field.value) &&
                            selectedValue !== field.value;

                          return (
                            <option
                              key={field.value}
                              value={field.value}
                              disabled={alreadyUsed}
                            >
                              {field.label}
                              {field.required ? ' *' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className='mapping-row__status'>
                      {selectedValue ? (
                        <span className='mapping-status mapping-status--success'>
                          Сопоставлено
                        </span>
                      ) : (
                        <span className='mapping-status'>Пропущено</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className='mapping-summary'>
            <span>
              Сопоставлено столбцов: <strong>{mappedCount}</strong> из{' '}
              {columns.length}
            </span>

            <span
              className={nomenclatureMapped ? 'text-success' : 'text-danger'}
            >
              {nomenclatureMapped
                ? '✓ Номенклатура указана'
                : '⚠ Необходимо указать номенклатуру'}
            </span>
          </div>

          <div className='preview-section'>
            <div className='preview-section__heading'>
              <div>
                <h3>Предпросмотр данных</h3>
                <p>
                  {totalRows
                    ? `Всего строк в листе: ${totalRows}`
                    : 'Первые строки выбранного листа'}
                </p>
              </div>

              <span className='preview-count'>{preview.length} строк</span>
            </div>

            {preview.length === 0 ? (
              <div className='empty-state'>Нет данных для предпросмотра</div>
            ) : (
              <div className='preview-table-wrapper'>
                <table className='preview-table'>
                  <thead>
                    <tr>
                      <th>#</th>

                      {columns.map((column) => (
                        <th key={column}>
                          {column}
                          {mapping[column] && (
                            <small>{getFieldLabel(mapping[column])}</small>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {preview.slice(0, 20).map((row, index) => (
                      <tr key={index}>
                        <td>{index + 1}</td>

                        {columns.map((column) => (
                          <td key={column}>
                            {row[column] === null || row[column] === undefined
                              ? '—'
                              : String(row[column])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {successMessage && (
            <div className='alert alert--success'>{successMessage}</div>
          )}

          {error && <div className='alert alert--error'>{error}</div>}
        </div>

        <div className='modal-footer'>
          <button
            type='button'
            className='button button--secondary'
            onClick={onClose}
            disabled={committing}
          >
            Отмена
          </button>

          <button
            type='button'
            className='button button--primary'
            onClick={handleCommit}
            disabled={committing || loadingPreview || !nomenclatureMapped}
          >
            {committing ? 'Сохранение...' : 'Подтвердить импорт'}
          </button>
        </div>
      </div>
    </div>
  );
}
