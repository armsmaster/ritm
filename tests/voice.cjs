const {chromium}=require('playwright')
const path=require('node:path')
;(async()=>{
 const sample=path.resolve(__dirname,'sample.wav')
 const browser=await chromium.launch({channel:'chrome',headless:true,args:[
   '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+sample+'%noloop'
 ]})
 try {
 const page=await browser.newPage()
 page.on('pageerror',e=>console.log('error',e.message))
 await page.goto('http://localhost:8090')
 const response=page.waitForResponse(r=>r.url().endsWith('/api/voice'),{timeout:28000})
 await page.getByRole('button',{name:'Голосовой ввод'}).click()
 await page.waitForTimeout(3600)
 const stop=page.getByRole('button',{name:'Остановить запись'})
 if (await stop.isVisible()) await stop.click()
 const res=await response
 console.log('voice response',res.status(),await res.json())
 await page.waitForFunction(()=>document.querySelector('#quick').value.length>0,null,{timeout:3000})
 await page.locator('#quick').press('Enter')
 await page.getByText('Задача добавлена').waitFor({timeout:2000})
 console.log('Voice -> title -> task OK')
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
