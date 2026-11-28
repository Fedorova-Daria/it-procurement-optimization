import { Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import type { PurchaseItem } from '@/types/procurement';

interface EditItemModalProps {
  item: PurchaseItem;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditItemModal({
  item,
  onClose,
  onSaved,
}: EditItemModalProps) {
  const [form, setForm] = useState({
    nomenclature: item.nomenclature,
    quantity: item.quantity === null ? '' : String(item.quantity),
    unit: item.unit,
    unit_price: item.unit_price === null ? '' : String(item.unit_price),
    total_amount: item.total_amount === null ? '' : String(item.total_amount),
    destination: item.destination,
    purpose: item.purpose,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  const setField =
    (field: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!form.nomenclature.trim()) {
      setError('Номенклатура не может быть пустой');
      return;
    }

    const toNum = (value: string): number | null => {
      if (value.trim() === '') return null;
      const parsed = Number(value.replace(',', '.'));
      return Number.isFinite(parsed) ? parsed : null;
    };

    setLoading(true);

    try {
      await procurementApi.updateItem(item.id, {
        nomenclature: form.nomenclature.trim(),
        quantity: toNum(form.quantity),
        unit: form.unit.trim(),
        unit_price: toNum(form.unit_price),
        total_amount: toNum(form.total_amount),
        destination: form.destination.trim(),
        purpose: form.purpose.trim(),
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
        aria-labelledby='edit-item-title'
      >
        <div className='modal-header'>
          <div>
            <h2 id='edit-item-title'>Редактирование записи</h2>
            <p>Изменения сохраняются в таблице</p>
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
              <label htmlFor='edit-item-name'>
                Номенклатура <span className='required'>*</span>
              </label>
              <input
                id='edit-item-name'
                type='text'
                className='input'
                value={form.nomenclature}
                onChange={setField('nomenclature')}
                disabled={loading}
                required
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
              }}
            >
              <div className='field'>
                <label htmlFor='edit-item-qty'>Количество</label>
                <input
                  id='edit-item-qty'
                  type='text'
                  inputMode='decimal'
                  className='input mono'
                  value={form.quantity}
                  onChange={setField('quantity')}
                  disabled={loading}
                />
              </div>
              <div className='field'>
                <label htmlFor='edit-item-unit'>Ед. изм.</label>
                <input
                  id='edit-item-unit'
                  type='text'
                  className='input'
                  value={form.unit}
                  onChange={setField('unit')}
                  disabled={loading}
                />
              </div>
              <div className='field'>
                <label htmlFor='edit-item-price'>Цена за единицу</label>
                <input
                  id='edit-item-price'
                  type='text'
                  inputMode='decimal'
                  className='input mono'
                  value={form.unit_price}
                  onChange={setField('unit_price')}
                  disabled={loading}
                />
              </div>
              <div className='field'>
                <label htmlFor='edit-item-total'>Общая стоимость</label>
                <input
                  id='edit-item-total'
                  type='text'
                  inputMode='decimal'
                  className='input mono'
                  value={form.total_amount}
                  onChange={setField('total_amount')}
                  disabled={loading}
                />
              </div>
            </div>

            <div className='field'>
              <label htmlFor='edit-item-dest'>Подразделение / получатель</label>
              <input
                id='edit-item-dest'
                type='text'
                className='input'
                value={form.destination}
                onChange={setField('destination')}
                disabled={loading}
              />
            </div>

            <div className='field'>
              <label htmlFor='edit-item-purpose'>Назначение</label>
              <textarea
                id='edit-item-purpose'
                className='textarea'
                value={form.purpose}
                onChange={setField('purpose')}
                disabled={loading}
              />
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
