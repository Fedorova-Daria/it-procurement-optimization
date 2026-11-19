import React, { useCallback, useEffect, useState } from 'react';

import { procurementApi } from '../api/procurement';

import UploadModal from '../components/UploadModal';
import ColumnMappingModal from '../components/ColumnMappingModal';
import ProcurementTable from '../components/ProcurementTable';
import EditItemModal from '../components/EditItemModal';
import DeleteConfirmModal from '../components/DeleteConfirmModal';

import '../styles/procurement.css';
import '../styles/modals.css';

const DATA_TYPE_LABELS = {
  planned: 'Планируемые закупки',
  purchased: 'Совершённые закупки',
  stock: 'Остатки',
};

function formatDate(value) {
  if (!value) return '—';

  return new Date(value).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function ProcurementPage() {
  const [imports, setImports] = useState([]);
  const [selectedImport, setSelectedImport] = useState(null);

  const [items, setItems] = useState([]);
  const [itemsCount, setItemsCount] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [loadingImports, setLoadingImports] = useState(true);
  const [loadingItems, setLoadingItems] = useState(false);
  const [error, setError] = useState('');

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadData, setUploadData] = useState(null);
  const [uploadMetadata, setUploadMetadata] = useState(null);

  const [editingItem, setEditingItem] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const [search, setSearch] = useState('');

  // Загрузка списка импортов
  const loadImports = useCallback(async () => {
    setLoadingImports(true);
    setError('');

    try {
      const response = await procurementApi.getImports();
      const result = response?.results || [];

      setImports(result);

      return result;
    } catch (err) {
      setError(`Не удалось загрузить импорты: ${err.message}`);
      return [];
    } finally {
      setLoadingImports(false);
    }
  }, []);

  // Загрузка строк выбранного импорта
  const loadItems = useCallback(async (importId, currentPage = 1) => {
    if (!importId) return;

    setLoadingItems(true);
    setError('');

    try {
      const response = await procurementApi.getItems(
        importId,
        currentPage,
        pageSize,
      );

      setItems(response?.results || []);
      setItemsCount(response?.count || 0);
      setPage(currentPage);
    } catch (err) {
      setError(`Не удалось загрузить записи: ${err.message}`);
      setItems([]);
      setItemsCount(0);
    } finally {
      setLoadingItems(false);
    }
  }, []);

  // Первоначальная загрузка
  useEffect(() => {
    loadImports();
  }, [loadImports]);

  // Выбор импорта
  const handleSelectImport = (item) => {
    setSelectedImport(item);
    setSearch('');
    setPage(1);
    loadItems(item.id, 1);
  };

  // Возврат к списку импортов
  const handleBack = () => {
    setSelectedImport(null);
    setItems([]);
    setItemsCount(0);
    setSearch('');
    setError('');
  };

  // Получение результата загрузки Excel
  const handleFileUploaded = (data, metadata) => {
    setUploadData(data);
    setUploadMetadata(metadata);
    setShowUploadModal(false);
  };

  // Импорт успешно сохранён
  const handleImportCommitted = async (result) => {
    setUploadData(null);
    setUploadMetadata(null);

    const updatedImports = await loadImports();

    if (result?.import_id) {
      const imported = updatedImports.find(
        (item) => item.id === result.import_id,
      );

      if (imported) {
        handleSelectImport(imported);
      }
    }
  };

  // Сохранение изменений строки
  const handleSaveItem = async (itemId, data) => {
    setActionLoading(true);
    setError('');

    try {
      await procurementApi.updateItem(itemId, data);

      setEditingItem(null);

      if (selectedImport) {
        await loadItems(selectedImport.id, page);
      }
    } catch (err) {
      setError(`Не удалось сохранить изменения: ${err.message}`);
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  // Подтверждение удаления
  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;

    setActionLoading(true);
    setError('');

    try {
      if (confirmTarget.type === 'item') {
        await procurementApi.deleteItem(confirmTarget.id);

        if (selectedImport) {
          const nextPage = items.length === 1 && page > 1 ? page - 1 : page;

          await loadItems(selectedImport.id, nextPage);
          await loadImports();
        }
      }

      if (confirmTarget.type === 'import') {
        await procurementApi.deleteImport(confirmTarget.id);

        setSelectedImport(null);
        setItems([]);
        setItemsCount(0);

        await loadImports();
      }

      setConfirmTarget(null);
    } catch (err) {
      setError(`Не удалось выполнить удаление: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const totalRows = imports.reduce(
    (sum, item) => sum + (Number(item.row_count) || 0),
    0,
  );

  const plannedCount = imports.filter(
    (item) => item.data_type === 'planned',
  ).length;

  const purchasedCount = imports.filter(
    (item) => item.data_type === 'purchased',
  ).length;

  const filteredItems = items.filter((item) => {
    const query = search.trim().toLowerCase();

    if (!query) return true;

    const searchableValues = [
      item.nomenclature,
      item.destination,
      item.purpose,
      item.unit,
      item.quantity,
      item.total_amount,
    ];

    return searchableValues.some((value) =>
      String(value ?? '')
        .toLowerCase()
        .includes(query),
    );
  });

  const totalPages = Math.max(1, Math.ceil(itemsCount / pageSize));

  return (
    <div className='procurement-page'>
      <header className='page-header'>
        <div className='page-header__content'>
          <div className='page-brand'>
            <div className='page-brand__icon'>IT</div>

            <div>
              <h1>Координация закупок</h1>
              <p>Система анализа и оптимизации IT-закупок</p>
            </div>
          </div>

          <div className='page-header__actions'>
            <button
              className='button button--secondary'
              onClick={loadImports}
              disabled={loadingImports}
            >
              ↻ Обновить
            </button>

            <button
              className='button button--primary'
              onClick={() => setShowUploadModal(true)}
            >
              + Загрузить Excel
            </button>
          </div>
        </div>
      </header>

      <main className='page-content'>
        {error && (
          <div className='alert alert--error'>
            <span>{error}</span>

            <button
              className='alert__close'
              onClick={() => setError('')}
              aria-label='Закрыть сообщение'
            >
              ×
            </button>
          </div>
        )}

        {!selectedImport ? (
          <>
            <section className='page-intro'>
              <div>
                <h2>Обзор закупок</h2>
                <p>Управление загруженными данными и закупочной информацией</p>
              </div>
            </section>

            <section className='statistics-grid'>
              <div className='stat-card'>
                <div className='stat-card__label'>Всего импортов</div>
                <div className='stat-card__value'>
                  {loadingImports ? '...' : imports.length}
                </div>
                <div className='stat-card__description'>
                  Загруженные таблицы
                </div>
              </div>

              <div className='stat-card'>
                <div className='stat-card__label'>Всего записей</div>
                <div className='stat-card__value'>
                  {loadingImports ? '...' : totalRows.toLocaleString('ru-RU')}
                </div>
                <div className='stat-card__description'>
                  Строк в базе данных
                </div>
              </div>

              <div className='stat-card'>
                <div className='stat-card__label'>Планируемые закупки</div>
                <div className='stat-card__value'>
                  {loadingImports ? '...' : plannedCount}
                </div>
                <div className='stat-card__description'>
                  Импортов с планами закупок
                </div>
              </div>

              <div className='stat-card'>
                <div className='stat-card__label'>Совершённые закупки</div>
                <div className='stat-card__value'>
                  {loadingImports ? '...' : purchasedCount}
                </div>
                <div className='stat-card__description'>
                  Импортов с историей закупок
                </div>
              </div>
            </section>

            <section className='content-section'>
              <div className='section-heading'>
                <div>
                  <h2>Загруженные таблицы</h2>
                  <p>Выберите импорт, чтобы посмотреть его содержимое</p>
                </div>

                <span className='section-count'>{imports.length} таблиц</span>
              </div>

              {loadingImports ? (
                <div className='empty-state'>Загрузка данных...</div>
              ) : imports.length === 0 ? (
                <div className='empty-state'>
                  <div className='empty-state__icon'>▤</div>
                  <h3>Пока нет загруженных таблиц</h3>
                  <p>Загрузите Excel-файл, чтобы добавить данные в систему.</p>

                  <button
                    className='button button--primary'
                    onClick={() => setShowUploadModal(true)}
                  >
                    Загрузить первую таблицу
                  </button>
                </div>
              ) : (
                <div className='imports-grid'>
                  {imports.map((item) => (
                    <article className='import-card' key={item.id}>
                      <div className='import-card__top'>
                        <div className='import-card__icon'>XLS</div>

                        <span
                          className={`type-badge type-badge--${item.data_type}`}
                        >
                          {DATA_TYPE_LABELS[item.data_type] || item.data_type}
                        </span>
                      </div>

                      <h3 className='import-card__title'>{item.name}</h3>

                      <p className='import-card__filename'>
                        {item.filename || 'Имя файла не указано'}
                      </p>

                      <div className='import-card__meta'>
                        <span>
                          <strong>
                            {(item.row_count || 0).toLocaleString('ru-RU')}
                          </strong>{' '}
                          записей
                        </span>

                        <span>{item.year || 'Год не указан'}</span>
                      </div>

                      <div className='import-card__footer'>
                        <span>{formatDate(item.created_at)}</span>

                        <button
                          className='button button--small button--secondary'
                          onClick={() => handleSelectImport(item)}
                        >
                          Открыть →
                        </button>
                      </div>

                      <button
                        className='import-card__delete'
                        title='Удалить импорт'
                        aria-label={`Удалить импорт ${item.name}`}
                        onClick={() =>
                          setConfirmTarget({
                            type: 'import',
                            id: item.id,
                            name: item.name,
                          })
                        }
                      >
                        ×
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            <section className='page-intro page-intro--detail'>
              <div>
                <button className='back-button' onClick={handleBack}>
                  ← Все таблицы
                </button>

                <h2>{selectedImport.name}</h2>

                <p>
                  {DATA_TYPE_LABELS[selectedImport.data_type] ||
                    selectedImport.data_type}
                  {' · '}
                  {selectedImport.year || 'Год не указан'}
                  {' · '}
                  {itemsCount.toLocaleString('ru-RU')} записей
                </p>
              </div>

              <button
                className='button button--danger-outline'
                onClick={() =>
                  setConfirmTarget({
                    type: 'import',
                    id: selectedImport.id,
                    name: selectedImport.name,
                  })
                }
              >
                Удалить импорт
              </button>
            </section>

            <section className='content-section'>
              <div className='section-heading'>
                <div>
                  <h2>Записи закупок</h2>
                  <p>Просмотр и редактирование импортированных данных</p>
                </div>

                <input
                  className='search-input'
                  type='search'
                  placeholder='Поиск по номенклатуре...'
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <ProcurementTable
                items={filteredItems}
                loading={loadingItems}
                onEdit={setEditingItem}
                onDelete={(item) =>
                  setConfirmTarget({
                    type: 'item',
                    id: item.id,
                    name: item.nomenclature,
                  })
                }
              />

              <div className='pagination'>
                <span>
                  Показано {items.length} из {itemsCount} записей
                </span>

                <div className='pagination__controls'>
                  <button
                    className='button button--secondary button--small'
                    disabled={page <= 1 || loadingItems}
                    onClick={() => loadItems(selectedImport.id, page - 1)}
                  >
                    Назад
                  </button>

                  <span>
                    Страница {page} из {totalPages}
                  </span>

                  <button
                    className='button button--secondary button--small'
                    disabled={page >= totalPages || loadingItems}
                    onClick={() => loadItems(selectedImport.id, page + 1)}
                  >
                    Далее
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {showUploadModal && (
        <UploadModal
          onClose={() => setShowUploadModal(false)}
          onUploaded={handleFileUploaded}
        />
      )}

      {uploadData && uploadMetadata && (
        <ColumnMappingModal
          uploadData={uploadData}
          metadata={uploadMetadata}
          onClose={() => {
            setUploadData(null);
            setUploadMetadata(null);
          }}
          onCommitted={handleImportCommitted}
        />
      )}

      {editingItem && (
        <EditItemModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={handleSaveItem}
          loading={actionLoading}
        />
      )}

      {confirmTarget && (
        <DeleteConfirmModal
          title={
            confirmTarget.type === 'import'
              ? 'Удалить импорт?'
              : 'Удалить запись?'
          }
          message={
            confirmTarget.type === 'import'
              ? `Импорт «${confirmTarget.name}» и все связанные с ним записи будут удалены. Это действие нельзя отменить.`
              : `Запись «${confirmTarget.name || 'Без названия'}» будет удалена без возможности восстановления.`
          }
          onClose={() => setConfirmTarget(null)}
          onConfirm={handleConfirmDelete}
          loading={actionLoading}
        />
      )}
    </div>
  );
}
