import React, {useState,useEffect,useRef,useMemo} from 'react'
import {createRoot} from 'react-dom/client'
import {PanelLeftClose, PanelLeftOpen, Search, CalendarDays, CalendarRange, Star, CircleCheckBig,
        Plus, List, SlidersHorizontal, ArrowDownWideNarrow, Check, Download, ChevronsUpDown, Ellipsis, Menu,
        X, ShieldCheck, LogOut, ArrowRight, UserRound, Sun, Layers} from 'lucide-react'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/manrope'
import './style.css'
import './forms.css'
import './responsive.css'
import {guest, api, saveTask, change, format, dateKey, shift, blank, monthGrid} from './data'
import {agenda, dates, monthTasks} from './recurrence'
import {Auth, Admin, Logo} from './Account'
import {Editor, ListEditor, Quick, Modal} from './Editor'
import {TaskList, Month} from './Views'
import Landscape from './Landscape'

const root = document.getElementById('root')
const secret = location.hash.match(/^#(login|reset)=([\w-]+)$/)
const auth = root.dataset.action ? 'signin' : secret?.[1] || new URLSearchParams(location.search).get('auth')
if (secret) history.replaceState({},'', '/')
let promptInstall
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptInstall=e})
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})

const todayKey = () => dateKey(new Date())
const sortOptions = ['По дате и времени','Сначала важные','По названию','Сначала новые']
const filterOptions = ['Все задачи','Важные','С файлами','Без даты','Просроченные','Невыполненные','Повторяющиеся']
const isMac = /Mac/.test(navigator.platform)

function Sidebar({pages,win,go,lists,user,editList,show,install,installed,collapse}) {
  return <>
    <div className="brand"><Logo/><button className="icon collapse" onClick={collapse} title="Свернуть меню" aria-label="Свернуть меню"><PanelLeftClose/></button></div>
    <button className="searchbtn" onClick={()=>show('search')}><Search/>Поиск<kbd>{isMac?'⌘ K':'Ctrl K'}</kbd></button>
    <nav>
      {pages.map(({id,Icon,label,count})=>
        <button key={id} className={win===id?'current':''} onClick={()=>go(id)}>
          <Icon/>{label}<small>{count||''}</small>
        </button>)}
    </nav>
    <div className="listshead">Мои списки<button className="icon" aria-label="Создать список" title="Создать список" onClick={()=>editList()}><Plus/></button></div>
    <nav className="listnav">
      {lists.map(l=><div key={l.id} className={'listlink '+(win===l.id?'current ':'')+l.color}>
        <button onClick={()=>go(l.id)}><span className="dot"/><span>{l.name}</span></button>
        <button className="icon more" aria-label={'Изменить список '+l.name} onClick={()=>editList(l)}><Ellipsis/></button>
      </div>)}
    </nav>
    <div className="bottom">
      {user?.admin && <button onClick={()=>show('admin')}><ShieldCheck/>Администрирование</button>}
      {!installed && <button onClick={install}><Download/>Установить приложение</button>}
      <div className="profile">
        <button className="account" onClick={()=>show('account')}><span className="avatar">{user?user.name[0].toUpperCase():<UserRound/>}</span>
          <span><strong>{user?.name || 'Гость'}</strong><small>{user?.email || 'В браузере'}</small></span>
          {user && <ChevronsUpDown/>}
        </button>
        {!user && <a className="signin" href="/api/auth/start">Войти</a>}
      </div>
    </div>
  </>
}

function Picker({label,Icon,items,index,choose,opened,setOpen}) {
  return <div className="picker">
    <button aria-label={label} title={label} className={'tool'+(index?' applied':'')} onClick={()=>setOpen(opened?null:label)} aria-expanded={opened}><Icon/><span>{label}</span>{!!index && <i/>}</button>
    {opened && <div className="dropdown">
      {items.map((opt,i)=><button className={i===index?'chosen':''} key={opt} onClick={()=>{choose(i);setOpen(null)}}>{opt}{index===i && <Check/>}</button>)}
    </div>}
  </div>
}

function InstallGuide() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (isMac && navigator.maxTouchPoints>1)
  return <><h2>Установить Ритм</h2>
    {!isSecureContext && <p className="error">Для установки откройте сайт по защищённому адресу HTTPS.</p>}
    {apple ? <p>Откройте сайт в Safari. Нажмите «Поделиться», выберите «На экран Домой» и подтвердите кнопкой «Добавить».</p> :
      <p>Откройте меню браузера ⋮ и выберите «Установить приложение» или «Добавить на главный экран». Если такого пункта нет, попробуйте Chrome или Edge.</p>}
  </>
}

function SearchBox({state,edit,update,today}) {
  const [query,setQuery] = useState('')
  const found = state.tasks.filter(t=>(t.title+' '+t.notes+' '+t.files.map(f=>f.name).join(' ')).toLowerCase().includes(query.trim().toLowerCase()))
  return <><h2>Поиск</h2>
    <div className="find"><Search/><input data-focus type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Задачи, заметки и файлы"/></div>
    <TaskList items={found} lists={state.lists} showDate today={today} edit={edit} update={update} empty="Ничего не найдено"/>
  </>
}

function App() {
  const [state,setState] = useState(null)
  const [fatal,setFatal] = useState('')
  const [win,setWin] = useState('today')
  const [calendar,setCalendar] = useState(false)
  const [today,setToday] = useState(todayKey)
  const [day,setDay] = useState(today)
  const [mobile,setMobile] = useState(false)
  const [collapsed,setCollapsed] = useState(false)
  const [modal,setModal] = useState(null)
  const [message,setMessage] = useState('')
  const [busy,setBusy] = useState(false)
  const [picker,setPicker] = useState(null)
  const [filter,setFilter] = useState(0)
  const [sort,setSort] = useState(0)
  const [historySize,setHistorySize] = useState(90)
  const plan = useMemo(()=>agenda(state?.tasks||[],today,historySize),[state,today,historySize])
  const month = day.slice(0,7)
  const visibleMonth = useMemo(()=>{
    if (!calendar || !state) return []
    const {start,end} = monthGrid(month+'-01')
    return monthTasks(state.tasks,start,end)
  },[state,calendar,month])
  const [installed,setInstalled] = useState(()=>matchMedia('(display-mode: standalone)').matches || navigator.standalone)
  const timer = useRef()
  const notify = text => {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current=setTimeout(()=>setMessage(''),4800)
  }
  const close = () => {if (!busy) setModal(null)}
  const show = (kind,params={}) => {setMobile(false);setModal({kind,...params})}
  const edit = (initial,files=[],onSaved) => show('task',{initial,files,onSaved})
  const editList = initial => show('list',{initial})
  const go = id => {
    setWin(id);setDay(id==='future'?shift(today,1):today);setCalendar(false)
    setMobile(false);setFilter(0);setPicker(null)
  }
  useEffect(()=>{
    api('/state').then(data=>data || guest()).then(setState).catch(e=>setFatal(e.message))
    const installed = ()=>setInstalled(true)
    const tick=setInterval(()=>setToday(todayKey()),30000)
    window.addEventListener('appinstalled',installed)
    return ()=>{clearInterval(tick);window.removeEventListener('appinstalled',installed)}
  },[])
  useEffect(()=>{
    if (!state) return
    function keys(e) {
      if (modal) return
      if (e.key==='Escape') {setPicker(null);setMobile(false)}
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k') {e.preventDefault();show('search')}
      if (e.key==='/' && !e.target.matches('input,textarea,select')) {e.preventDefault();document.querySelector('#quick')?.focus()}
    }
    const outside=e=>{if(!e.target.closest('.picker'))setPicker(null)}
    let stale = false
    function refresh(){
      if (document.hidden || modal || busy) return
      setToday(todayKey())
      if (!state.user) return
      api('/state').then(data=>{
        if (!stale) {
          if (!data || data.user.id!==state.user.id) location.reload()
          else setState(old=>old===state?data:old)
        }
      }).catch(()=>{})
    }
    window.addEventListener('keydown',keys)
    document.addEventListener('pointerdown',outside)
    document.addEventListener('visibilitychange',refresh)
    const sync=setInterval(refresh,60000)
    return ()=>{
      stale = true
      clearInterval(sync)
      window.removeEventListener('keydown',keys)
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[state,modal,busy])
  if (fatal) return <main className="auth"><Logo/><p>{fatal}</p><button className="btn primary" onClick={()=>location.reload()}>Обновить</button></main>
  if (!state) return <div className="loading"><Logo/></div>

  const {lists,user} = state
  const {items:tasks,more} = plan
  const pages = [
    {id:'all',label:'Все задачи',Icon:Layers,match:()=>true},
    {id:'today',label:'Сегодня',Icon:Sun,match:t=>t.due===today},
    {id:'future',label:'Предстоящие',Icon:CalendarRange,match:t=>t.due>today},
    {id:'star',label:'Важные',Icon:Star,match:t=>t.starred},
    {id:'done',label:'Выполненные',Icon:CircleCheckBig,match:t=>t.done}
  ].map(p=>({...p,count:p.id==='done'?null:tasks.filter(t=>!t.done&&p.match(t)).length}))
  const list = lists.find(l=>l.id===win)
  const page = pages.find(p=>p.id===win)
  const dateScope = ['today','future'].includes(win)
  const label = calendar && dateScope ? 'Календарь' : list?.name || page?.label || 'Все задачи'
  const match = list ? t=>t.list_id===list.id : page?.match || (()=>true)
  const scoped = tasks.filter(match)
  const scope = calendar ? (dateScope ? visibleMonth : visibleMonth.filter(match)) : scoped
  const progressScope = calendar ? scope.filter(t=>t.due===day) : scoped
  const completed = progressScope.filter(t=>t.done).length
  const percent = progressScope.length ? completed/progressScope.length*100 : 0
  const timed = t=>(t.due||'9999')+(t.at_time||'24:00')
  const byDate = (a,b)=>timed(a).localeCompare(timed(b))
  const items = scope.filter(t=>[true,t.starred,t.files.length,!t.due,t.due&&t.due<today&&!t.done,!t.done,t.recurrence][filter])
  if (sort!==3) items.sort([byDate,(a,b)=>Number(b.starred)-Number(a.starred)||byDate(a,b),(a,b)=>a.title.localeCompare(b.title,'ru')][sort])
  const defaults = {...blank(calendar?day:win==='future'?shift(today,1):today, list?.id),starred:win==='star'}

  async function save(task,uploads=[],onError=notify) {
    if (busy) return false
    setBusy(true)
    try {
      const next = await saveTask(state,{...task,title:task.title.trim()},uploads)
      setState(next)
      if (modal?.kind!=='search') setModal(null)
      if (!task.id) {
        modal?.onSaved?.()
        const first = task.recurrence ? (dates(task.due,task.recurrence,{from:today,limit:1})[0]
          || dates(task.due,task.recurrence,{limit:1})[0]) : task.due
        if (win==='done' || (!calendar&&!match({...task,due:first}))) go(first===today?'today':'all')
        if (calendar && first) setDay(first)
        setFilter(0)
        notify(task.recurrence?'Серия добавлена':'Задача добавлена')
      }
      return true
    } catch(e) {onError(e.message);return false}
    finally {setBusy(false)}
  }
  async function manage(type,item,remove,onError=notify) {
    if (busy) return
    setBusy(true)
    try {
      const {next,id} = await change(state,type,item,remove)
      if (!next) return location.reload()
      setState(next);setModal(null)
      if (type==='lists') {
        if (!item.id) go(id)
        if (remove && item.id===win) go('all')
      }
      if (remove) notify(type==='lists'?'Список удалён':'Задача удалена')
    } catch(e) {onError(e.message)}
    finally {setBusy(false)}
  }
  async function install(){
    if (!promptInstall) return show('install')
    const event=promptInstall
    promptInstall=null
    try {await event.prompt(); if ((await event.userChoice).outcome==='accepted') setInstalled(true)}
    catch {show('install')}
  }
  const props = {today,lists,items,edit,update:t=>save(t)}
  const toast = message && <div className="toast" role="status" onClick={()=>setMessage('')}>{message}</div>
  return <div className={'layout'+(mobile?' mobile-open':'')+(collapsed?' collapsed':'')}>
    {mobile && <div className="scrim" onClick={()=>setMobile(false)}/>}
    <aside>
      <Sidebar {...{pages,win,go,lists,user,editList,show,install,installed}}
        collapse={()=>{if(innerWidth<=800)setMobile(false);else setCollapsed(true)}}/>
    </aside>
    <main className="workspace">
      <div className="mobilebar">
        <button className="icon" onClick={()=>setMobile(true)} aria-label="Открыть меню"><Menu/></button><Logo/>
        {!installed && <button className="icon" onClick={install} aria-label="Установить приложение"><Download/></button>}
        {!user ? <a className="signin" href="/api/auth/start">Войти</a> : <button className="avatar" onClick={()=>show('account')}>{user.name[0]}</button>}
      </div>
      {collapsed && <button className="icon expand" onClick={()=>setCollapsed(false)} title="Развернуть меню"><PanelLeftOpen/></button>}
      <div className="inner">
        <header className="hero">
          <Landscape/>
          <div className="intro">
            <h1 title={label}>{label}</h1>
            <div className="date">{format(calendar?day:today,{weekday:'long',day:'numeric',month:'long'})}</div>
            <div className="progressline">
              <div className="progress"><div style={{width:percent+'%'}}/></div>
              <span>Выполнено <b>{completed} из {progressScope.length}</b></span>
            </div>
          </div>
        </header>
        <div className="toolbar">
          <div className="toggle">
            <button className={!calendar?'active':''} aria-pressed={!calendar} onClick={()=>setCalendar(false)}><List/>Список</button>
            <button className={calendar?'active':''} aria-pressed={calendar} onClick={()=>setCalendar(true)}><CalendarDays/>Календарь</button>
          </div>
          <div className="options">
            <Picker label="Фильтр" Icon={SlidersHorizontal} items={filterOptions} index={filter} choose={setFilter} opened={picker==='Фильтр'} setOpen={setPicker}/>
            <Picker label="Сортировка" Icon={ArrowDownWideNarrow} items={sortOptions} index={sort} choose={setSort} opened={picker==='Сортировка'} setOpen={setPicker}/>
          </div>
        </div>
        {win!=='done' && <Quick {...{defaults,today,edit,save,notify,busy}}/>}
        {(!!filter || !!sort) && <div className="chips">
          {!!filter && <button onClick={()=>setFilter(0)}>{filterOptions[filter]}<X/></button>}
          {!!sort && <button onClick={()=>setSort(0)}>{sortOptions[sort]}<X/></button>}
        </div>}
        {calendar ? <Month {...props} day={day} select={setDay} add={win==='done'?null:d=>edit({...defaults,due:d})}/> :
          <TaskList key={win} {...props} showDate={win!=='today'} empty={filter?'Нет задач по этому фильтру':win==='done'?'Пока нет выполненных задач':win==='star'?'Отметьте задачу звёздочкой, чтобы добавить сюда':null}/>}
        {!calendar && !dateScope && more && <button className="clear-samples" onClick={()=>setHistorySize(n=>n+90)}>Показать более ранние повторы</button>}
      </div>
    </main>
    {modal ? <Modal key={modal.kind} close={close} wide={['admin','search'].includes(modal.kind)}>
      {modal.kind==='task' && <Editor {...modal} {...{lists,today,close,save,busy}} remove={manage}/>}
      {modal.kind==='list' && <ListEditor {...modal} close={close} submit={manage} busy={busy}/>}
      {modal.kind==='admin' && <Admin user={user}/>}
      {modal.kind==='search' && <SearchBox state={{...state,tasks}} {...{edit,today}} update={props.update}/>}
      {modal.kind==='install' && <InstallGuide/>}
      {modal.kind==='account' && (user ? <>
        <h2>{user.name}</h2><p>{user.email}</p>
        {user.admin && <button className="btn wide" onClick={()=>show('admin')}><ShieldCheck/>Администрирование</button>}
        <button className="btn wide" onClick={()=>api('/auth/logout','POST').then(()=>location.replace('/')).catch(e=>notify(e.message))}><LogOut/>Выйти</button>
      </> : <>
        <h2>Гостевой режим</h2>
        <p>Задачи и файлы хранятся только в этом браузере. Войдите или зарегистрируйтесь, чтобы работать с отдельным личным списком на всех устройствах.</p>
        <a className="btn primary wide" href="/?auth=register">Зарегистрироваться<ArrowRight/></a>
        <a className="btn wide" href="/api/auth/start">Войти в аккаунт</a>
        {state.tasks.some(t=>t.sample) && <button className="clear-samples" onClick={()=>show('clear')}>Убрать примеры задач</button>}
      </>)}
      {modal.kind==='clear' && <>
        <h2>Убрать примеры?</h2><p>Изменённые примеры тоже будут удалены. Добавленные вами задачи останутся.</p>
        <div className="foot"><button className="btn" onClick={close}>Отмена</button>
          <button className="btn primary" onClick={async()=>{setState(await guest({...state,tasks:state.tasks.filter(t=>!t.sample)}));close()}}>Убрать</button></div>
      </>}
      {toast}
    </Modal> : toast}
  </div>
}

createRoot(root).render(['signin','register','forgot','expired','reset','login'].includes(auth)
  ? <Auth {...{root,mode:auth,token:secret?.[2]}}/> : <App/>)
