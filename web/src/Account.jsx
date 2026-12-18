import React, {useState, useEffect} from 'react'
import {ArrowLeft, Copy, Check, KeyRound, WandSparkles, Search, Eye, EyeOff} from 'lucide-react'
import { api } from './data'
import Landscape from './Landscape'

export function Logo() {
  return <a className="logo" href="/"><img width="36" height="36" src="/icon.svg" alt=""/>Ритм</a>
}

export function Auth({root,mode,token}) {
  const [error,setError] = useState(root.dataset.error || '')
  const [busy,setBusy] = useState(false)
  const [reveal,setReveal] = useState(false)
  const [done,setDone] = useState(false)
  const login = mode === 'signin'
  const register = mode === 'register'
  const forgot = mode === 'forgot'
  const needsPassword = login || register || mode === 'reset'
  const [title,action] = ({
    signin:['Рады видеть','Войти'], register:['Создать аккаунт','Зарегистрироваться'],
    forgot:['Забыли пароль?','Отправить запрос'], login:['Вход по ссылке','Войти в аккаунт'],
    reset:['Новый пароль','Сменить пароль'], expired:['Сеанс входа истёк','Попробовать снова']
  })[mode]
  async function submit(event) {
    if (login) return
    event.preventDefault()
    setError('')
    setBusy(true)
    const fields = Object.fromEntries(new FormData(event.target))
    try {
      if (register || forgot) {
        await api('/auth/' + (register ? 'register' : 'request'), 'POST', fields)
      } else {
        await api('/auth/use/' + mode, 'POST', {...fields,token})
      }
      if (forgot || mode === 'reset') setDone(true)
      else location.replace('/')
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <main className="auth">
    <section className="authbox">
      <div className="authpic"><Landscape/><Logo/></div>
      <div className="authbody">
        {done ? <>
          <h2>{forgot?'Запрос отправлен':'Пароль изменён'}</h2>
          <p>{forgot?'Если аккаунт существует, запрос появится у администратора. Свяжитесь с ним, чтобы получить одноразовую ссылку.':'Все старые сеансы завершены. Войдите с новым паролем.'}</p>
          <a className="btn primary wide" href="/api/auth/start">Перейти ко входу</a>
        </> : <>
          <h2>{title}</h2>
          {forgot && <p>Укажите почту аккаунта. Администратор увидит запрос на сброс пароля.</p>}
          {mode === 'login' && <p>Одноразовая ссылка откроет аккаунт на этом устройстве. Используйте её, только если запрашивали вход.</p>}
          {register && <p>У вас появятся личные списки и задачи на всех устройствах. Гостевые задачи останутся в этом браузере.</p>}
          {mode === 'expired' ? <a className="btn primary wide" href="/api/auth/start">{action}</a> :
          <form action={root.dataset.action} method="post" onSubmit={submit}>
            {register && <label>Имя<input required name="name" autoComplete="given-name" maxLength={60} placeholder="Ваше имя"/></label>}
            {(forgot || login || register) && <label>Электронная почта
              <input required type="email" name={login?'username':'email'} autoComplete="username" defaultValue={root.dataset.email} placeholder="name@example.com" maxLength={254}/>
            </label>}
            {needsPassword && <label>{mode==='reset'?'Новый пароль':'Пароль'}
              <span className="pwd"><input required type={reveal?'text':'password'} name="password" autoComplete={login?'current-password':'new-password'} minLength={login?1:10} maxLength={128} placeholder={login?'Введите пароль':'Не менее 10 символов'}/>
              <button type="button" className="icon" aria-label="Показать или скрыть пароль" onClick={()=>setReveal(!reveal)}>{reveal?<EyeOff/>:<Eye/>}</button></span>
            </label>}
            {login && <a href="/?auth=forgot">Забыли пароль?</a>}
            {error && <p className="error" role="alert">{error}</p>}
            <button type="submit" className="btn primary wide" disabled={busy}>{busy?'Подождите…':action}</button>
          </form>}
          {login && <div className="authlink">Впервые здесь? <a href="/?auth=register">Регистрация</a></div>}
          {!login && mode!=='expired' && <a className="authlink" href="/api/auth/start">Войти по паролю</a>}
        </>}
      </div>
    </section>
    <a href="/" className="lineback"><ArrowLeft/> К задачам</a>
  </main>
}

export function Admin({user}) {
  const [people,setPeople] = useState([])
  const [search,setSearch] = useState('')
  const [error,setError] = useState('')
  const [link,setLink] = useState(null)
  const [busy,setBusy] = useState(false)
  const [copied,setCopied] = useState(false)
  const load = () => api('/admin/users').then(setPeople).catch(e=>setError(e.message))
  useEffect(()=>{load()},[])
  async function generate(person,kind) {
    setError('')
    setBusy(true)
    try {
      const res = await api('/admin/' + person.id + (kind === 'dismiss' ? '/dismiss' : '/link/' + kind),'POST')
      if (res.url) {setLink({...res,email:person.email,kind}); setCopied(false)}
      await load()
    } catch(e) {setError(e.message)}
    finally {setBusy(false)}
  }
  return <>
    <h2>Пользователи</h2>
    {error && <p className="error">{error}</p>}
    {link ? <>
      <h3>{link.kind==='reset'?'Сброс пароля':'Вход по ссылке'} · {link.email}</h3>
      <p>Ссылка действует 15 минут и только один раз. Убедитесь, что общаетесь с владельцем аккаунта, и передайте ссылку лично.</p>
      <input readOnly value={link.url} onFocus={e=>e.target.select()}/>
      <div className="foot">
        <button className="btn" onClick={()=>setLink(null)}>Готово</button>
        <button className="btn primary" onClick={async()=>{
          try {await navigator.clipboard.writeText(link.url); setCopied(true)}
          catch {setError('Выделите ссылку и скопируйте вручную')}
        }}>{copied?<Check/>:<Copy/>}{copied?'Скопировано':'Скопировать'}</button>
      </div>
    </> : <>
      <p>Запросы на сброс показаны первыми. Новая ссылка отменит предыдущую. Пароль меняет сам пользователь.</p>
      <div className="find"><Search/><input placeholder="Найти по имени или почте" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      {people.filter(p=>(p.name+' '+p.email).toLowerCase().includes(search.toLowerCase())).map(p=>
        <div className="person" key={p.id}>
          <strong>{p.name}</strong> · {p.email}
          {p.requested_at && <p className="request">Сброс пароля запрошен {new Date(p.requested_at).toLocaleString('ru')}</p>}
          <div className="buttons">
            {(!p.admin || p.id === user.id) && <>
              <button className="btn" disabled={busy} onClick={()=>generate(p,'reset')}><KeyRound/>Сбросить пароль</button>
              <button className="btn" disabled={busy} onClick={()=>generate(p,'login')}><WandSparkles/>Ссылка для входа</button>
            </>}
            {p.requested_at && <button className="btn" disabled={busy} onClick={()=>generate(p,'dismiss')}>Отклонить</button>}
          </div>
        </div>
      )}
    </>}
  </>
}
