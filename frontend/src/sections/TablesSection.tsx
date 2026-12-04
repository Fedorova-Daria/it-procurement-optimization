import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageSquarePlus,
  Download,
  Pencil,
  Palette,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import * as procurementApi from '@/api/procurement';
import DeleteConfirmModal from '@/components/modals/DeleteConfirmModal';
import EditItemModal from '@/components/modals/EditItemModal';
import type {
  Annotations,
  ImportRecord,
  PurchaseItem,
} from '@/types/procurement';
import { getImportExportUrl } from '@/api/procurement';

const PAGE_SIZE = 12;

interface ColumnDef {
  key: keyof PurchaseItem | 'rownum';
  label: string;
  num?: boolean;
  money?: boolean;
  wide?: boolean;
}

const COLUMNS: ColumnDef[] = [
  { key: 'nomenclature', label: 'Номенклатура', wide: true },
  { key: 'quantity', label: 'Кол-во', num: true },
  { key: 'unit', label: 'Ед. изм.' },
  { key: 'unit_price', label: 'Цена за ед.', num: true, money: true },
  { key: 'total_amount', label: 'Сумма', num: true, money: true },
  { key: 'destination', label: 'Подразделение' },
  { key: 'purpose', label: 'Назначение' },
];

const HIGHLIGHTS = [
  { id: 'amber', title: 'Жёлтый' },
  { id: 'green', title: 'Зелёный' },
  { id: 'blue', title: 'Синий' },
  { id: 'red', title: 'Красный' },
  { id: 'violet', title: 'Фиолетовый' },
  { id: 'teal', title: 'Бирюзовый' },
];

const DATA_TYPE_SHORT: Record<ImportRecord['data_type'], string> = {
  planned: 'план',
  purchased: 'факт',
  stock: 'склад',
};

interface CellRef {
  itemId: string;
  key: string;
}

interface TablesSectionProps {
  refreshKey: number;
  focusImport: string | null;
  onFocusHandled: () => void;
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value.toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₽`;
}

function cellKey(cell: CellRef) {
  return `${cell.itemId}:${cell.key}`;
}

export default function TablesSection({
  refreshKey,
  focusImport,
  onFocusHandled,
}: TablesSectionProps) {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const [loadingImports, setLoadingImports] = useState(true);
  const [loadingItems, setLoadingItems] = useState(false);
  const [error, setError] = useState('');

  const [annotations, setAnnotations] = useState<Annotations>({
    cells: {},
    columns: {},
    comments: {},
  });

  const [selected, setSelected] = useState<CellRef | null>(null);
  const [editing, setEditing] = useState<{
    cell: CellRef;
    value: string;
  } | null>(null);
  const [popover, setPopover] = useState<'color' | 'comment' | null>(null);
  const [colMenuKey, setColMenuKey] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const [editingItem, setEditingItem] = useState<PurchaseItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<PurchaseItem | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const toolsRef = useRef<HTMLDivElement>(null);
  const searchTimer = useRef<number | null>(null);

  // --- загрузка списка таблиц ---

  const loadImports = useCallback(async (preferredId?: string | null) => {
    setLoadingImports(true);

    try {
      const response = await procurementApi.getImports();
      setImports(response.results);

      if (preferredId) {
        setSelectedId(preferredId);
      } else {
        setSelectedId((current) =>
          current !== null &&
          response.results.some((item) => item.id === current)
            ? current
            : (response.results[0]?.id ?? null),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось загрузить таблицы',
      );
    } finally {
      setLoadingImports(false);
    }
  }, []);

  useEffect(() => {
    loadImports(focusImport);
    if (focusImport) onFocusHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, focusImport]);

  // --- загрузка строк ---

  const loadItems = useCallback(
    async (importId: string, currentPage: number, query: string) => {
      setLoadingItems(true);
      setError('');

      try {
        const response = await procurementApi.getItems(
          importId,
          currentPage,
          PAGE_SIZE,
          query,
        );
        setItems(response.results);
        setCount(response.count);
        setPage(currentPage);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Не удалось загрузить записи',
        );
        setItems([]);
        setCount(0);
      } finally {
        setLoadingItems(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (selectedId === null) return;

    loadItems(selectedId, 1, search);
    setSelected(null);
    setEditing(null);
    setPopover(null);

    procurementApi
      .getAnnotations(selectedId)
      .then(setAnnotations)
      .catch(() => undefined);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selectedId === null) return;

    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      loadItems(selectedId, 1, search);
    }, 300);

    return () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [search, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- закрытие всплывашек по клику вне ---

  useEffect(() => {
    if (!popover && !colMenuKey) return;

    const onPointerDown = (event: PointerEvent) => {
      if (toolsRef.current?.contains(event.target as Node)) return;
      if ((event.target as HTMLElement).closest?.('.col-menu')) return;
      if ((event.target as HTMLElement).closest?.('.sheet__col-menu-btn'))
        return;

      setPopover(null);
      setColMenuKey(null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPopover(null);
        setColMenuKey(null);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [popover, colMenuKey]);

  // --- сохранение пометок ---

  const persistAnnotations = (next: Annotations) => {
    setAnnotations(next);
    if (selectedId !== null) {
      procurementApi.saveAnnotations(selectedId, next).catch(() => undefined);
    }
  };

  const applyCellColor = (colorId: string | null) => {
    if (!selected) return;

    const next: Annotations = {
      ...annotations,
      cells: { ...annotations.cells },
    };

    if (colorId) next.cells[cellKey(selected)] = colorId;
    else delete next.cells[cellKey(selected)];

    persistAnnotations(next);
    setPopover(null);
  };

  const applyColumnColor = (key: string, colorId: string | null) => {
    const next: Annotations = {
      ...annotations,
      columns: { ...annotations.columns },
    };

    if (colorId) next.columns[key] = colorId;
    else delete next.columns[key];

    persistAnnotations(next);
    setColMenuKey(null);
  };

  const addComment = () => {
    if (!selected || !commentDraft.trim()) return;

    const next: Annotations = {
      ...annotations,
      comments: { ...annotations.comments },
    };

    const list = next.comments[cellKey(selected)] ?? [];
    list.push({
      id: Date.now(),
      author: 'Андрей Иванов',
      text: commentDraft.trim(),
      created_at: new Date().toISOString(),
    });

    next.comments[cellKey(selected)] = list;
    persistAnnotations(next);
    setCommentDraft('');
  };

  // --- редактирование ячеек ---

  const startEditing = (item: PurchaseItem, column: ColumnDef) => {
    if (column.key === 'rownum') return;

    const raw = item[column.key];
    const value =
      raw === null || raw === undefined
        ? ''
        : typeof raw === 'object'
          ? ''
          : String(raw);

    setEditing({ cell: { itemId: item.id, key: column.key }, value });
    setPopover(null);
  };

  const commitEditing = async () => {
    if (!editing) return;

    const { cell, value } = editing;
    const column = COLUMNS.find((entry) => entry.key === cell.key);

    let parsed: string | number | null;

    if (column?.num) {
      parsed = value.trim() === '' ? null : Number(value.replace(',', '.'));
      if (parsed !== null && !Number.isFinite(parsed)) {
        setError('Введите число');
        return;
      }
    } else {
      parsed = value;
    }

    try {
      await procurementApi.updateItem(cell.itemId, {
        [cell.key]: parsed,
      } as Partial<PurchaseItem>);
      setItems((list) =>
        list.map((entry) =>
          entry.id === cell.itemId ? { ...entry, [cell.key]: parsed } : entry,
        ),
      );
      setEditing(null);
      setError('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось сохранить ячейку',
      );
    }
  };

  // --- удаление записи ---

  const confirmDeleteItem = async () => {
    if (!deletingItem) return;

    setActionLoading(true);

    try {
      await procurementApi.deleteItem(deletingItem.id);
      setDeletingItem(null);

      if (selectedId !== null) {
        const nextPage = items.length === 1 && page > 1 ? page - 1 : page;
        loadItems(selectedId, nextPage, search);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось удалить запись',
      );
    } finally {
      setActionLoading(false);
    }
  };

  // --- рендер ---

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const selectedColumn = selected
    ? COLUMNS.find((column) => column.key === selected.key)
    : null;
  const selectedComments = selected
    ? (annotations.comments[cellKey(selected)] ?? [])
    : [];

  const renderCellValue = (item: PurchaseItem, column: ColumnDef): string => {
    if (column.key === 'rownum')
      return String((page - 1) * PAGE_SIZE + items.indexOf(item) + 1);
    if (column.key === 'nomenclature')
      return item.nomenclature || 'Без названия';
    if (column.key === 'unit') return item.unit || '—';
    if (column.key === 'destination') return item.destination || '—';
    if (column.key === 'purpose') return item.purpose || '—';

    const value = item[column.key] as number | null;
    return column.money ? formatMoney(value) : formatNumber(value);
  };

  return (
    <div>
      <div className='section-head'>
        <div>
          <h2>Таблицы</h2>
          <p>
            Выбор таблицы, редактирование ячеек, комментарии и цветовые пометки
          </p>
        </div>

        <div className='search-wrap'>
          <Search size={15} />
          <input
            type='search'
            className='input'
            placeholder='Поиск по таблице...'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label='Поиск по таблице'
          />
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

      <div className='table-picker' role='tablist' aria-label='Выбор таблицы'>
        <span className='table-picker__label'>Таблица:</span>
        {loadingImports ? (
          <span className='table-picker__label'>загрузка...</span>
        ) : (
          imports.map((item) => (
            <button
              key={item.id}
              type='button'
              role='tab'
              aria-selected={selectedId === item.id}
              className={`table-pill ${selectedId === item.id ? 'table-pill--active' : ''}`}
              onClick={() => setSelectedId(item.id)}
            >
              {item.name}
              <span className='mono'>
                {item.row_count} · {DATA_TYPE_SHORT[item.data_type]}
              </span>
            </button>
          ))
        )}
      </div>

      {selectedId === null && !loadingImports ? (
        <div className='empty-state'>
          <span className='empty-state__icon'>
            <Search size={20} strokeWidth={1.6} />
          </span>
          <h3>Нет доступных таблиц</h3>
          <p>Сначала загрузите Excel-файл в разделе «Загрузка файлов».</p>
        </div>
      ) : (
        <>
          <div className='sheet-tools' ref={toolsRef}>
            <span className='sheet-tools__hint'>
              Двойной клик по ячейке — редактирование · клик — выделение
            </span>

            {selected && (
              <span className='sheet-tools__target'>
                {selectedColumn?.label} · запись #{selected.itemId}
                {selectedComments.length > 0 &&
                  ` · ${selectedComments.length} комм.`}
              </span>
            )}

            <span className='sheet-tools__spacer' />

            {selectedId && (
              <>
                <a className='btn btn--outline btn--small' href={getImportExportUrl(selectedId, 'xlsx')} download>
                  <Download size={14} /> Excel
                </a>
                <a className='btn btn--outline btn--small' href={getImportExportUrl(selectedId, 'csv')} download>
                  CSV
                </a>
                <a className='btn btn--outline btn--small' href={getImportExportUrl(selectedId, 'zip')} download>
                  Файлы ZIP
                </a>
              </>
            )}

            {selected && (
              <>
                <button
                  type='button'
                  className='btn btn--outline btn--small'
                  onClick={() => {
                    setPopover(popover === 'comment' ? null : 'comment');
                    setCommentDraft('');
                  }}
                  aria-expanded={popover === 'comment'}
                >
                  <MessageSquarePlus size={14} />
                  Комментарий
                </button>
                <button
                  type='button'
                  className='btn btn--outline btn--small'
                  onClick={() =>
                    setPopover(popover === 'color' ? null : 'color')
                  }
                  aria-expanded={popover === 'color'}
                >
                  <Palette size={14} />
                  Цвет
                </button>
              </>
            )}

            {popover === 'color' && selected && (
              <div className='pop' role='dialog' aria-label='Цвет ячейки'>
                <div className='pop__head'>Цвет ячейки</div>
                <div className='pop__body'>
                  <div className='palette'>
                    {HIGHLIGHTS.map((color) => (
                      <button
                        key={color.id}
                        type='button'
                        className={`palette__swatch hl-${color.id}`}
                        title={color.title}
                        aria-label={`Подсветить: ${color.title}`}
                        onClick={() => applyCellColor(color.id)}
                      />
                    ))}
                  </div>
                  <button
                    type='button'
                    className='btn btn--ghost btn--small palette__clear'
                    onClick={() => applyCellColor(null)}
                  >
                    Снять выделение
                  </button>
                </div>
              </div>
            )}

            {popover === 'comment' && selected && (
              <div
                className='pop'
                role='dialog'
                aria-label='Комментарии к ячейке'
              >
                <div className='pop__head'>
                  Комментарии · {selectedColumn?.label}
                </div>
                <div className='pop__body'>
                  {selectedComments.length === 0 ? (
                    <p
                      style={{
                        fontSize: 12.5,
                        color: 'var(--ink-muted)',
                        marginBottom: 10,
                      }}
                    >
                      Пока нет комментариев к этой ячейке.
                    </p>
                  ) : (
                    <div className='comment-list'>
                      {selectedComments.map((comment) => (
                        <div className='comment-item' key={comment.id}>
                          <div className='comment-item__head'>
                            <strong>{comment.author}</strong>
                            <time>
                              {new Date(comment.created_at).toLocaleDateString(
                                'ru-RU',
                                {
                                  day: '2-digit',
                                  month: '2-digit',
                                },
                              )}{' '}
                              {new Date(comment.created_at).toLocaleTimeString(
                                'ru-RU',
                                {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                },
                              )}
                            </time>
                          </div>
                          <p>{comment.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className='comment-form'>
                    <input
                      type='text'
                      className='input'
                      placeholder='Добавить комментарий...'
                      value={commentDraft}
                      onChange={(event) => setCommentDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') addComment();
                      }}
                      aria-label='Текст комментария'
                    />
                    <button
                      type='button'
                      className='btn btn--teal btn--small'
                      onClick={addComment}
                      disabled={!commentDraft.trim()}
                    >
                      ОК
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className='sheet-wrap'>
            <div className='sheet-scroll'>
              <table className='sheet'>
                <thead>
                  <tr>
                    <th style={{ width: 46 }}>
                      <div className='sheet__th-inner'>
                        <span className='sheet__th-name'>№</span>
                      </div>
                    </th>

                    {COLUMNS.map((column) => {
                      const columnColor = annotations.columns[column.key];
                      return (
                        <th
                          key={column.key}
                          className={
                            columnColor ? `hl-${columnColor}` : undefined
                          }
                        >
                          <div className='sheet__th-inner'>
                            <span className='sheet__th-title'>
                              <span className='sheet__th-name'>
                                {column.label}
                              </span>
                            </span>
                            <button
                              type='button'
                              className={`sheet__col-menu-btn ${
                                colMenuKey === column.key
                                  ? 'sheet__col-menu-btn--open'
                                  : ''
                              }`}
                              aria-label={`Меню колонки ${column.label}`}
                              aria-expanded={colMenuKey === column.key}
                              onClick={() =>
                                setColMenuKey(
                                  colMenuKey === column.key ? null : column.key,
                                )
                              }
                            >
                              <ChevronDown size={13} />
                            </button>

                            {colMenuKey === column.key && (
                              <div
                                className='col-menu'
                                role='dialog'
                                aria-label={`Подсветка колонки ${column.label}`}
                              >
                                <div className='col-menu__title'>
                                  Подсветить столбец
                                </div>
                                <div className='palette'>
                                  {HIGHLIGHTS.map((color) => (
                                    <button
                                      key={color.id}
                                      type='button'
                                      className={`palette__swatch hl-${color.id}`}
                                      title={color.title}
                                      aria-label={`Подсветить столбец: ${color.title}`}
                                      onClick={() =>
                                        applyColumnColor(column.key, color.id)
                                      }
                                    />
                                  ))}
                                </div>
                                <button
                                  type='button'
                                  className='btn btn--ghost btn--small palette__clear'
                                  onClick={() =>
                                    applyColumnColor(column.key, null)
                                  }
                                >
                                  Снять выделение
                                </button>
                              </div>
                            )}
                          </div>
                        </th>
                      );
                    })}

                    <th style={{ width: 92 }}>
                      <div className='sheet__th-inner'>
                        <span className='sheet__th-name'>Действия</span>
                      </div>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {loadingItems ? (
                    <tr>
                      <td
                        colSpan={COLUMNS.length + 2}
                        style={{ padding: 40, textAlign: 'center' }}
                      >
                        <span
                          className='spin'
                          style={{ margin: '0 auto 10px', display: 'block' }}
                        />
                        <span
                          style={{ color: 'var(--ink-muted)', fontSize: 13 }}
                        >
                          Загрузка записей...
                        </span>
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={COLUMNS.length + 2}
                        style={{ padding: 40, textAlign: 'center' }}
                      >
                        <span
                          style={{ color: 'var(--ink-muted)', fontSize: 13 }}
                        >
                          {search
                            ? 'По запросу ничего не найдено'
                            : 'В этой таблице пока нет записей'}
                        </span>
                      </td>
                    </tr>
                  ) : (
                    items.map((item, index) => (
                      <tr key={item.id}>
                        <td
                          className='is-num'
                          style={{ color: 'var(--ink-faint)' }}
                        >
                          {(page - 1) * PAGE_SIZE + index + 1}
                        </td>

                        {COLUMNS.map((column) => {
                          const key = cellKey({
                            itemId: item.id,
                            key: column.key,
                          });
                          const cellColor =
                            annotations.cells[key] ??
                            annotations.columns[column.key] ??
                            null;
                          const isSelected =
                            selected?.itemId === item.id &&
                            selected.key === column.key;
                          const isEditingNow =
                            editing?.cell.itemId === item.id &&
                            editing.cell.key === column.key;
                          const comments = annotations.comments[key];

                          return (
                            <td
                              key={column.key}
                              className={[
                                column.num ? 'is-num' : '',
                                column.wide ? 'is-name' : '',
                                cellColor ? `hl-${cellColor}` : '',
                                isSelected && !isEditingNow
                                  ? 'is-selected'
                                  : '',
                                isEditingNow ? 'is-editing' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              onClick={() => {
                                setSelected({
                                  itemId: item.id,
                                  key: column.key,
                                });
                                setPopover(null);
                              }}
                              onDoubleClick={() => startEditing(item, column)}
                            >
                              {isEditingNow ? (
                                <input
                                  className={`sheet__cell-input ${column.num ? 'is-num' : ''}`}
                                  value={editing?.value ?? ''}
                                  autoFocus
                                  onChange={(event) =>
                                    setEditing({
                                      cell: {
                                        itemId: item.id,
                                        key: column.key,
                                      },
                                      value: event.target.value,
                                    })
                                  }
                                  onBlur={() => void commitEditing()}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter')
                                      void commitEditing();
                                    if (event.key === 'Escape')
                                      setEditing(null);
                                  }}
                                  aria-label={`Редактирование: ${column.label}`}
                                />
                              ) : (
                                renderCellValue(item, column)
                              )}

                              {comments &&
                                comments.length > 0 &&
                                !isEditingNow && (
                                  <button
                                    type='button'
                                    className='sheet__comment-dot'
                                    title={`${comments.length} комментариев`}
                                    aria-label={`Комментарии (${comments.length})`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setSelected({
                                        itemId: item.id,
                                        key: column.key,
                                      });
                                      setPopover('comment');
                                    }}
                                  />
                                )}
                            </td>
                          );
                        })}

                        <td>
                          <div className='sheet__row-actions'>
                            <button
                              type='button'
                              className='btn btn--ghost btn--small btn--icon'
                              title='Редактировать запись'
                              aria-label={`Редактировать ${item.nomenclature}`}
                              onClick={() => setEditingItem(item)}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type='button'
                              className='btn btn--ghost btn--small btn--icon'
                              title='Удалить запись'
                              aria-label={`Удалить ${item.nomenclature}`}
                              onClick={() => setDeletingItem(item)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className='sheet__foot'>
              <span>
                Показано <strong>{items.length}</strong> из{' '}
                <strong>{count.toLocaleString('ru-RU')}</strong> записей
              </span>

              <div className='pagination'>
                <button
                  type='button'
                  className='pagination__page'
                  disabled={page <= 1 || loadingItems}
                  onClick={() =>
                    selectedId !== null &&
                    loadItems(selectedId, page - 1, search)
                  }
                  aria-label='Предыдущая страница'
                >
                  <ChevronLeft size={14} />
                </button>
                <span
                  className='mono'
                  style={{ fontSize: 12, color: 'var(--ink-muted)' }}
                >
                  {page} / {totalPages}
                </span>
                <button
                  type='button'
                  className='pagination__page'
                  disabled={page >= totalPages || loadingItems}
                  onClick={() =>
                    selectedId !== null &&
                    loadItems(selectedId, page + 1, search)
                  }
                  aria-label='Следующая страница'
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {editingItem && (
        <EditItemModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
            if (selectedId !== null) loadItems(selectedId, page, search);
          }}
        />
      )}

      {deletingItem && (
        <DeleteConfirmModal
          title='Удалить запись?'
          message={`Запись «${deletingItem.nomenclature || 'Без названия'}» будет удалена без возможности восстановления.`}
          loading={actionLoading}
          onClose={() => setDeletingItem(null)}
          onConfirm={confirmDeleteItem}
        />
      )}
    </div>
  );
}
