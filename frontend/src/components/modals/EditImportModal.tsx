import { Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import type { DataType, ImportRecord } from '@/types/procurement';

interface EditImportModalProps {
  item: ImportRecord;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditImportModal({
  item,
  onClose,
  onSaved,
}: EditImportModalProps) {
  const [name, setName] = useState(item.name);
  const [dataType, setDataType] = useState<DataType>(item.data_type);
  const [year, setYear] = useState(item.year ? String(item.year) : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requiresYear = dataType === 'planned' || dataType === 'purchased';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Введите название таблицы');
      return;
    }

    let parsedYear: number | null = null;

    if (requiresYear) {
      const numericYear = Number(year);
      if (
        !Number.isInteger(numericYear) ||
        numericYear < 2000 ||
        numericYear > 2100
      ) {
        setError('Укажите корректный год от 2000 до 2100');
        return;
      }
      parsedYear = numericYear;
    }

    setLoading(true);

    try {
      await procurementApi.updateImport(item.id, {
        name: name.trim(),
        data_type: dataType,
        year: parsedYear,
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось сохранить изменения',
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
        className='modal'
        role='dialog'
        aria-modal='true'
        aria-labelledby='edit-import-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='edit-import-title'>Редактирование таблицы</h2>
            <p>{item.filename}</p>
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

        <form onSubmit={handleSubmit}>
          <div className='modal-body'>
            <div className='field'>
              <label htmlFor='edit-import-name'>
                Название таблицы <span className='required'>*</span>
              </label>
              <input
                id='edit-import-name'
                type='text'
                className='input'
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={255}
                disabled={loading}
                required
              />
            </div>

            <div className='field'>
              <label htmlFor='edit-import-type'>
                Тип данных <span className='required'>*</span>
              </label>
              <select
                id='edit-import-type'
                className='select'
                value={dataType}
                onChange={(event) =>
                  setDataType(event.target.value as DataType)
                }
                disabled={loading}
              >
                <option value='planned'>Планируемые закупки</option>
                <option value='purchased'>Совершённые закупки</option>
                <option value='stock'>Остатки</option>
              </select>
            </div>

            {requiresYear && (
              <div className='field'>
                <label htmlFor='edit-import-year'>
                  Год закупок <span className='required'>*</span>
                </label>
                <input
                  id='edit-import-year'
                  type='number'
                  className='input input--year'
                  min={2000}
                  max={2100}
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                  disabled={loading}
                  required
                />
              </div>
            )}

            {error && <div className='alert alert--error'>{error}</div>}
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
              type='submit'
              className='btn btn--primary'
              disabled={loading}
            >
              {loading ? (
                'Сохранение...'
              ) : (
                <>
                  <Save size={15} />
                  Сохранить
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
