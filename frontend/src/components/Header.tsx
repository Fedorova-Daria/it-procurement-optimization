import { Bell, Check, UserRound } from 'lucide-react';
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

export default function Header({ sectionLabel, onLogin }: { sectionLabel: string; onLogin: (role: string) => void }) {
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>(INITIAL_NOTICES);
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginName, setLoginName] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const unread = notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    if (!open && !loginOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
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
      await fetch('/api/auth/csrf/', { credentials: 'same-origin' });
      const csrfToken = document.cookie.split('; ').find((part) => part.startsWith('csrftoken='))?.split('=').slice(1).join('=');
      const response = await fetch('/api/auth/login/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRFToken': decodeURIComponent(csrfToken) } : {}) },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Не удалось войти');
      setLoginName(data.username);
      onLogin(data.roles.includes('Администратор') ? 'Администратор' : data.roles.includes('Координатор') ? 'Координатор' : 'Сотрудник');
      setPassword('');
      setLoginOpen(false);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Ошибка входа');
    } finally {
      setLoginBusy(false);
    }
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

        <div className='account' onMouseEnter={() => setLoginOpen(true)}>
          <button type='button' className='avatar' title='Нажмите, чтобы открыть или закрыть вход' aria-label='Открыть или закрыть окно входа' aria-expanded={loginOpen} onClick={() => setLoginOpen((value) => !value)}>
            {loginName ? loginName.slice(0, 2).toUpperCase() : <UserRound size={18} />}
          </button>
          {loginOpen && (
            <form className='account__panel' onSubmit={submitLogin}>
              <strong>Вход в систему</strong>
              <label>Логин<input autoComplete='username' value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
              <label>Пароль<input type='password' autoComplete='current-password' value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
              {loginError && <span className='account__error'>{loginError}</span>}
              {loginName && <span className='account__success'>Вы вошли как {loginName}</span>}
              <button className='btn btn--primary' type='submit' disabled={loginBusy}>{loginBusy ? 'Входим…' : 'Войти'}</button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
