import { Check, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import type {
  MappingChoice,
  ParsedPreview,
  UploadMetadata,
} from '@/types/procurement';

const FIELD_OPTIONS: { value: MappingChoice; label: string }[] = [
  { value: 'nomenclature', label: 'Номенклатура' },
  { value: 'quantity', label: 'Количество' },
  { value: 'unit', label: 'Ед. изм.' },
  { value: 'unit_price', label: 'Цена за единицу' },
  { value: 'total_amount', label: 'Общая стоимость' },
  { value: 'destination', label: 'Подразделение / получатель' },
  { value: 'purpose', label: 'Назначение' },
  { value: 'extra', label: 'Дополнительное поле' },
  { value: 'skip', label: '— Пропустить —' },
];

const GUESS_RULES: [RegExp, MappingChoice][] = [
  [/наимен|номенклатур|назван|товар|продукц/i, 'nomenclature'],
  [/колич|кол-во|qty/i, 'quantity'],
  [/ед\.\s*изм|единица|измерен/i, 'unit'],
  [/цена\s*за|цена/i, 'unit_price'],
  [/сумма|стоимость|итог|всего|amount/i, 'total_amount'],
  [/подраздел|получат|отдел|адресат/i, 'destination'],
  [/назнач|цель/i, 'purpose'],
];

function guessMapping(columns: string[]): Record<number, MappingChoice> {
  const result: Record<number, MappingChoice> = {};
  const used = new Set<MappingChoice>();

  columns.forEach((column, index) => {
    for (const [pattern, field] of GUESS_RULES) {
      if (!used.has(field) && pattern.test(column)) {
        result[index] = field;
        used.add(field);
        return;
      }
    }
    result[index] = 'extra';
  });

  return result;
}

interface ColumnMappingModalProps {
  preview: ParsedPreview;
  metadata: UploadMetadata;
  onClose: () => void;
  onCommitted: (importId: string) => void;
}

export default function ColumnMappingModal({
  preview,
  metadata,
  onClose,
  onCommitted,
}: ColumnMappingModalProps) {
  const [mapping, setMapping] = useState<Record<number, MappingChoice>>(() =>
    guessMapping(preview.columns),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const previewRows = useMemo(() => preview.rows.slice(0, 6), [preview.rows]);

  const usedFields = useMemo(
    () =>
      new Set(
        Object.values(mapping).filter(
          (choice) => choice !== 'skip' && choice !== 'extra',
        ),
      ),
    [mapping],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  const handleCommit = async () => {
    if (!usedFields.has('nomenclature')) {
      setError('Укажите столбец «Номенклатура» — без него импорт невозможен');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await procurementApi.commitImport(
        metadata,
        preview,
        mapping,
      );
      onCommitted(result.import_id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось импортировать данные',
      );
      setLoading(false);
    }
  };

  return (
    <div
      className='modal-overlay'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onClose();
      }}
    >
      <div
        className='modal modal--wide'
        role='dialog'
        aria-modal='true'
        aria-labelledby='mapping-modal-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='mapping-modal-title'>Соответствие колонок</h2>
            <p>
              Файл «{metadata.filename}» ·{' '}
              {preview.rows.length.toLocaleString('ru-RU')} строк · укажите,
              какие параметры в каких колонках
            </p>
          </div>
          <button
            type='button'
            className='modal-close'
            onClick={onClose}
            disabled={loading}
            aria-label='Закрыть'
          >
            <X size={16} />
          </button>
        </div>

        <div className='modal-body'>
          <div
            className='sheet-scroll'
            style={{ border: '1px solid var(--line)', borderRadius: 10 }}
          >
            <table
              className='sheet'
              style={{ minWidth: preview.columns.length * 150 }}
            >
              <thead>
                <tr>
                  {preview.columns.map((column, index) => (
                    <th key={index} style={{ minWidth: 150 }}>
                      <div
                        className='sheet__th-inner'
                        style={{
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          gap: 6,
                        }}
                      >
                        <span className='sheet__th-name' title={column}>
                          {column}
                        </span>
                        <select
                          className='select select--compact'
                          value={mapping[index]}
                          onChange={(event) =>
                            setMapping((prev) => ({
                              ...prev,
                              [index]: event.target.value as MappingChoice,
                            }))
                          }
                          disabled={loading}
                          aria-label={`Параметр для колонки «${column}»`}
                        >
                          {FIELD_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {preview.columns.map((_, columnIndex) => (
                      <td
                        key={columnIndex}
                        className='mono'
                        style={{ fontSize: 12 }}
                      >
                        {row[columnIndex] === null ||
                        row[columnIndex] === undefined
                          ? '—'
                          : String(row[columnIndex])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p style={{ marginTop: 12, fontSize: 12, color: 'var(--ink-muted)' }}>
            Показаны первые {previewRows.length} строк. Столбцы с типом
            «Дополнительное поле» сохранятся к записям и будут доступны при
            редактировании.
          </p>

          {error && (
            <div
              className='alert alert--error'
              style={{ marginTop: 12, marginBottom: 0 }}
            >
              {error}
            </div>
          )}
        </div>

        <div className='modal-footer'>
          <button
            type='button'
            className='btn btn--outline'
            onClick={onClose}
            disabled={loading}
          >
            Отмена
          </button>
          <button
            type='button'
            className='btn btn--teal'
            onClick={handleCommit}
            disabled={loading}
          >
            {loading ? (
              <>
                <span
                  className='spin'
                  style={{ width: 15, height: 15, borderWidth: 2 }}
                />
                Импорт...
              </>
            ) : (
              <>
                <Check size={15} />
                Импортировать {preview.rows.length.toLocaleString('ru-RU')}{' '}
                записей
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
