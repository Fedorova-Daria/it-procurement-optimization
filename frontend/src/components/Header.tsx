import { Bell, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Notice {
  id: number;
  title: string;
  text: string;
  time: string;
  read: boolean;
}

const INITIAL_NOTICES: Notice[] = [
  {
    id: 1,
    title: 'Импорт завершён',
    text: 'Таблица «План закупок ИТ 2026» успешно загружена — 12 записей.',
    time: '12:40',
    read: false,
  },
  {
    id: 2,
    title: 'Новый комментарий',
    text: 'К ячейке «Номенклатура» добавлен комментарий в таблице «История закупок 2025».',
    time: '11:05',
    read: false,
  },
  {
    id: 3,
    title: 'Напоминание',
    text: 'Обновите остатки: данные склада не синхронизировались более 7 дней.',
    time: 'Вчера',
    read: false,
  },
  {
    id: 4,
    title: 'Система готова',
    text: 'Модуль проверки документов будет доступен в следующем обновлении.',
    time: 'Вчера',
    read: true,
  },
];

export default function Header({ sectionLabel }: { sectionLabel: string }) {
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>(INITIAL_NOTICES);
  const rootRef = useRef<HTMLDivElement>(null);

  const unread = notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const markAllRead = () => {
    setNotices((list) => list.map((notice) => ({ ...notice, read: true })));
  };

  return (
    <header className='topbar'>
      <div className='topbar__logo'>
        <span className='topbar__mark' aria-hidden='true'>
          ОКИ
        </span>
        <div className='topbar__titles'>
          <h1>Координация закупок</h1>
          <p>Система анализа и оптимизации закупок</p>
        </div>
      </div>

      <span className='topbar__section'>{sectionLabel}</span>

      <div className='topbar__spacer' />

      <div className='topbar__user'>
        <div className='notif' ref={rootRef}>
          <button
            type='button'
            className={`notif__bell${open ? ' notif__bell--open' : ''}`}
            aria-label='Уведомления'
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <Bell size={17} strokeWidth={2} />
            {unread > 0 && (
              <span
                className='notif__badge'
                aria-label={`${unread} непрочитанных`}
              >
                {unread}
              </span>
            )}
          </button>

          {open && (
            <div
              className='notif__panel'
              role='dialog'
              aria-label='Уведомления'
            >
              <div className='notif__head'>
                <strong>Уведомления</strong>
                {unread > 0 && (
                  <button
                    type='button'
                    className='notif__readall'
                    onClick={markAllRead}
                  >
                    Прочитать все
                  </button>
                )}
              </div>

              <div className='notif__list'>
                {notices.map((notice) => (
                  <div
                    key={notice.id}
                    className={`notif__item ${
                      notice.read ? 'notif__item--read' : 'notif__item--unread'
                    }`}
                  >
                    <span className='notif__dot' aria-hidden='true' />
                    <div className='notif__body'>
                      <strong>{notice.title}</strong>
                      <p>{notice.text}</p>
                      <span className='notif__time'>
                        {notice.time}
                        {notice.read && (
                          <>
                            {' '}
                            ·{' '}
                            <Check
                              size={10}
                              style={{ verticalAlign: '-1px' }}
                            />{' '}
                            прочитано
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <span className='avatar' title='Андрей Иванов — администратор'>
          АИ
        </span>
      </div>
    </header>
  );
}
