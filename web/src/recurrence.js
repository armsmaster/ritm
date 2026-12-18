// Recurrence is expressed in calendar dates. UTC day numbers keep the same
// spacing across daylight saving changes, independently of browser timezone.
const DAY = 86400000
const number = day => Date.parse(day + 'T00:00:00Z') / DAY
const iso = n => new Date(n * DAY).toISOString().slice(0,10)
const weekday = n => ((n + 3) % 7 + 7) % 7 + 1

export const patterns = {
  daily:'Каждый день',
  workdays:'Каждый рабочий день',
  weekly:'По дням недели',
  monthly:'По числам месяца',
  month_workday:'Рабочие дни месяца',
  quarter_workday:'Рабочие дни квартала',
  interval:'Каждые N дней'
}
export const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']

export function newRule(kind, start, previous) {
  const days = kind==='weekly' ? [weekday(number(start))]
    : kind==='monthly' ? [Number(start.slice(-2))]
    : kind.endsWith('_workday') ? [1] : []
  return {kind, days, interval:kind==='interval'?2:1, until:previous?.until || null, states:previous?.states || {}}
}

function workdayIndex(date, n, quarterly) {
  const first = new Date(date)
  first.setUTCDate(1)
  if (quarterly) first.setUTCMonth(first.getUTCMonth() - first.getUTCMonth()%3)
  const length = n - first.getTime()/DAY + 1
  let count = Math.floor(length/7)*5
  for (let i=0; i<length%7; i++) if (weekday(n-i)<=5) count++
  return count
}

function matches(rule, n) {
  const day = weekday(n)
  if (rule.kind==='daily' || rule.kind==='interval') return true
  if (rule.kind==='workdays') return day<=5
  if (rule.kind==='weekly') return rule.days.includes(day)
  const date = new Date(n*DAY)
  if (rule.kind==='monthly') {
    return rule.days.includes(date.getUTCDate()) ||
      (rule.days.includes(-1) && new Date((n+1)*DAY).getUTCDate()===1)
  }
  if (day>5) return false
  const quarterly = rule.kind==='quarter_workday'
  if (rule.days.includes(workdayIndex(date,n,quarterly))) return true
  if (!rule.days.includes(-1)) return false
  const next = new Date((n+(day===5?3:1))*DAY)
  const span = quarterly?3:1
  return Math.floor(date.getUTCMonth()/span)!==Math.floor(next.getUTCMonth()/span)
}

// Use the same projection for the editor preview, guest data and synced tasks.
// The start is a lower bound, never a forced occurrence outside the rule.
export function dates(start, rule, {from=start, to='9999-12-31', limit=Infinity, reverse=false, includeDone=true}={}) {
  if (!start || !rule || !Object.hasOwn(patterns,rule.kind)) return []
  if (!['daily','workdays','interval'].includes(rule.kind) && !rule.days.length) return []
  const step = rule.kind==='interval' ? rule.interval : 1
  if (!Number.isInteger(step) || step<1 || step>365) return []
  const anchor = number(start)
  const low = Math.max(number(from), anchor)
  const high = number(rule.until && rule.until<to ? rule.until : to)
  const result = []
  const first = reverse ? high-(high-anchor)%step : anchor+Math.ceil((low-anchor)/step)*step
  for (let n=first; n>=low && n<=high && result.length<limit; n+=reverse?-step:step) {
    if (!matches(rule,n)) continue
    const day = iso(n)
    const state = rule.states?.[day]
    if (state!=='skip' && (includeDone || state!=='done')) result.push(day)
  }
  return result
}

function instance(series, due) {
  return {...series, series, due, done:series.recurrence.states?.[due]==='done'}
}

export function mark(task, status) {
  const {series,due} = task
  const states = {...series.recurrence.states}
  if (status) states[due] = status
  else delete states[due]
  return {...series,recurrence:{...series.recurrence,states}}
}

export function monthTasks(tasks, from, to) {
  return tasks.flatMap(t=>t.recurrence ? dates(t.due,t.recurrence,{from,to}).map(day=>instance(t,day)) : [t])
}

export function agenda(tasks, today, history=90) {
  let more = false
  const tomorrow = iso(number(today)+1)
  const items = tasks.flatMap(t=>{
    if (!t.recurrence) return [t]
    const past = dates(t.due,t.recurrence,{to:today,reverse:true,limit:history+1})
    if (past.length>history) {past.pop(); more=true}
    const future = dates(t.due,t.recurrence,{from:tomorrow,limit:3,includeDone:false})
    // Completing a future task in a distant calendar month must not hide it.
    for (const [day,status] of Object.entries(t.recurrence.states||{})) {
      if (status==='done' && day>today && dates(t.due,t.recurrence,{from:day,to:day}).length) future.push(day)
    }
    return [...past.reverse(),...future].map(day=>instance(t,day))
  })
  return {items,more}
}
