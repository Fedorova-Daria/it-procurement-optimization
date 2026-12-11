import { Bell, Check, LogOut, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';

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
  const { user, role, signIn, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>(INITIAL_NOTICES);
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const unread = notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    if (!open && !loginOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setLoginOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setLoginOpen(false);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, loginOpen]);

  const markAllRead = () => {
    setNotices((list) => list.map((notice) => ({ ...notice, read: true })));
  };

  const submitLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError('');
    try {
      await signIn(username.trim(), password);
      setUsername('');
      setPassword('');
      setLoginOpen(false);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Ошибка входа');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    setLoginError('');
    await signOut();
    setLoginOpen(false);
  };

  const displayName = user?.username ?? '';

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
        <div className='notif' ref={notifRef}>
          <button
            type='button'
            className={`notif__bell${open ? ' notif__bell--open' : ''}`}
            aria-label='Уведомления'
            aria-expanded={open}
            onClick={() => {
              setOpen((value) => !value);
              setLoginOpen(false);
            }}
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

        <div className='account' ref={accountRef}>
          <button
            type='button'
            className='avatar'
            title={
              displayName
                ? `${displayName} (${role ?? 'Сотрудник'})`
                : 'Профиль и вход'
            }
            aria-label='Открыть меню аккаунта'
            aria-expanded={loginOpen}
            onClick={() => {
              setLoginOpen((value) => !value);
              setOpen(false);
            }}
          >
            {displayName ? (
              displayName.slice(0, 2).toUpperCase()
            ) : (
              <UserRound size={18} />
            )}
          </button>

          {loginOpen && (
            <div className='account__panel'>
              {displayName && (
                <div className='account__meta'>
                  <strong>{displayName}</strong>
                  <span className='account__role'>
                    Роль: {role ?? 'Сотрудник'}
                  </span>
                </div>
              )}

              <form onSubmit={submitLogin} style={{ display: 'grid', gap: 10 }}>
                <strong>
                  {displayName ? 'Сменить аккаунт' : 'Вход в систему'}
                </strong>
                <label>
                  Логин
                  <input
                    autoComplete='username'
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Пароль
                  <input
                    type='password'
                    autoComplete='current-password'
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>
                {loginError && (
                  <span className='account__error'>{loginError}</span>
                )}
                <button
                  className='btn btn--primary'
                  type='submit'
                  disabled={loginBusy}
                >
                  {loginBusy ? 'Входим…' : 'Войти'}
                </button>
              </form>

              {displayName && (
                <button
                  type='button'
                  className='btn btn--ghost'
                  onClick={handleLogout}
                >
                  <LogOut size={15} />
                  Выйти
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
