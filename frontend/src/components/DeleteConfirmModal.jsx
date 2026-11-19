import React from 'react';

export default function DeleteConfirmModal({
  title = 'Подтверждение удаления',
  message = 'Вы действительно хотите удалить этот объект?',
  onClose,
  onConfirm,
  loading = false,
}) {
  const handleConfirm = async () => {
    await onConfirm();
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
        className='modal delete-modal'
        role='alertdialog'
        aria-modal='true'
        aria-labelledby='delete-modal-title'
        aria-describedby='delete-modal-message'
      >
        <div className='delete-modal__icon'>!</div>

        <div className='delete-modal__content'>
          <h2 id='delete-modal-title'>{title}</h2>

          <p id='delete-modal-message'>{message}</p>
        </div>

        <div className='modal-footer delete-modal__footer'>
          <button
            type='button'
            className='button button--secondary'
            onClick={onClose}
            disabled={loading}
          >
            Отмена
          </button>

          <button
            type='button'
            className='button button--danger'
            onClick={handleConfirm}
            disabled={loading}
          >
            {loading ? 'Удаление...' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>
  );
}
