import React, { useEffect, useState } from 'react';

const INITIAL_FORM = {
  nomenclature: '',
  quantity: '',
  total_amount: '',
  destination: '',
  purpose: '',
  unit: '',
  unit_price: '',
};

export default function EditItemModal({
  item,
  onClose,
  onSave,
  loading = false,
}) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [extraFields, setExtraFields] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!item) return;

    setForm({
      nomenclature: item.nomenclature ?? '',
      quantity: item.quantity ?? '',
      total_amount: item.total_amount ?? '',
      destination: item.destination ?? '',
      purpose: item.purpose ?? '',
      unit: item.unit ?? '',
      unit_price: item.unit_price ?? '',
    });

    setExtraFields(
      Object.entries(item.extra_fields || {}).map(([key, value]) => ({
        key,
        value: value ?? '',
      })),
    );

    setError('');
  }, [item]);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleExtraFieldChange = (index, property, value) => {
    setExtraFields((previous) =>
      previous.map((field, currentIndex) =>
        currentIndex === index ? { ...field, [property]: value } : field,
      ),
    );
  };

  const handleAddExtraField = () => {
    setExtraFields((previous) => [...previous, { key: '', value: '' }]);
  };

  const handleRemoveExtraField = (index) => {
    setExtraFields((previous) =>
      previous.filter((_, currentIndex) => currentIndex !== index),
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.nomenclature.trim()) {
      setError('Укажите наименование закупки.');
      return;
    }

    const numericFields = ['quantity', 'total_amount', 'unit_price'];

    for (const field of numericFields) {
      const value = form[field];

      if (value !== '' && !Number.isFinite(Number(value))) {
        setError('Проверьте числовые значения количества и стоимости.');
        return;
      }
    }

    const extraFieldsObject = {};

    for (const field of extraFields) {
      const key = field.key.trim();

      if (!key) continue;

      if (Object.prototype.hasOwnProperty.call(extraFieldsObject, key)) {
        setError(`Дополнительное поле «${key}» указано несколько раз.`);
        return;
      }

      extraFieldsObject[key] = field.value;
    }

    const payload = {
      nomenclature: form.nomenclature.trim(),
      quantity: form.quantity === '' ? null : form.quantity,
      total_amount: form.total_amount === '' ? null : form.total_amount,
      destination: form.destination.trim(),
      purpose: form.purpose.trim(),
      unit: form.unit.trim(),
      unit_price: form.unit_price === '' ? null : form.unit_price,
      extra_fields: extraFieldsObject,
    };

    try {
      await onSave(item.id, payload);
    } catch (err) {
      setError(err.message || 'Не удалось сохранить изменения.');
    }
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
        className='modal edit-item-modal'
        role='dialog'
        aria-modal='true'
        aria-labelledby='edit-item-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='edit-item-title'>Редактирование записи</h2>
            <p>Изменение информации о закупке</p>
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
              <label htmlFor='edit-nomenclature'>
                Номенклатура <span className='required'>*</span>
              </label>

              <input
                id='edit-nomenclature'
                name='nomenclature'
                type='text'
                className='form-input'
                value={form.nomenclature}
                onChange={handleChange}
                maxLength={255}
                disabled={loading}
                required
              />
            </div>

            <div className='form-grid'>
              <div className='form-group'>
                <label htmlFor='edit-quantity'>Количество</label>

                <input
                  id='edit-quantity'
                  name='quantity'
                  type='number'
                  step='any'
                  min='0'
                  className='form-input'
                  value={form.quantity}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>

              <div className='form-group'>
                <label htmlFor='edit-unit'>Единица измерения</label>

                <input
                  id='edit-unit'
                  name='unit'
                  type='text'
                  className='form-input'
                  value={form.unit}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>

              <div className='form-group'>
                <label htmlFor='edit-unit-price'>Цена за единицу, ₽</label>

                <input
                  id='edit-unit-price'
                  name='unit_price'
                  type='number'
                  step='any'
                  min='0'
                  className='form-input'
                  value={form.unit_price}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>

              <div className='form-group'>
                <label htmlFor='edit-total-amount'>Общая стоимость, ₽</label>

                <input
                  id='edit-total-amount'
                  name='total_amount'
                  type='number'
                  step='any'
                  min='0'
                  className='form-input'
                  value={form.total_amount}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>
            </div>

            <div className='form-group'>
              <label htmlFor='edit-destination'>
                Подразделение / получатель
              </label>

              <input
                id='edit-destination'
                name='destination'
                type='text'
                className='form-input'
                value={form.destination}
                onChange={handleChange}
                disabled={loading}
              />
            </div>

            <div className='form-group'>
              <label htmlFor='edit-purpose'>Назначение закупки</label>

              <textarea
                id='edit-purpose'
                name='purpose'
                className='form-input form-textarea'
                rows={3}
                value={form.purpose}
                onChange={handleChange}
                disabled={loading}
              />
            </div>

            <div className='extra-editor'>
              <div className='extra-editor__heading'>
                <div>
                  <h3>Дополнительные поля</h3>
                  <p>Данные из других столбцов Excel</p>
                </div>

                <button
                  type='button'
                  className='button button--secondary button--small'
                  onClick={handleAddExtraField}
                  disabled={loading}
                >
                  + Добавить
                </button>
              </div>

              {extraFields.length === 0 ? (
                <p className='extra-editor__empty'>Дополнительных полей нет.</p>
              ) : (
                <div className='extra-editor__list'>
                  {extraFields.map((field, index) => (
                    <div className='extra-editor__row' key={index}>
                      <input
                        type='text'
                        className='form-input'
                        placeholder='Название поля'
                        value={field.key}
                        onChange={(event) =>
                          handleExtraFieldChange(
                            index,
                            'key',
                            event.target.value,
                          )
                        }
                        disabled={loading}
                      />

                      <input
                        type='text'
                        className='form-input'
                        placeholder='Значение'
                        value={field.value}
                        onChange={(event) =>
                          handleExtraFieldChange(
                            index,
                            'value',
                            event.target.value,
                          )
                        }
                        disabled={loading}
                      />

                      <button
                        type='button'
                        className='table-action table-action--delete'
                        onClick={() => handleRemoveExtraField(index)}
                        disabled={loading}
                        aria-label='Удалить дополнительное поле'
                      >
                        ×
                      </button>
                    </div>
                  ))}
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
              {loading ? 'Сохранение...' : 'Сохранить изменения'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
