import { BarChart3, FileCheck2, FileUp, Table2, Users, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { SectionKey } from '@/App';
import { useAuth } from '@/context/AuthContext';

interface SidebarProps {
  open: boolean;
  section: SectionKey;
  onSelect: (section: SectionKey) => void;
  onClose: () => void;
  accountRole: string;
}

const NAV_ITEMS: { key: SectionKey; label: string; icon: typeof FileUp }[] = [
  { key: 'files', label: 'Загрузка файлов', icon: FileUp },
  { key: 'tables', label: 'Таблицы', icon: Table2 },
  { key: 'analytics', label: 'Аналитика', icon: BarChart3 },
  { key: 'doccheck', label: 'Проверка документов', icon: FileCheck2 },
  { key: 'accounts', label: 'Аккаунты', icon: Users },
];

export default function Sidebar({
  open,
  section,
  onSelect,
  onClose,
  accountRole,
}: SidebarProps) {
  const { user } = useAuth();
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <>
      {open && (
        <div
          className='sidebar__backdrop'
          onClick={onClose}
          aria-hidden='true'
        />
      )}

      <aside
        ref={panelRef}
        className={`sidebar${open ? ' sidebar--open' : ''}`}
        aria-label='Навигация по разделам'
        aria-hidden={!open}
      >
        <div className='sidebar__brand'>
          <span className='sidebar__mark' aria-hidden='true'>
            ОКИ
          </span>
          <div>
            <strong>ОКИ</strong>
            <span>Оптимизация закупок</span>
          </div>
          <button
            type='button'
            className='modal-close'
            style={{ marginLeft: 'auto' }}
            onClick={onClose}
            aria-label='Закрыть меню'
          >
            <X size={15} />
          </button>
        </div>

        <nav className='sidebar__nav'>
          <span className='sidebar__label'>Разделы</span>

          {NAV_ITEMS.filter(
            (item) => item.key !== 'accounts' || accountRole !== 'Сотрудник',
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type='button'
                className={`sidebar__item ${
                  section === item.key ? 'sidebar__item--active' : ''
                }`}
                onClick={() => onSelect(item.key)}
                tabIndex={open ? 0 : -1}
              >
                <Icon size={17} strokeWidth={1.9} />
                {item.label}
              </button>
            );
          })}

          <div className='sidebar__divider' />
          <span className='sidebar__label'>Скоро</span>

          <button
            type='button'
            className='sidebar__item'
            disabled
            title='В разработке'
          >
            <BarChart3 size={17} strokeWidth={1.9} />
            Дашборд закупщика
          </button>

          <button
            type='button'
            className='sidebar__item'
            disabled
            title='В разработке'
          >
            <FileCheck2 size={17} strokeWidth={1.9} />
            Сравнение версий
          </button>
        </nav>

        <div className='sidebar__footer'>
          {user && (
            <div style={{ marginBottom: 6, color: 'rgba(255,255,255,0.72)' }}>
              {user.username} · {accountRole}
            </div>
          )}
          ОКИ · внутренняя система
          <br />
          координации закупок
        </div>
      </aside>
    </>
  );
}
