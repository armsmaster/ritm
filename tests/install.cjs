const {chromium} = require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launchPersistentContext('',{channel:'chrome',headless:true,viewport:{width:400,height:880}})
 try{
 const page=await browser.newPage()
 const dev=await browser.newCDPSession(page)
 await dev.send('Page.enable')
 await page.goto('http://localhost:8090/',{waitUntil:'networkidle'})
 assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.ready).active.state),'activated')
 assert.deepEqual((await dev.send('Page.getAppManifest')).errors,[])
 assert.deepEqual((await dev.send('Page.getInstallabilityErrors')).installabilityErrors,[])
 console.log('PWA checks OK')
 }finally{await browser.close()}
})()
