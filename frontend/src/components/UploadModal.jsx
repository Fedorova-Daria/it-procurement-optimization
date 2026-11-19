import React, { useRef, useState } from 'react';
import { procurementApi } from '../api/procurement';

const DATA_TYPES = [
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

export default function UploadModal({ onClose, onUploaded }) {
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [dataType, setDataType] = useState('planned');
  const [year, setYear] = useState(String(new Date().getFullYear()));

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requiresYear = dataType === 'planned' || dataType === 'purchased';

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];

    if (!selectedFile) return;

    const extension = selectedFile.name.split('.').pop().toLowerCase();

    if (extension !== 'xlsx') {
      setError('Поддерживаются только файлы формата .xlsx');
      setFile(null);
      return;
    }

    if (selectedFile.size > 25 * 1024 * 1024) {
      setError('Размер файла не должен превышать 25 МБ');
      setFile(null);
      return;
    }

    setFile(selectedFile);
    setError('');

    if (!name.trim()) {
      setName(selectedFile.name.replace(/\.xlsx$/i, ''));
    }
  };

  const handleSubmit = async (event) => {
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
      const response = await procurementApi.uploadFile(file);

      const metadata = {
        name: name.trim(),
        data_type: dataType,
        year: requiresYear ? Number(year) : null,
      };

      onUploaded(response, metadata);
    } catch (err) {
      setError(err.message || 'Не удалось загрузить файл');
    } finally {
      setLoading(false);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} КБ`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  };

  return (
    <div
      className='modal-overlay'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div
        className='modal upload-modal'
        role='dialog'
        aria-modal='true'
        aria-labelledby='upload-modal-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='upload-modal-title'>Загрузка Excel</h2>
            <p>Добавление новой таблицы закупочных данных</p>
          </div>

          <button
            type='button'
            className='modal-close'
            onClick={onClose}
            disabled={loading}
            aria-label='Закрыть'
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className='modal-body'>
            <div className='form-group'>
              <label htmlFor='import-name'>
                Название таблицы <span className='required'>*</span>
              </label>

              <input
                id='import-name'
                type='text'
                className='form-input'
                placeholder='Например: Закупки отдела IT'
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={255}
                disabled={loading}
                required
              />
            </div>

            <div className='form-group'>
              <label>
                Тип данных <span className='required'>*</span>
              </label>

              <div className='data-type-options'>
                {DATA_TYPES.map((type) => (
                  <label
                    key={type.value}
                    className={`data-type-option ${
                      dataType === type.value ? 'data-type-option--active' : ''
                    }`}
                  >
                    <input
                      type='radio'
                      name='data_type'
                      value={type.value}
                      checked={dataType === type.value}
                      onChange={(event) => setDataType(event.target.value)}
                      disabled={loading}
                    />

                    <span className='data-type-option__content'>
                      <strong>{type.label}</strong>
                      <small>{type.description}</small>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {requiresYear && (
              <div className='form-group'>
                <label htmlFor='import-year'>
                  Год закупок <span className='required'>*</span>
                </label>

                <input
                  id='import-year'
                  type='number'
                  className='form-input form-input--year'
                  min='2000'
                  max='2100'
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                  disabled={loading}
                  required
                />
              </div>
            )}

            <div className='form-group'>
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
                  className='file-dropzone'
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                >
                  <span className='file-dropzone__icon'>↑</span>
                  <strong>Выберите Excel-файл</strong>
                  <span>Формат .xlsx, размер до 25 МБ</span>
                </button>
              ) : (
                <div className='selected-file'>
                  <div className='selected-file__icon'>XLS</div>

                  <div className='selected-file__info'>
                    <strong>{file.name}</strong>
                    <span>{formatFileSize(file.size)}</span>
                  </div>

                  <button
                    type='button'
                    className='selected-file__remove'
                    onClick={() => {
                      setFile(null);

                      if (fileInputRef.current) {
                        fileInputRef.current.value = '';
                      }
                    }}
                    disabled={loading}
                    aria-label='Удалить выбранный файл'
                  >
                    ×
                  </button>
                </div>
              )}
            </div>

            {error && <div className='alert alert--error'>{error}</div>}
          </div>

          <div className='modal-footer'>
            <button
              type='button'
              className='button button--secondary'
              onClick={onClose}
              disabled={loading}
            >
              Отмена
            </button>

            <button
              type='submit'
              className='button button--primary'
              disabled={loading}
            >
              {loading ? 'Загрузка...' : 'Загрузить файл'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
