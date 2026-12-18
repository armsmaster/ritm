import React, {useEffect,useRef,useState} from 'react'
import {X, Star, Trash2, Paperclip, FileText, Download, Check, CalendarDays, Calendar1, CalendarOff, Clock3, Sunrise, Sun, Sunset, Plus, ArrowUp, Repeat2} from 'lucide-react'
import { format, shift } from './data'
import { Voice } from './Voice'
import { Repeat } from './Repeat'
import { dates, mark, newRule } from './recurrence'

export function Modal({children, close, wide=false, label='Диалог'}) {
  const ref = useRef()
  useEffect(()=>{
    const node = ref.current
    node.showModal()
    node.querySelector('[data-focus]')?.focus()
    return () => node.close()
  },[])
  return <dialog ref={ref} aria-label={label} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current) close()}}>
    <div className={'sheet' + (wide?' big':'')}>
      <button className="icon close" onClick={close} aria-label="Закрыть"><X/></button>
      {children}
    </div>
  </dialog>
}

const timeChoices = [
  ['Утром', '09:00', Sunrise],
  ['Днём', '14:00', Sun],
  ['Вечером', '19:00', Sunset],
  ['Любое время', null, Clock3]
]

function Schedule({task,today,baseDay,update,disabled}) {
  const tomorrow = shift(today,1)
  const dates = [['Сегодня',today,CalendarDays],['Завтра',tomorrow,Calendar1]]
  if (!baseDay && !task.recurrence) dates.push(['Без даты',null,CalendarOff])
  else if (baseDay && baseDay!==today && baseDay!==tomorrow) {
    dates.push([format(baseDay,{day:'numeric',month:'short'}),baseDay,CalendarDays])
  }
  return <div className="shortcuts">
    <div role="group" aria-label="Быстрый выбор даты" className="date-choices">
      {dates.map(([label,day,Icon])=>
        <button key={label} type="button" disabled={disabled} aria-pressed={task.due===day}
          onClick={()=>update(day ? {due:day} : {due:null,at_time:null})}>
          <Icon/>{label}
        </button>)}
    </div>
    <div role="group" aria-label="Быстрый выбор времени" className="time-choices">
      {timeChoices.map(([label,time,Icon])=>
        <button key={label} type="button" disabled={disabled} aria-pressed={task.at_time===time}
          title={time ? label + ' · ' + time : 'Убрать время'}
          onClick={()=>update({at_time:time,...(time && !task.due && {due:today})})}>
          <Icon/><span>{label}</span>{time && <small>{time}</small>}
        </button>)}
    </div>
  </div>
}

export function Quick({defaults,today,edit,save,notify,busy}) {
  const [title,setTitle] = useState('')
  const [schedule,setSchedule] = useState({})
  const [speaking,setSpeaking] = useState(false)
  const [hover,setHover] = useState(false)
  const node = useRef()
  const task = {...defaults,...schedule,title}
  useEffect(()=>{setSchedule(prev=>({at_time:prev.at_time ?? null}))},[defaults.due])
  function reset() {setTitle('');setSchedule({})}
  function setChoice(fields) {
    setSchedule(prev=>({...prev,...fields}))
    node.current?.focus({preventScroll:true})
  }
  const open = (files=[]) => {if (!speaking) edit(task,files,reset)}
  async function send(e) {
    e.preventDefault()
    if (speaking) return
    if (!title.trim()) return open()
    if (await save(task)) {reset();node.current?.focus()}
  }
  return <form className={'quick'+(hover?' drop':'')} onSubmit={send}
      onDragOver={e=>{e.preventDefault();setHover(true)}} onDragLeave={()=>setHover(false)}
      onDrop={e=>{e.preventDefault();setHover(false);open([...e.dataTransfer.files])}}>
    <button className="icon add" type="button" title="Новая задача с деталями" aria-label="Новая задача" onClick={()=>open()}><Plus/></button>
    <input id="quick" ref={node} maxLength={300} autoComplete="off" placeholder={speaking?'Слушаю…':'Добавить задачу…'} readOnly={speaking||busy} value={title}
      onChange={e=>setTitle(e.target.value)} onKeyDown={e=>{if (e.key==='Escape') {reset();node.current.blur()}}}/>
    <button type="button" className="icon" onClick={()=>open()} aria-label="Выбрать дату и время" title="Дата и время"><CalendarDays/></button>
    <button type="button" className="icon" disabled={busy||speaking} aria-label="Настроить повтор" title="Настроить повтор"
      onClick={()=>edit({...task,recurrence:newRule('daily',task.due)},[],reset)}><Repeat2/></button>
    <label className="icon attach" title="Прикрепить файлы"><Paperclip/>
      <input type="file" multiple aria-label="Прикрепить файлы" onChange={e=>{if(e.target.files.length) open([...e.target.files]);e.target.value=''}}/>
    </label>
    <span className="divider"/>
    <Voice title={title} change={text=>{setTitle(text);node.current?.focus()}} notify={notify} pending={setSpeaking}/>
    {!speaking && title.trim() && <button className="send" disabled={busy} aria-label="Добавить" title="Добавить (Enter)"><ArrowUp/></button>}
    <Schedule task={task} today={today} baseDay={defaults.due} update={setChoice} disabled={busy}/>
  </form>
}

function Attachment({info,remove}) {
  const [url,setUrl]=useState(null)
  useEffect(()=>{
    if (!info.file) return
    const src = URL.createObjectURL(info.file)
    setUrl(src)
    return ()=>URL.revokeObjectURL(src)
  },[info.file])
  const src = info.file ? url : '/api/files/' + info.id
  return <div className="attachment">
    {/\.(png|jpe?g|gif)$/i.test(info.name) ? <img src={info.file ? url : src+'?preview=true'} alt=""/> : <FileText/>}
    <a href={src} download={info.name}><span>{info.name}</span><small>{Math.max(1,Math.round(info.size/1024))} КБ</small></a>
    <a className="icon" href={src} download={info.name} aria-label="Скачать"><Download/></a>
    <button className="icon" type="button" onClick={remove} aria-label="Убрать файл"><X/></button>
  </div>
}

const exceeds = files => files.length>10 || files.reduce((s,f)=>s+f.size,0)>25*1024*1024
export function Editor({initial,files,lists,today,close,save,remove,busy}) {
  const [task,setTask] = useState(initial.series || initial)
  const [speaking,setSpeaking] = useState(false)
  const [uploads,setUploads] = useState(files)
  const [error,setError] = useState('')
  const [confirm,setConfirm] = useState(false)
  const update = fields => {setError('');setTask(prev=>({...prev,...fields}))}
  function append(files) {setUploads(prev=>[...prev,...files])}
  const invalid = exceeds([...task.files,...uploads])
  async function submit(e) {
    e.preventDefault()
    if (!task.title.trim()) return setError('Введите название задачи')
    if (task.recurrence && !dates(task.due,task.recurrence,{limit:1}).length)
      return setError('Проверьте дату начала, окончание и выбранные дни повтора')
    if (!busy && !invalid && !speaking) await save(task,uploads,setError)
  }
  if (confirm==='choose') {
    const skipped = mark(initial,'skip')
    const remaining = dates(skipped.due,skipped.recurrence,{limit:1}).length>0
    return <>
      <h2>Удалить повтор?</h2>
      <p>{remaining ? 'Можно пропустить только '+format(initial.due,{day:'numeric',month:'long',year:'numeric'})+' или удалить всю серию «'+initial.title+'».'
        : 'Это единственная дата в серии «'+initial.title+'». При удалении серии будут удалены и её файлы.'}</p>
      {error && <p className="error">{error}</p>}
      <div className="repeat-actions">
        {remaining && <button className="btn primary" disabled={busy} onClick={()=>save(skipped,[],setError)}>Только этот повтор</button>}
        <button className="btn" disabled={busy} onClick={()=>setConfirm('all')}>Удалить всю серию</button>
        <button className="btn" disabled={busy} onClick={()=>setConfirm(false)}>Отмена</button>
      </div>
    </>
  }
  if (confirm) return <>
    <h2>{initial.series?'Удалить всю серию?':'Удалить задачу?'}</h2>
    <p>{initial.series?'Все повторы, отметки о выполнении и файлы серии «'+initial.title+'» будут удалены.':'Задача «'+task.title+'» и все её файлы будут удалены.'}</p>
    {error && <p className="error">{error}</p>}
    <div className="foot"><button className="btn" onClick={()=>setConfirm(false)}>Отмена</button>
    <button className="btn danger" disabled={busy} onClick={()=>remove('tasks',task,true,setError)}>Удалить</button></div>
  </>
  return <form className="editor" onSubmit={submit} onDragOver={e=>e.preventDefault()}
    onDrop={e=>{e.preventDefault();append([...e.dataTransfer.files])}}>
    <h2>{initial.series?'Повторяющаяся задача':task.id?'Задача':'Новая задача'}</h2>
    {initial.series && <p className="series-info">Изменения применятся ко всей серии. Выполнение отмечается отдельно для каждой даты.</p>}
    <div className="titleinput">
      <input data-focus required maxLength={300} value={task.title} onChange={e=>update({title:e.target.value})} readOnly={speaking} placeholder={speaking?'Слушаю…':'Название задачи'}/>
      <Voice title={task.title} change={title=>{update({title});setError('')}} notify={setError} pending={setSpeaking}/>
    </div>
    <textarea placeholder="Заметки" maxLength={10000} rows={3} value={task.notes} onChange={e=>update({notes:e.target.value})}/>
    <div className="fields">
      <label><span><CalendarDays/>{task.recurrence?'Начало серии':'Дата'}</span><input aria-label={task.recurrence?'Начало серии':'Дата'} type="date" required={!!task.recurrence} max="9999-12-31" value={task.due||''} onChange={e=>update({due:e.target.value||null,...(!e.target.value && {at_time:null})})}/></label>
      <label><span><Clock3/>Время</span><input aria-label="Время" type="time" value={task.at_time||''} onChange={e=>update({due:task.due||today,at_time:e.target.value||null})}/></label>
    </div>
    <Schedule task={task} today={today} update={update} disabled={busy}/>
    <Repeat {...{task,initial,today,update}}/>
    <div className="inline">
      <select aria-label="Список задач" value={task.list_id||''} onChange={e=>update({list_id:e.target.value||null})}>
        <option value="">Без списка</option>
        {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <button className={'btn'+(task.starred?' starred':'')} type="button" aria-pressed={task.starred} onClick={()=>update({starred:!task.starred})}><Star/>Важно</button>
    </div>
    {task.files.map(f=><Attachment key={f.id} info={f} remove={()=>update({files:task.files.filter(x=>x.id!==f.id)})}/>)}
    {uploads.map((file,i)=><Attachment key={i} info={fileInfo(file)} remove={()=>setUploads(uploads.filter((_,n)=>n!==i))}/>)}
    <label className="dropzone attach"><Paperclip/>Прикрепить файлы<small>до 25 МБ</small>
      <input type="file" multiple onChange={e=>{append([...e.target.files]);e.target.value=''}}/>
    </label>
    {(error || invalid) && <p className="error" role="alert">{invalid?'Максимум 10 файлов общим размером до 25 МБ':error}</p>}
    <div className="foot">
      {task.id && <button className="icon trash" type="button" title="Удалить задачу" aria-label="Удалить задачу" onClick={()=>setConfirm(initial.series?'choose':'all')}><Trash2/></button>}
      <button className="btn" type="button" onClick={close}>Отмена</button>
      <button className="btn primary" type="submit" disabled={busy||invalid||speaking}>{task.id?'Сохранить':'Добавить'}</button>
    </div>
  </form>
}
function fileInfo(file) {return {file,name:file.name,size:file.size}}

export function ListEditor({initial={},submit,close,busy}) {
  const [name,setName]=useState(initial.name||'')
  const [color,setColor]=useState(initial.color||'blue')
  const [error,setError]=useState('')
  const [confirm,setConfirm]=useState(false)
  const colors = {blue:'Голубой',purple:'Фиолетовый',orange:'Оранжевый',green:'Зелёный',pink:'Розовый',teal:'Бирюзовый'}
  return <form onSubmit={e=>{e.preventDefault();submit('lists',{...initial,name:name.trim(),color},confirm,setError)}}>
    <h2>{confirm?'Удалить список?':initial.id?'Изменить список':'Новый список'}</h2>
    {confirm ? <p>Задачи из списка «{initial.name}» сохранятся без списка.</p> :
      <>
        <input data-focus required placeholder="Название списка" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
        <div className="colors">{Object.entries(colors).map(([id,label])=><button key={id} className={id} type="button" aria-label={label} onClick={()=>setColor(id)}>{id===color && <Check/>}</button>)}</div>
      </>}
    {error && <p className="error">{error}</p>}
    <div className="foot">
      {!confirm && initial.id && <button type="button" className="icon trash" aria-label="Удалить список" onClick={()=>setConfirm(true)}><Trash2/></button>}
      <button className="btn" type="button" onClick={confirm?()=>setConfirm(false):close}>Отмена</button>
      <button className={'btn '+(confirm?'danger':'primary')} disabled={busy || (!confirm && !name.trim())}>{confirm?'Удалить':initial.id?'Сохранить':'Создать'}</button>
    </div>
  </form>
}

