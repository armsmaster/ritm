import React, {useState} from 'react'
import {CalendarDays, ChevronLeft, ChevronRight, ChevronDown, Clock3, Star, Paperclip, Check, Plus, NotebookText, Repeat2} from 'lucide-react'
import {asDate, dateKey, shift, format, monthGrid} from './data'
import {mark,patterns} from './recurrence'

export function StarButton({active, toggle}) {
  return <button type="button" className={'icon star'+(active?' starred':'')} onClick={toggle}
      title={active?'Убрать из важных':'Добавить в важные'} aria-label={active?'Убрать из важных':'Добавить в важные'} aria-pressed={active}><Star/></button>
}

function Row({task,lists,today,showDate,edit,update}) {
  const list = lists.find(l=>l.id===task.list_id)
  const dated = showDate && task.due
  return <div className={'row'+(task.done?' done':'')}>
    <button className="check" role="checkbox" aria-checked={task.done} aria-label={task.title}
      onClick={()=>update(task.series ? mark(task,task.done?null:'done') : {...task,done:!task.done})}><Check/></button>
    <button className="task" onClick={()=>edit(task)}>
      <span className="tasktext"><span>{task.title}</span>
        {task.series && <small className="recurring" title={patterns[task.recurrence.kind]}><Repeat2 aria-label="Повторяется"/></small>}
        {task.notes && <NotebookText size={15}/>}
        {!!task.files.length && <small><Paperclip/>{task.files.length}</small>}
      </span>
      <span className="meta">
        {(dated || task.at_time) && <span className={'when'+(task.due<today && task.due && !task.done?' overdue':'')}>
          {dated ? <CalendarDays/> : <Clock3/>}
          {dated && (task.due===today?'Сегодня':task.due===shift(today,1)?'Завтра':format(task.due,{
            day:'numeric',month:'short',year:task.due.slice(0,4)===today.slice(0,4)?undefined:'numeric'
          }))}
          {task.at_time && ' '+task.at_time}
        </span>}
        <span className="category">{list && <span className={'tag '+list.color}><i/>{list.name}</span>}</span>
      </span>
    </button>
    <StarButton active={task.starred} toggle={()=>update({...(task.series || task), starred:!task.starred})}/>
  </div>
}

export function TaskList({items,empty,...props}) {
  const [fold,setFold] = useState({})
  const open = items.filter(t=>!t.done)
  const done = items.filter(t=>t.done)
  if (!items.length) return <div className="empty"><span><Check/></span>{empty || 'Здесь пока нет задач'}</div>
  return <>
    {[['В планах',open],['Выполнено',done]].map(([name,tasks])=>tasks.length>0 &&
      <section className="group" key={name}>
        <button className="sectionheading" aria-expanded={!fold[name]} onClick={()=>setFold({...fold,[name]:!fold[name]})}>
          <ChevronDown className={fold[name]?'folded':''}/>{name}<small>{tasks.length}</small>
        </button>
        {!fold[name] && tasks.map(t=><Row key={t.id+':'+t.due} task={t} {...props}/>)}
      </section>
    )}
  </>
}

export function Month({day,select,items,lists,today,edit,add,update}) {
  const first = day.slice(0,8)+'01'
  const {start,length} = monthGrid(day)
  const month = day.slice(0,7)
  const byDate = {}
  for(const item of items) (byDate[item.due] ||= []).push(item)
  function move(amount) {
    const next=asDate(first)
    next.setMonth(next.getMonth()+amount)
    select(dateKey(next))
  }
  return <div className="month">
    <div className="monthnav">
      <h2>{format(day,{month:'long',year:'numeric'}).replace(' г.','')}</h2>
      <button className="btn" onClick={()=>select(today)}>Сегодня</button>
      <button className="icon" aria-label="Предыдущий месяц" onClick={()=>move(-1)}><ChevronLeft/></button>
      <button className="icon" aria-label="Следующий месяц" onClick={()=>move(1)}><ChevronRight/></button>
    </div>
    <div className="grid">
      {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(label=><div className="weekday" key={label}>{label}</div>)}
      {Array.from({length},(_,i)=>{
        const date = shift(start,i)
        const events = byDate[date]||[]
        return <button className={'cell'+(date===day?' selected':'')+(date===today?' today':'')+(!date.startsWith(month)?' outside':'')} key={date}
          aria-label={format(date)+', задач '+events.length} onClick={()=>select(date)} onDoubleClick={()=>add?.(date)}>
          <b>{Number(date.slice(-2))}</b>
          <div className="events">
            {events.slice(0,2).map(t=><span key={t.id} className={(lists.find(l=>l.id===t.list_id)?.color||'teal')+(t.done?' finished':'')}>{t.title}</span>)}
            {events.length>2 && <small>+{events.length-2}</small>}
          </div>
        </button>
      })}
    </div>
    <div className="monthnav daynav"><h2>{format(day)}</h2>{add && <button className="btn" onClick={()=>add(day)}><Plus/>Задача</button>}</div>
    <TaskList key={day} items={byDate[day]||[]} lists={lists} today={today} edit={edit} update={update} empty="На этот день ничего не запланировано"/>
    {byDate.null && <details><summary>Без даты · {byDate.null.length}</summary>
      <TaskList items={byDate.null} lists={lists} today={today} edit={edit} update={update}/>
    </details>}
  </div>
}
