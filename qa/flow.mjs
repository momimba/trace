import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {read,POOL} from '../shared/protocol.mjs'
const url=process.env.QA_URL||'http://127.0.0.1:4317/'
const out=process.env.OUT||'build/first-flow'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const sessions=await Promise.all([0,1].map(()=>browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'en-US',reducedMotion:'reduce'})))
const [page,recipient]=await Promise.all(sessions.map(s=>s.newPage()))
const logs=[],notes=[]
for(const p of [page,recipient]){
  p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'){logs.push(m.text());console.log(m.type(),m.text().slice(0,200))}})
  p.on('pageerror',e=>{logs.push(e.message);console.log('pageerror',e.message)})
  p.on('requestfailed',r=>{console.log('request failed',r.url(),r.failure()?.errorText,r.postData()?.slice(0,65));notes.push([r.url(),r.failure()?.errorText])})
}
page.on('response',async r=>{
  try{
    if(r.url().includes('magicblock.app')){const m=r.request().postDataJSON().method; const data=await r.json(); console.log('rpc',m,Math.floor(r.request().timing().responseEnd),data.error?.message||'',m==='sendTransaction'?data.result:'')}
    if(r.url().includes('/api/')) {const data=await r.json();console.log('server',r.url(),data.samples?.length??data)}
  }catch{}
})
await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  new MutationObserver(()=>{console.log('flow',document.body.dataset.state,document.getElementById('toast')?.innerText)}).observe(document.body,{attributes:true,attributeFilter:['data-state']})
  new MutationObserver(()=>{console.log('user notice',document.getElementById('toast')?.innerText)}).observe(document.getElementById('toast'),{childList:true})
}))
page.on('console',m=>{if(m.type()==='log')console.log(m.text().slice(0,200))})
const snap=async(p,name)=>{
  const facts=await p.evaluate(()=>[document.body.dataset.state,document.body.innerText.slice(0,260),document.documentElement.scrollWidth,document.documentElement.scrollHeight])
  console.log(name,JSON.stringify(facts))
  await p.screenshot({path:out+'/'+name+'.png',scale:'css'})
}
const state=(name,ms=12000)=>page.locator('body[data-state="'+name+'"]').waitFor({timeout:ms})
const data={url,logs,notes}
const getAddress=async p=>{
  await p.locator('#wallet').click()
  const key=await p.locator('#address').textContent({timeout:4500})
  await p.locator('#close').click()
  return key
}
try{
 await Promise.all([page.goto(url),recipient.goto(url)])
 await page.waitForTimeout(4200)
 await snap(page,'idle')
 await page.locator('body[data-ready] #chart').waitFor({timeout:10000})
 data.receiver=await getAddress(recipient)
 data.owner=await getAddress(page)
 assert.notEqual(data.owner,data.receiver)
 const c=page.locator('#chart'),b=await c.boundingBox()
 const touch=await page.context().newCDPSession(page)
 const pts=[0,0.2,0.6,1.3,1.8,2,1.6,1,.6,.3,.2,.4,.9,1.5,2.1,2.9,3.8,4.3,4.5,4.6,4.5]
 const gesture=async(type,t,i)=>{
   const x=b.x+12+(b.width-50)*(.403+.597*t)
   const v=pts[Math.min(20,Math.floor(t*20))],y=b.y+43+(b.height-81)*(.5-v/27)+12+Math.sin(i*.62)*2
   await touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:7}]})
 }
 await gesture('touchStart',0,0)
 const frozen=await c.getAttribute('data-bounds')
 for(let i=1;i<=38;i++){await gesture('touchMove',i/38,i);await page.waitForTimeout(12)}
 await gesture('touchEnd',1,38)
 await snap(page,'draw')
 await state('ready')
 const stroke=await c.getAttribute('data-stroke')
 assert.equal(stroke.split(',').length,20)
 await page.locator('#lock').tap()
 await state('live',21500)
 await page.waitForTimeout(10100)
 await snap(page,'live')
 assert.equal(await c.getAttribute('data-bounds'),frozen)
 await page.locator('#proof').tap()
 await snap(page,'proof-live')
 await page.locator('#close').tap()
 await state('result',24000)
 await page.waitForTimeout(1400)
 await snap(page,'result')
 assert.equal(await c.getAttribute('data-bounds'),frozen)
 assert.equal(await c.getAttribute('data-stroke'),stroke)
 data.id=Number(new URL(page.url()).searchParams.get('relic'))
 const slot=POOL[data.id-1]
 data.result=await read(slot)
 assert.equal(data.result.owner,data.owner)
 assert.equal(data.result.stroke.join(','),stroke)
 console.log('ER score',data.id,data.result.score,data.result.grade,'frozen',frozen)
 await page.locator('#transfer').tap()
 await page.locator('#destination').fill(data.receiver)
 await snap(page,'transfer')
 await page.locator('#review').tap()
 await snap(page,'confirm')
 await page.locator('#confirm').tap()
 await page.waitForSelector('#received',{timeout:14000})
 await snap(page,'sent')
 await page.locator('#done').tap()
 await page.waitForTimeout(2500)
 data.transfer=await read(slot)
 assert.equal(data.transfer.owner,data.receiver)
 assert.equal(data.transfer.transfers,1)
 await recipient.reload()
 await recipient.waitForTimeout(1200)
 await recipient.locator('#wallet').tap()
 await recipient.locator('#rc'+data.id).waitFor({timeout:11000})
 await snap(recipient,'owned')
 await recipient.locator('#rc'+data.id).click()
 await recipient.locator('#transfer').waitFor()
 await snap(recipient,'recipient')
 assert.equal(await recipient.locator('#resultScore').textContent(),await page.locator('#resultScore').textContent())
 await page.locator('#proof').tap()
 await page.waitForTimeout(1200)
 await snap(page,'proof')
 data.links=await page.locator('#content a').evaluateAll(els=>els.map(e=>[e.textContent,e.href]))
 await page.locator('#close').tap()
 await page.locator('#again').tap()
 await state('idle')
 assert.equal(await c.getAttribute('data-bounds'),null)
 await snap(page,'replay')
 assert.deepEqual(logs,[])
 console.log('PASS',data.owner,'→',data.receiver,notes.length)
}catch(e){
 await snap(page,'failure').catch(()=>{})
 console.log('FAILED',String(e).slice(0,650));process.exitCode=1
}finally{
 writeFileSync(out+'/flow.json',JSON.stringify(data,null,2))
 await browser.close()
}
