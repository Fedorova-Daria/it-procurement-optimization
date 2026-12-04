import { Download, FilePlus2, Pencil, RefreshCw, Table2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import { getAllImportsExportUrl, getImportExportUrl } from '@/api/procurement';
import ColumnMappingModal from '@/components/modals/ColumnMappingModal';
import DeleteConfirmModal from '@/components/modals/DeleteConfirmModal';
import EditImportModal from '@/components/modals/EditImportModal';
import UploadModal from '@/components/modals/UploadModal';
import type {
  ImportRecord,
  ParsedPreview,
  UploadMetadata,
} from '@/types/procurement';

const DATA_TYPE_LABELS: Record<ImportRecord['data_type'], string> = {
  planned: 'Планируемые закупки',
  purchased: 'Совершённые закупки',
  stock: 'Остатки',
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

interface FilesSectionProps {
  refreshKey: number;
  onDataChanged: () => void;
  onOpenInTables: (importId: string) => void;
}

export default function FilesSection({
  refreshKey,
  onDataChanged,
  onOpenInTables,
}: FilesSectionProps) {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showUpload, setShowUpload] = useState(false);
  const [uploadPreview, setUploadPreview] = useState<ParsedPreview | null>(
    null,
  );
  const [uploadMeta, setUploadMeta] = useState<UploadMetadata | null>(null);

  const [editingImport, setEditingImport] = useState<ImportRecord | null>(null);
  const [deletingImport, setDeletingImport] = useState<ImportRecord | null>(
    null,
  );
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await procurementApi.getImports();
      setImports(response.results);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить список таблиц',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const totalRows = imports.reduce(
    (sum, item) => sum + (item.row_count || 0),
    0,
  );

  const plannedCount = imports.filter(
    (item) => item.data_type === 'planned',
  ).length;
  const purchasedCount = imports.filter(
    (item) => item.data_type === 'purchased',
  ).length;

  const handleUploaded = (preview: ParsedPreview, metadata: UploadMetadata) => {
    setUploadPreview(preview);
    setUploadMeta(metadata);
    setShowUpload(false);
  };

  const handleCommitted = (importId: string) => {
    setUploadPreview(null);
    setUploadMeta(null);
    onDataChanged();
    load();
    onOpenInTables(importId);
  };

  const handleDelete = async () => {
    if (!deletingImport) return;

    setActionLoading(true);
    setError('');

    try {
      await procurementApi.deleteImport(deletingImport.id);
      setDeletingImport(null);
      onDataChanged();
      load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось удалить таблицу',
      );
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div>
      <div className='section-head'>
        <div>
          <h2>Загрузка файлов</h2>
          <p>
            Загрузка Excel-таблиц, настройка колонок, редактирование и удаление
            данных
          </p>
        </div>

        <div className='section-head__actions'>
          <button
            type='button'
            className='btn btn--outline'
            onClick={load}
            disabled={loading}
          >
            <RefreshCw
              size={15}
              className={loading ? 'spin-icon' : undefined}
            />
            Обновить
          </button>
          <button
            type='button'
            className='btn btn--primary'
            onClick={() => setShowUpload(true)}
          >
            <FilePlus2 size={15} />
            Загрузить Excel
          </button>
          <a className='btn btn--outline' href={getAllImportsExportUrl()} download>
            <Download size={15} />
            Скачать всё
          </a>
        </div>
      </div>

      {error && (
        <div className='alert alert--error'>
          <span>{error}</span>
          <button
            type='button'
            className='alert__close'
            onClick={() => setError('')}
            aria-label='Закрыть сообщение'
          >
            ×
          </button>
        </div>
      )}

      <div className='stats'>
        <div className='stat'>
          <div className='stat__label'>Всего таблиц</div>
          <div className='stat__value'>{loading ? '—' : imports.length}</div>
          <div className='stat__hint'>Загруженные файлы</div>
        </div>
        <div className='stat'>
          <div className='stat__label'>Всего записей</div>
          <div className='stat__value'>
            {loading ? '—' : totalRows.toLocaleString('ru-RU')}
          </div>
          <div className='stat__hint'>Строк в базе данных</div>
        </div>
        <div className='stat'>
          <div className='stat__label'>Планируемые закупки</div>
          <div className='stat__value'>{loading ? '—' : plannedCount}</div>
          <div className='stat__hint'>Таблиц с планами</div>
        </div>
        <div className='stat'>
          <div className='stat__label'>Совершённые закупки</div>
          <div className='stat__value'>{loading ? '—' : purchasedCount}</div>
          <div className='stat__hint'>Таблиц с историей</div>
        </div>
      </div>

      {loading ? (
        <div className='empty-state'>
          <span className='spin' />
          <p>Загрузка данных...</p>
        </div>
      ) : imports.length === 0 ? (
        <div className='empty-state'>
          <span className='empty-state__icon'>
            <Table2 size={22} strokeWidth={1.6} />
          </span>
          <h3>Пока нет загруженных таблиц</h3>
          <p>Загрузите Excel-файл, чтобы добавить данные в систему.</p>
          <button
            type='button'
            className='btn btn--primary'
            style={{ marginTop: 10 }}
            onClick={() => setShowUpload(true)}
          >
            <FilePlus2 size={15} />
            Загрузить первую таблицу
          </button>
        </div>
      ) : (
        <div className='imports'>
          {imports.map((item) => (
            <article className='import-card' key={item.id}>
              <div className='import-card__top'>
                <span className='import-card__format'>XLS</span>
                <span className={`badge badge--${item.data_type}`}>
                  {DATA_TYPE_LABELS[item.data_type]}
                </span>
              </div>

              <h3 className='import-card__title'>{item.name}</h3>
              <p className='import-card__filename'>{item.filename}</p>

              <div className='import-card__meta'>
                <span>
                  <strong>
                    {(item.row_count || 0).toLocaleString('ru-RU')}
                  </strong>{' '}
                  записей
                </span>
                <span>{item.year ?? 'Год не указан'}</span>
              </div>

              <div className='import-card__foot'>
                <span className='import-card__date'>
                  {formatDate(item.created_at)}
                </span>
                <div className='import-card__actions'>
                  <a
                    className='btn btn--ghost btn--small btn--icon'
                    href={getImportExportUrl(item.id, 'zip')}
                    download
                    title='Скачать исходный файл и актуальные данные'
                    aria-label={`Скачать файлы ${item.name}`}
                  >
                    <Download size={14} />
                  </a>
                  <button
                    type='button'
                    className='btn btn--outline btn--small'
                    onClick={() => onOpenInTables(item.id)}
                  >
                    Открыть таблицу
                  </button>
                  <button
                    type='button'
                    className='btn btn--ghost btn--small btn--icon'
                    title='Редактировать'
                    aria-label={`Редактировать ${item.name}`}
                    onClick={() => setEditingImport(item)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type='button'
                    className='btn btn--ghost btn--small btn--icon'
                    title='Удалить'
                    aria-label={`Удалить ${item.name}`}
                    onClick={() => setDeletingImport(item)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onUploaded={handleUploaded}
        />
      )}

      {uploadPreview && uploadMeta && (
        <ColumnMappingModal
          preview={uploadPreview}
          metadata={uploadMeta}
          onClose={() => {
            setUploadPreview(null);
            setUploadMeta(null);
          }}
          onCommitted={handleCommitted}
        />
      )}

      {editingImport && (
        <EditImportModal
          item={editingImport}
          onClose={() => setEditingImport(null)}
          onSaved={() => {
            setEditingImport(null);
            load();
            onDataChanged();
          }}
        />
      )}

      {deletingImport && (
        <DeleteConfirmModal
          title='Удалить таблицу?'
          message={`Таблица «${deletingImport.name}» и все связанные с ней записи будут удалены. Это действие нельзя отменить.`}
          loading={actionLoading}
          onClose={() => setDeletingImport(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
