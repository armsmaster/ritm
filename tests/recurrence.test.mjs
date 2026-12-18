import test from 'node:test'
import assert from 'node:assert/strict'
import {agenda,dates,mark,monthTasks,newRule} from '../web/src/recurrence.js'

const upcoming=(start,kind,days,limit=3)=>dates(start,{kind,days},{limit})

test('daily, custom step, workdays, inclusive end and a weekly subset',()=>{
  assert.deepEqual(upcoming('2028-02-28','daily'),['2028-02-28','2028-02-29','2028-03-01'])
  const rule={kind:'interval',interval:3,until:'2026-03-11'}
  assert.deepEqual(dates('2026-03-05',rule,{from:'2026-03-07'}),['2026-03-08','2026-03-11'])
  assert.deepEqual(dates('2026-03-05',rule,{reverse:true,limit:2}),['2026-03-11','2026-03-08'])
  assert.deepEqual(upcoming('2026-12-19','workdays'),['2026-12-21','2026-12-22','2026-12-23'])
  assert.deepEqual(upcoming('2026-12-18','weekly',[7,2]),['2026-12-20','2026-12-22','2026-12-27'])
  assert.deepEqual(newRule('weekly','2026-12-20').days,[7])
  assert.deepEqual(upcoming('2026-12-18','weekly',[]),[])
})

test('short months skip missing dates, last day is unique even when explicitly selected',()=>{
  assert.deepEqual(upcoming('2027-01-24','monthly',[15,31]),['2027-01-31','2027-02-15','2027-03-15'])
  assert.deepEqual(upcoming('2028-01-31','monthly',[-1,31]),['2028-01-31','2028-02-29','2028-03-31'])
})

test('workday count always starts at the calendar period boundary',()=>{
  assert.deepEqual(upcoming('2026-08-02','month_workday',[1,2,3]),['2026-08-03','2026-08-04','2026-08-05'])
  assert.deepEqual(upcoming('2026-12-18','quarter_workday',[1,2,3]),['2027-01-01','2027-01-04','2027-01-05'])
  assert.deepEqual(upcoming('2027-01-02','quarter_workday',[1]),['2027-04-01','2027-07-01','2027-10-01'])
  assert.deepEqual(upcoming('2027-01-01','quarter_workday',[23]),['2027-02-02','2027-05-03','2027-08-02'])
  assert.deepEqual(upcoming('2026-01-01','month_workday',[-1]),['2026-01-30','2026-02-27','2026-03-31'])
  assert.deepEqual(upcoming('2023-07-01','quarter_workday',[-1]),['2023-09-29','2023-12-29','2024-03-29'])
})

test('all workday ordinals match an independent weekday count for every month and quarter across 8 years',()=>{
  for (const span of [1,3]) {
    const kind=span===1?'month_workday':'quarter_workday'
    for (let m=0;m<96;m+=span) {
      const start=new Date(Date.UTC(2024,m,1)), end=new Date(Date.UTC(2024,m+span,1))
      const days=[]
      for (let d=new Date(start);d<end;d.setUTCDate(d.getUTCDate()+1)) {
        if (d.getUTCDay()!==0 && d.getUTCDay()!==6) days.push(d.toISOString().slice(0,10))
      }
      for (const n of [1,2,3,11,20,23,days.length,-1]) {
        const until=new Date(end.getTime()-86400000).toISOString().slice(0,10)
        const expected=n===-1?days.at(-1):days[n-1]
        assert.deepEqual(dates(start.toISOString().slice(0,10),{kind,days:[n],until}),expected?[expected]:[])
      }
    }
  }
})

test('one series has independent statuses, shared files, bounded list and unlimited calendar',()=>{
  const original={id:'series',due:'2026-01-01',files:[{id:'f'}],recurrence:newRule('daily','2026-01-01')}
  const day='2026-05-01'
  const {items,more}=agenda([original],day)
  assert.ok(more)
  assert.equal(items.length,93)
  const first=items.find(t=>t.due===day)
  const tomorrow=items.find(t=>t.due==='2026-05-02')
  assert.equal(first.files,tomorrow.files)
  const checked=mark(first,'done')
  const projected=monthTasks([checked],day,'2026-05-03')
  assert.deepEqual(projected.map(t=>t.done),[true,false,false])
  assert.deepEqual(mark(projected[0],null),original)
  const skipped=mark(projected[1],'skip')
  assert.deepEqual(monthTasks([skipped],day,'2026-05-03').map(t=>t.due),[day,'2026-05-03'])
  const remote=monthTasks([skipped],'2030-01-01','2030-01-31')
  assert.equal(remote.length,31)
  assert.equal(agenda([mark(remote[0],'done')],day).items.filter(t=>t.done).length,2)
  assert.equal(agenda([skipped],'2026-05-03').items.filter(t=>t.due==='2026-05-03').length,1)
  assert.deepEqual(original.recurrence.states,{})
})
