import React from 'react'
import {Repeat2} from 'lucide-react'
import {format} from './data'
import {dates, newRule, patterns, weekdays} from './recurrence'

const range = n => Array.from({length:n},(_,i)=>i+1)

function Selection({rule, change}) {
  const {kind,days} = rule
  const weekly = kind==='weekly'
  const monthly = kind==='monthly'
  const numbers = weekly ? range(7) : monthly ? range(31)
    : [...new Set([1,2,3,...days.filter(d=>d>0)])].sort((a,b)=>a-b)
  function toggle(n) {
    change({days:days.includes(n) ? days.filter(d=>d!==n) : [...days,n].sort((a,b)=>a-b)})
  }
  const choice = (n,label) => <button type="button" key={n} aria-pressed={days.includes(n)}
    className={n===-1?'last-day':''} onClick={()=>toggle(n)}>{label}</button>
  return <>
    <div className={'repeat-days'+(weekly||monthly?' grid-days':'')} role="group" aria-label={patterns[kind]}>
      {numbers.map(n=>choice(n, weekly?weekdays[n-1]:monthly?n:n+'-й'))}
      {!weekly && choice(-1,'Последний')}
      {!weekly && !monthly && <select aria-label="Другой рабочий день" value="" onChange={e=>toggle(Number(e.target.value))}>
        <option value="" disabled>Другой…</option>
        {range(kind==='month_workday'?23:66).filter(n=>!numbers.includes(n)).map(n=>
          <option key={n} value={n}>{n}-й</option>)}
      </select>}
    </div>
    {monthly && <small>Если выбранного числа в месяце нет, этот повтор пропускается.</small>}
  </>
}

export function Repeat({task,initial,today,update}) {
  const rule = task.recurrence
  const start = task.due || today
  const kind = rule?.kind
  function choose(kind) {
    if (!kind) {
      update({recurrence:null, due:initial.series?initial.due:start, done:initial.done})
      return
    }
    const recurrence = newRule(kind,start,rule || initial.recurrence)
    if (!initial.series && task.done) recurrence.states = {[start]:'done'}
    update({recurrence,due:start,done:false})
  }
  const change = fields => update({recurrence:{...rule,...fields}})
  const next = dates(task.due,rule,{from:today,limit:3})
  const preview = next.length?next:dates(task.due,rule,{limit:3})
  return <div className={'repeat'+(rule?' enabled':'')}>
    <label className="repeat-pick"><span><Repeat2/>Повтор</span>
      <select aria-label="Повтор" value={kind||''} onChange={e=>choose(e.target.value)}>
        <option value="">Не повторять</option>
        {Object.entries(patterns).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    {rule && <>
      {['weekly','monthly','month_workday','quarter_workday'].includes(kind) &&
        <Selection key={kind} rule={rule} change={change}/>}
      {kind==='interval' && <label className="repeat-interval">Интервал в днях
        <input type="number" min="1" max="365" required value={rule.interval || ''}
          onChange={e=>change({interval:Number(e.target.value)})}/></label>}
      {(kind==='workdays' || kind.endsWith('_workday')) && <small>
        Рабочие дни — с понедельника по пятницу.{kind==='quarter_workday' && ' Отсчёт с января, апреля, июля и октября.'}
      </small>}
      <label className="repeat-until">Повторять до
        <input type="date" aria-label="Повторять до" min={start} max="9999-12-31" value={rule.until||''}
          onChange={e=>change({until:e.target.value||null})}/>
      </label>
      <small>{rule.until?'Последняя дата включительно.':'Без даты окончания'}</small>
      <div className="repeat-preview" aria-live="polite">
        {preview.length ? <><span>{next.length?'Ближайшие даты':'Даты серии'}</span>
          <strong>{preview.map(day=>format(day,{day:'numeric',month:'short',...(day.slice(0,4)!==today.slice(0,4) && {year:'numeric'})})).join(' · ')}</strong>
        </> : 'Выберите дни и даты так, чтобы в серии был хотя бы один повтор.'}
      </div>
    </>}
    {initial.series && !rule && <small>Останется одна задача. Остальные повторы и их отметки будут удалены при сохранении.</small>}
  </div>
}
