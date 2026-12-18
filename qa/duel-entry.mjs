// A slow, cold invitation navigation. Start on an already painted dark
// page so that a white initial about:blank cannot masquerade as our page.
import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'

const [root='release/public',dir='build/qa-duel-entry']=process.argv.slice(2)
mkdirSync(dir,{recursive:true})
const origin='https://trace.test'
for(const engine of [chromium,webkit])for(const colorScheme of ['light','dark']){
  const browser=await engine.launch()
  try{
    const p=await browser.newPage({viewport:{width:366,height:596},colorScheme,hasTouch:true,isMobile:true})
    const cdp=engine===chromium?await p.context().newCDPSession(p):null
    let css=false,delivered=false
    await p.route('**/*',async r=>{
      const u=new URL(r.request().url()),path=u.pathname
      if(u.origin!==origin)return r.abort()
      if(path==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><body style="background:#22262a">Start</body>'})
      if(path==='/api/duel')return r.fulfill({json:{phase:'invite',expires:Date.now()+240000,now:Date.now()}})
      if(path.endsWith('.css')){
        css=true
        await new Promise(ok=>setTimeout(ok,1550))
        delivered=true
      }
      return r.fulfill({path:root+path})
    })
    await p.goto(origin+'/')
    await p.waitForTimeout(300)
    const shots=[]
    if(cdp){
      cdp.on('Page.screencastFrame',({data,sessionId})=>{
        if(!delivered)shots.push(Buffer.from(data,'base64'))
        void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
      })
      await cdp.send('Page.startScreencast',{format:'png'})
      await p.waitForTimeout(140)
    }
    await p.goto(origin+'/duel.html#'+'0'.repeat(32),{waitUntil:'commit'})
    await p.locator('#join:enabled').waitFor({timeout:8000})
    assert(css&&delivered)
    if(cdp)await cdp.send('Page.stopScreencast')
    console.log(engine.name(),colorScheme,await p.evaluate(()=>performance.getEntriesByType('paint').map(e=>[e.name,e.startTime])))
    if(cdp)assert(shots.length>0,'Missing pre-CSS compositor frames')
    shots.push(await p.screenshot({scale:'css'}))
    const levels=[]
    for(const [i,shot] of shots.entries()){
      writeFileSync(dir+'/'+engine.name()+'-'+colorScheme+'-'+i+'.png',shot)
      levels.push(await p.evaluate(async bytes=>{
        const img=new Image()
        img.src='data:image/png;base64,'+bytes
        await img.decode()
        const c=document.createElement('canvas').getContext('2d')
        c.drawImage(img,0,0,60,90)
        const pixels=c.getImageData(0,0,60,90).data
        return [0,1,2].map(channel=>Math.round(pixels.reduce((a,v,i)=>a+(i%4===channel?v:0),0)/5400))
      },shot.toString('base64')))
    }
    console.log(engine.name(),colorScheme,cdp?'mean RGB before CSS and at Join':'mean RGB at Join',levels)
    if(!process.argv.includes('--before'))assert(levels.flat().every(v=>v<80))
  }finally{await browser.close()}
}
