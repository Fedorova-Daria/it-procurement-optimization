import { FileSpreadsheet, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import type {
  DataType,
  ParsedPreview,
  UploadMetadata,
} from '@/types/procurement';

const DATA_TYPES: {
  value: DataType;
  label: string;
  description: string;
}[] = [
  {
    value: 'planned',
    label: 'Планируемые закупки',
    description: 'Потребности и планируемые расходы организации',
  },
  {
    value: 'purchased',
    label: 'Совершённые закупки',
    description: 'История фактически проведённых закупок',
  },
  {
    value: 'stock',
    label: 'Остатки',
    description: 'Текущие складские остатки и запасы',
  },
];

interface UploadModalProps {
  onClose: () => void;
  onUploaded: (data: ParsedPreview, metadata: UploadMetadata) => void;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export default function UploadModal({ onClose, onUploaded }: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [dataType, setDataType] = useState<DataType>('planned');
  const [year, setYear] = useState(String(new Date().getFullYear()));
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

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;

    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (extension !== 'xlsx') {
      setError('Поддерживаются только файлы формата .xlsx');
      setFile(null);
      return;
    }

    if (selected.size > 25 * 1024 * 1024) {
      setError('Размер файла не должен превышать 25 МБ');
      setFile(null);
      return;
    }

    setFile(selected);
    setError('');

    if (!name.trim()) {
      setName(selected.name.replace(/\.xlsx$/i, ''));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!file) {
      setError('Выберите Excel-файл');
      return;
    }

    if (!name.trim()) {
      setError('Введите название таблицы');
      return;
    }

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
    }

    setLoading(true);

    try {
      const preview = await procurementApi.uploadFile(file);

      onUploaded(preview, {
        name: name.trim(),
        data_type: dataType,
        year: requiresYear ? Number(year) : null,
        filename: file.name,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось загрузить файл',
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
        aria-labelledby='upload-modal-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='upload-modal-title'>Загрузка файла</h2>
            <p>Добавление новой таблицы закупочных данных</p>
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
              <label htmlFor='import-name'>
                Название таблицы <span className='required'>*</span>
              </label>
              <input
                id='import-name'
                type='text'
                className='input'
                placeholder='Например: Закупки отдела IT'
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={255}
                disabled={loading}
                required
              />
            </div>

            <div className='field'>
              <label>
                Тип данных <span className='required'>*</span>
              </label>
              <div className='type-options'>
                {DATA_TYPES.map((type) => (
                  <label
                    key={type.value}
                    className={`type-option ${
                      dataType === type.value ? 'type-option--active' : ''
                    }`}
                  >
                    <input
                      type='radio'
                      name='data_type'
                      value={type.value}
                      checked={dataType === type.value}
                      onChange={() => setDataType(type.value)}
                      disabled={loading}
                    />
                    <span className='type-option__content'>
                      <strong>{type.label}</strong>
                      <small>{type.description}</small>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {requiresYear && (
              <div className='field'>
                <label htmlFor='import-year'>
                  Год закупок <span className='required'>*</span>
                </label>
                <input
                  id='import-year'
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

            <div className='field'>
              <label>
                Excel-файл <span className='required'>*</span>
              </label>
              <input
                ref={fileInputRef}
                type='file'
                accept='.xlsx'
                onChange={handleFileChange}
                disabled={loading}
                hidden
              />

              {!file ? (
                <button
                  type='button'
                  className='dropzone'
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                >
                  <UploadCloud
                    size={26}
                    className='dropzone__icon'
                    strokeWidth={1.6}
                  />
                  <strong>Выберите Excel-файл</strong>
                  <span>Формат .xlsx, размер до 25 МБ</span>
                </button>
              ) : (
                <div className='picked-file'>
                  <span className='picked-file__icon'>XLS</span>
                  <div className='picked-file__info'>
                    <strong>{file.name}</strong>
                    <span>{formatFileSize(file.size)}</span>
                  </div>
                  <button
                    type='button'
                    className='picked-file__remove'
                    onClick={() => {
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    disabled={loading}
                    aria-label='Удалить выбранный файл'
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>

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
                <>
                  <span
                    className='spin'
                    style={{ width: 15, height: 15, borderWidth: 2 }}
                  />
                  Загрузка...
                </>
              ) : (
                <>
                  <FileSpreadsheet size={15} />
                  Загрузить файл
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
