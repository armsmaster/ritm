export const dateKey = d => [String(d.getFullYear()).padStart(4,'0'), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
const pad = n => String(n).padStart(2, '0')
export const asDate = day => new Date(day + 'T12:00:00')
export function shift(day, n) {
  const d = asDate(day)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}
export function monthGrid(day) {
  const first = day.slice(0,8)+'01'
  const start = shift(first,-((asDate(first).getDay()+6)%7))
  const length = shift(start,35).startsWith(day.slice(0,7)) ? 42 : 35
  return {start,length,end:shift(start,length-1)}
}
export function format(day, opts = { day:'numeric', month:'long' }) {
  if (!day) return 'Без даты'
  const s = asDate(day).toLocaleDateString('ru-RU', opts)
  return s[0].toUpperCase() + s.slice(1)
}
export const uid = () => crypto.getRandomValues(new Uint32Array(4)).join('-')
export const blank = (day, list) => ({
  title:'', notes:'', list_id:list || null, due:day, at_time:null, starred:false, done:false, files:[], recurrence:null
})

function example() {
  const day = dateKey(new Date())
  const lists = [
    ['Работа','blue'], ['Личное','purple'], ['Покупки','orange'], ['Здоровье','green']
  ].map(([name,color]) => ({ name,color,id:uid() }))
  const plan = (title, li, at_time, starred=false, done=false, delta=0) => ({
    ...blank(shift(day, delta), lists[li].id), id:uid(), title, at_time, starred, done, sample:true
  })
  const tasks = [
    plan('Обсудить макеты с командой', 0, '10:00', true),
    plan('Отправить презентацию клиенту', 0, '12:30'),
    plan('Записаться к стоматологу', 3, '14:00'),
    plan('Купить подарок для Ани', 2, '17:00', true),
    plan('Почитать перед сном', 1, '21:00'),
    plan('Утренняя зарядка', 3, '07:30', false, true),
    plan('Составить план на день', 0, '09:00', false, true),
    plan('Забрать заказ', 2, '12:00', false, false, 1),
    plan('Прогулка в парке', 1, '15:00', false, false, 1),
    plan('Оплатить интернет', 1, null, true, false, 3),
    plan('Подготовить отчёт', 0, '16:00', false, false, 4)
  ]
  const file = new File(['Основные экраны\nОбсудить навигацию, шрифты и цвета.'], 'Повестка.txt', {type:'text/plain'})
  tasks[0].files = [{id:uid(), name:file.name, size:file.size, file}]
  return {user:null,lists,tasks}
}

export async function api(path, method='GET', data) {
  const headers = {'X-Ritm':'1'}
  let body = data
  if (data instanceof ArrayBuffer) {
    headers['Content-Type']='application/octet-stream'
  } else if (data && !(data instanceof FormData)) {
    body = JSON.stringify(data)
    headers['Content-Type'] = 'application/json'
  }
  let response
  try {
    response = await fetch('/api' + path, {method,headers,body,cache:'no-store'})
  } catch {
    throw Error('Нет соединения с сервером. Проверьте подключение.')
  }
  if (response.status === 429) throw Error('Слишком много запросов. Подождите минуту.')
  if (response.status === 413) throw Error(path==='/voice'?'Запись слишком длинная':'Максимум 10 файлов и 25 МБ на задачу')
  const json = await response.json().catch(() => null)
  if (response.status === 401 && path === '/state') return null
  if (!response.ok || json === null) throw Error(json?.detail || 'Сервис временно недоступен')
  return json
}

// Guest tasks (including binary attachments) stay in the current browser only.
let db
function storage() {
  return db ||= new Promise((resolve,reject) => {
    const req = indexedDB.open('ritm', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('local')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function guest(value) {
  const conn = await storage()
  const result = await new Promise((resolve,reject) => {
    const tx = conn.transaction('local', value ? 'readwrite' : 'readonly')
    const store = tx.objectStore('local')
    const req = value ? store.put(value, 'guest') : store.get('guest')
    tx.oncomplete = () => resolve(value || req.result)
    tx.onabort = () => reject(Error('Не удалось сохранить изменения в браузере'))
  })
  return result || guest(example())
}

export async function saveTask(state, task, uploads=[]) {
  let saved
  if (state.user) {
    const form = new FormData()
    const {files,...fields} = task
    form.set('data', JSON.stringify({...fields, keep:files.map(f => f.id)}))
    uploads.forEach(f => form.append('uploads',f))
    saved = await api(task.id ? '/tasks/' + task.id : '/tasks', task.id ? 'PUT':'POST', form)
  } else {
    saved = { ...task, id:task.id || uid(), files:[...task.files,...uploads.map(file => (
      { id:uid(), file, name:file.name, size:file.size }
    ))] }
  }
  const tasks = task.id ? state.tasks.map(t => t.id === task.id ? saved : t) : [saved,...state.tasks]
  const next = {...state,tasks}
  return state.user ? next : guest(next)
}

export async function change(state, type, item, remove=false) {
  if (state.user) {
    const path = '/' + type + (item.id ? '/' + item.id : '')
    const result = await api(path, remove ? 'DELETE' : item.id ? 'PUT' : 'POST', remove ? undefined : item)
    return {next:await api('/state'), id:result.id}
  }
  const id = item.id || uid()
  const records = state[type]
  const result = remove ? records.filter(x => x.id !== id)
    : item.id ? records.map(x => x.id === id ? item : x) : [...records,{...item,id}]
  const next = {...state,[type]:result}
  if (type === 'lists' && remove) {
    next.tasks = state.tasks.map(t => t.list_id === id ? {...t,list_id:null} : t)
  }
  return {next:await guest(next), id}
}
