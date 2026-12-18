import React, {useEffect,useRef,useState} from 'react'
import {Mic, Square, LoaderCircle} from 'lucide-react'
import {api} from './data'

// Decode in the browser so the server receives the same format on Safari and Chrome.
async function pcm(blob, context) {
  const source = await context.decodeAudioData(await blob.arrayBuffer())
  const offline = new OfflineAudioContext(1,Math.ceil(source.duration * 16000),16000)
  const buffer = offline.createBufferSource()
  buffer.buffer = source
  buffer.connect(offline.destination)
  buffer.start()
  const rendered = await offline.startRendering()
  const mono = rendered.getChannelData(0)
  return Int16Array.from(mono,value => Math.min(1,Math.max(-1,value))*32767).buffer
}

function release(session) {
  clearTimeout(session.limit)
  clearInterval(session.poll)
  session.stream?.getTracks().forEach(t=>t.stop())
  if (session.context?.state && session.context.state !== 'closed') session.context.close()
}

export function Voice({title,change,notify,pending}) {
  const mic = useRef()
  const [phase,setPhase] = useState('')
  const recording = phase==='recording'
  const processing = phase && !recording
  useEffect(()=>()=> {
    if (!mic.current) return
    const session = mic.current
    mic.current = null
    if (session.recorder) session.recorder.onstop = null
    release(session)
  },[])
  function finish(session) {
    release(session)
    if (mic.current===session) {
      mic.current=null
      pending(false)
      setPhase('')
    }
  }
  async function toggle() {
    if (recording) return mic.current?.recorder.stop()
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia || !isSecureContext) {
      return notify('Для диктовки откройте сайт по HTTPS или через localhost и разрешите доступ к микрофону.')
    }
    const session = mic.current = {}
    pending(true)
    setPhase('waiting')
    try {
      const context = session.context = new AudioContext()
      await context.resume()
      if (mic.current!==session) return
      const stream = session.stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}})
      if (mic.current!==session) return release(session)
      const rec = session.recorder = new MediaRecorder(stream)
      const parts=[]
      rec.ondataavailable = e=>{if(e.data.size)parts.push(e.data)}
      rec.onstop=async()=>{
        clearTimeout(session.limit)
        clearInterval(session.poll)
        stream.getTracks().forEach(t=>t.stop())
        if (mic.current!==session) return
        setPhase('reading')
        try {
          const raw = await pcm(new Blob(parts,{type:rec.mimeType}),context)
          if (mic.current!==session) return
          const result = await api('/voice','POST',raw)
          if (mic.current===session) change([title.trim(),result.text].filter(Boolean).join(' ').slice(0,300))
        } catch(e) {
          if(mic.current===session) notify(e.name==='EncodingError'?'Не удалось прочитать запись. Продиктуйте задачу ещё раз':e.message)
        } finally {finish(session)}
      }
      const analyser=context.createAnalyser()
      context.createMediaStreamSource(stream).connect(analyser)
      const samples=new Float32Array(analyser.fftSize)
      let lastVoice=0
      rec.start()
      setPhase('recording')
      session.poll=setInterval(()=>{
        analyser.getFloatTimeDomainData(samples)
        if (samples.some(v=>Math.abs(v)>.035)) lastVoice=Date.now()
        if (lastVoice && Date.now()-lastVoice>1600 && rec.state==='recording') rec.stop()
      },100)
      session.limit=setTimeout(()=>{if(rec.state==='recording')rec.stop()},20000)
    } catch(e) {
      if (mic.current===session) notify(e.name==='NotAllowedError'?'Разрешите доступ к микрофону в настройках сайта':'Микрофон недоступен')
      finish(session)
    }
  }
  const label=recording?'Остановить запись':processing?'Подождите…':'Голосовой ввод'
  return <button className={'mic'+(recording?' active':'')} type="button" onClick={toggle}
    aria-label={label} title={label} disabled={!!processing}>
    {recording?<Square size={16} fill="currentColor"/>:processing?<LoaderCircle className="spin"/>:<Mic/>}
  </button>
}
