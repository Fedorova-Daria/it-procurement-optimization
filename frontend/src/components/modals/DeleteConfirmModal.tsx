import { AlertTriangle } from 'lucide-react';
import { useEffect } from 'react';

interface DeleteConfirmModalProps {
  title: string;
  message: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function DeleteConfirmModal({
  title,
  message,
  loading = false,
  onClose,
  onConfirm,
}: DeleteConfirmModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  return (
    <div
      className='modal-overlay'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onClose();
      }}
    >
      <div
        className='modal'
        role='alertdialog'
        aria-modal='true'
        aria-labelledby='delete-modal-title'
        style={{ maxWidth: 440 }}
      >
        <div className='modal-body' style={{ paddingTop: 24 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={19} />
            </span>
            <div>
              <h2
                id='delete-modal-title'
                style={{ fontSize: 16, fontWeight: 700 }}
              >
                {title}
              </h2>
              <p
                style={{
                  marginTop: 6,
                  fontSize: 13,
                  color: 'var(--ink-muted)',
                }}
              >
                {message}
              </p>
            </div>
          </div>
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
            className='btn btn--danger'
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Удаление...' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>
  );
}
