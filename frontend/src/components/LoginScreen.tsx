import { useState, type FormEvent } from 'react';
import { Lock, LogIn } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Введите логин и пароль.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не удалось выполнить вход.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className='auth-page'>
      <form className='auth-card' onSubmit={handleSubmit}>
        <div className='auth-card__head'>
          <span className='auth-card__icon'>
            <Lock size={20} />
          </span>
          <div>
            <h2>Вход в систему</h2>
            <p>Сервис оптимизации IT-закупок</p>
          </div>
        </div>

        {error && <div className='alert alert--error'>{error}</div>}

        <label className='field'>
          <span>Логин</span>
          <input
            className='input'
            type='text'
            autoComplete='username'
            placeholder='Введите логин'
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={submitting}
          />
        </label>

        <label className='field'>
          <span>Пароль</span>
          <input
            className='input'
            type='password'
            autoComplete='current-password'
            placeholder='Введите пароль'
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
          />
        </label>

        <button
          className='btn btn--primary'
          type='submit'
          disabled={submitting}
        >
          <LogIn size={16} />
          {submitting ? 'Входим...' : 'Войти'}
        </button>
      </form>
    </div>
  );
}
