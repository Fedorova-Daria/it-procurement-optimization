import { useEffect, useState } from 'react';
import { Check, UserPlus } from 'lucide-react';

type Account = { id: number; login: string; phone: string; role: string; active: boolean };

async function accountRequest(body: Record<string, unknown>, method: 'POST' | 'PATCH') {
  await fetch('/api/auth/csrf/', { credentials: 'same-origin' });
  const csrf = document.cookie.split('; ').find((part) => part.startsWith('csrftoken='))?.split('=').slice(1).join('=');
  return fetch('/api/accounts/', {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRFToken': decodeURIComponent(csrf) } : {}) },
    body: JSON.stringify(body),
  });
}

export default function AccountsSection({ role }: { role: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState('');
  const [login, setLogin] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newRole, setNewRole] = useState('Сотрудник');
  const visibleAccounts = role === 'Координатор'
    ? accounts.filter((account) => account.role === 'Сотрудник')
    : accounts;

  const load = () => fetch('/api/accounts/', { credentials: 'same-origin' }).then(async (r) => {
    const data = await r.json(); if (!r.ok) throw new Error(data.detail || 'Ошибка загрузки'); setAccounts(data);
  }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const toggle = async (account: Account) => {
    const response = await accountRequest({id:account.id, active:!account.active}, 'PATCH');
    const data = await response.json(); if (!response.ok) setError(data.detail || 'Ошибка изменения'); else setAccounts((rows) => rows.map((row) => row.id === account.id ? data : row));
  };
  const changeRole = async (account: Account, nextRole: string) => {
    const response = await accountRequest({id:account.id, role:nextRole}, 'PATCH');
    const data = await response.json();
    if (!response.ok) setError(data.detail || 'Не удалось изменить роль');
    else setAccounts((rows) => rows.map((row) => row.id === account.id ? data : row));
  };
  const create = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    const response = await accountRequest({login, phone, password, role:newRole}, 'POST');
    const data = await response.json(); if (!response.ok) { setError(data.detail || 'Ошибка создания'); return; }
    setLogin(''); setPhone(''); setPassword(''); await load();
  };
  const updatePhone = (value: string) => {
    const digitsAndPlus = value.replace(/[^\d+]/g, '');
    setPhone(digitsAndPlus.startsWith('+')
      ? `+${digitsAndPlus.slice(1).replace(/\+/g, '')}`
      : digitsAndPlus.replace(/\+/g, ''));
  };
  return <section>
    <div className='section-head'><div><h2>Аккаунты</h2><p>Логины, телефоны, роли и активность. Пароли хранятся защищённо и не отображаются.</p></div></div>
    {error && <div className='alert alert--error'>{error}</div>}
    {(role === 'Администратор' || role === 'Координатор') && <form className='account-create' onSubmit={create}>
      <input className='input' placeholder='Логин (по умолчанию str)' value={login} onChange={(e)=>setLogin(e.target.value)} />
      <input className='input' type='tel' inputMode='tel' autoComplete='tel' placeholder='Телефон' value={phone} onChange={(e)=>updatePhone(e.target.value)} />
      <input className='input' type='password' placeholder='Временный пароль (минимум 8 символов)' value={password} onChange={(e)=>setPassword(e.target.value)} required />
      {role === 'Администратор' ? <select className='input' value={newRole} onChange={(e)=>setNewRole(e.target.value)}>{['Сотрудник','Координатор','Администратор'].map((r)=><option key={r}>{r}</option>)}</select> : <span className='input' aria-label='Роль нового аккаунта'>Роль: Сотрудник</span>}
      <button className='btn btn--primary' type='submit'><UserPlus size={15}/>Создать</button>
    </form>}
    <div className='accounts-table-wrap'><table className='accounts-table'><thead><tr><th>Логин</th><th>Телефон</th><th>Уровень доступа</th><th className='accounts-table__active'>Активен</th></tr></thead><tbody>
      {visibleAccounts.map((account)=><tr key={account.id}><td>{account.login}</td><td>{account.phone || '—'}</td><td>{role === 'Администратор' ? <select className='account-role-select' value={account.role} onChange={(event)=>changeRole(account,event.target.value)} aria-label={`Роль аккаунта ${account.login}`}>{['Сотрудник','Координатор','Администратор'].map((item)=><option key={item}>{item}</option>)}</select> : account.role}</td><td className='accounts-table__active'><button type='button' className={`account-toggle ${account.active?'account-toggle--on':''}`} onClick={()=>toggle(account)} aria-label='Переключить активность'>{account.active&&<Check size={14}/>}</button></td></tr>)}
    </tbody></table></div>
  </section>;
}
