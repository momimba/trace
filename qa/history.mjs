// Read-only Wallet Standard adapter for the public devnet QA recipient.
// The browser sees real Relics. This adapter cannot sign any instructions.
import {chromium,webkit} from 'playwright'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
import {POOL,read} from '../shared/protocol.mjs'
export const receiver=JSON.parse(readFileSync('phase1/evidence/probe-1.json')).receiver
// These are independent Node cross-checks of a result already displayed
// by the browser. Retry only transient reads, never UI or proof assertions.
export async function receipt(id){
  const slot=POOL.find(row=>row.id===id)
  assert(slot)
  for(let n=0;;n++){
    try{return await read(slot)}
    catch(e){
      if(n===3||!/(timeout|fetch failed|HTTP (429|5\d\d))/i.test(e.message))throw e
      await new Promise(resolve=>setTimeout(resolve,1000*2**n))
    }
  }
}
export function addRecipient(address){
 const chains=['solana:devnet']
 window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(...['Phantom','Solflare','Backpack','Jupiter','MetaMask','Atomic Wallet'].map(name=>({
   name,version:'1.0.0',chains,features:{
     'standard:connect':{connect:async()=>({accounts:[{address,chains}]})},
     'solana:signMessage':{signMessage:async()=>{throw Error('Read-only test')}}
   }
 }))))
}
export async function inspect(p,w,dir,before=false,preferred){
 const press=async id=>w<=600?p.locator('#'+id).tap():p.locator('#'+id).click()
 const gone=()=>p.locator('#sheet[open]').waitFor({state:'detached'})
 const report=[]
 await p.addInitScript(addRecipient,receiver)
 await p.addInitScript(()=>{
   const orig=CanvasRenderingContext2D.prototype.fillText
   window.historyLabels=[]
   window.spinnerFrames=0
   function monitor(){
     if(document.querySelector('dialog[open] #mine[aria-busy="true"]'))window.spinnerFrames++
     requestAnimationFrame(monitor)
   }
   requestAnimationFrame(monitor)
   CanvasRenderingContext2D.prototype.fillText=function(txt,...rest){
     if(this.canvas.id==='chart'&&/Draw here|NOW/.test(txt))window.historyLabels.push(txt)
     return orig.call(this,txt,...rest)
   }
 })
 await p.goto(previewUrl(),{waitUntil:'domcontentloaded',timeout:33000})
 await p.locator('#wallet[data-address]').waitFor()
 await press('wallet')
 if(await p.locator('#walletTab').count())await press('walletTab')
 if(!before){
   assert.deepEqual(await p.locator('.connectors button').allTextContents(),['Phantom','Solflare','Backpack','Jupiter'])
   assert.equal(await p.locator('.connectors button:enabled').count(),4)
   assert(await p.locator('#mine').evaluate(el=>el.offsetTop<document.querySelector('.connectors').offsetTop))
 }
 await press('ext0')
 await gone()
 assert.equal(await p.locator('#wallet').getAttribute('data-address'),receiver)
 for(let i=0;i<2;i++){
   await p.evaluate(()=>{window.spinnerFrames=0})
   await press('wallet')
   const buttons=p.locator('#mine button.relic-row')
   await buttons.nth(1).waitFor()
   const idx=i&&!before?await buttons.evaluateAll((els,first)=>els.findIndex(el=>el.dataset.grade!==first),report[0].initial.grade):i
   assert(idx>=0,'expected two different verified grades')
   const row=!i&&preferred?p.locator('#rc'+preferred):buttons.nth(idx)
   const id=Number((await row.getAttribute('id')).slice(2))
   if(!before){
     await row.scrollIntoViewIfNeeded()
     if(w>=600)await row.hover()
     await p.waitForTimeout(200)
     if(i)assert.equal(await p.evaluate(()=>window.spinnerFrames),0,'wallet cache missed')
     await p.screenshot({path:dir+'/wallet-'+i+'.png',scale:'css'})
   }
   const expected=await row.getAttribute('aria-label')
   // Start at the actual click, after Playwright's actionability wait while
   // the previous screen is still legitimately visible behind the dialog.
   await row.evaluate(el=>el.addEventListener('click',()=>{window.historyLabels=[]},{once:true,capture:true}))
   if(w<=600)await row.tap();else await row.click()
   await gone()
   await p.waitForTimeout(950)
   const status=()=>p.evaluate(()=>{
     const find=id=>document.getElementById(id)
     return {title:find('ticketHead').textContent,score:find('resultScore')?.textContent,
       grade:find('grade')?.textContent,phase:document.body.dataset.state,
       labels:window.historyLabels.length,stroke:find('chart').dataset.stroke,lock:!!find('lock'),
       url:new URL(location.href).search}
   })
   const initial=await status()
   if(!before){
     await p.locator('#chart').evaluate(el=>el.focus())
     await p.keyboard.press('ArrowUp')
     await p.keyboard.press('ArrowRight')
   }
   const b=await p.locator('#chart').boundingBox()
   if(w<=600&&p.context().browser().browserType().name()==='chromium'){
     const cdp=await p.context().newCDPSession(p)
     for(const [type,frac] of [['touchStart',.38],['touchMove',.7],['touchEnd',.7]]){
       if(!before&&type==='touchMove')await p.waitForTimeout(540)
       await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:b.x+b.width*frac,y:b.y+b.height*(.66-frac*.25)}]})
     }
     await cdp.detach()
     if(!before)assert.equal(await p.evaluate(()=>getSelection().toString()),'')
   }else{
     await p.mouse.move(b.x+100,b.y+80);await p.mouse.down()
     await p.mouse.move(b.x+b.width*.76,b.y+b.height*.25,{steps:10});await p.mouse.up()
   }
   await p.waitForTimeout(200)
   await p.screenshot({path:dir+'/saved-'+i+'.png',scale:'css'})
   const after=await status()
   const a={id,expected,initial,after}
   report.push(a)
   console.log(id,expected,initial.title,initial.phase,initial.labels+' hints',after.phase,after.lock?'lock shown':'')
   writeFileSync(dir+'/history.json',JSON.stringify(report,null,2))
   if(!before){
     assert.equal(initial.phase,'VIEWING_RELIC')
     assert(initial.title.includes('#'+String(id).padStart(4,'0')))
     assert(expected.includes(initial.score)&&expected.includes(initial.grade))
     assert.equal(initial.labels,0)
     assert.equal(initial.url,'?relic='+id)
     assert.deepEqual(initial,after)
     assert(!after.lock)
     const slot=POOL.find(s=>s.id===id)
     const record=await receipt(id)
     assert.equal(record.owner,receiver)
     assert.equal(initial.score,(record.score/100).toFixed(2)+'%')
     assert.equal(initial.grade,record.grade)
     assert.equal(initial.stroke,record.stroke.join(','))
     if(i){
       assert.notEqual(initial.grade,report[0].initial.grade)
       assert.notEqual(initial.score,report[0].initial.score)
     }
     if(w>=600){
       const left=31,right=b.width-62
       await p.mouse.move(b.x+left+(right-left)*.4,b.y+b.height*.53)
       const hover=await p.locator('#inspect').innerText()
       const dev=(v,base)=>((v-base)/base*10000).toFixed(2)
       assert(hover.includes('+8s')&&hover.includes(dev(record.stroke[7],record.center))&&hover.includes(dev(record.actual[2],record.actual[0])),hover)
       assert(await p.locator('#inspect').isVisible())
       await p.screenshot({path:dir+'/inspect-'+i+'.png',scale:'css'})
     }
     await press('transfer')
     const summary=await p.locator('#content p').first().innerText()
     assert(summary.includes(String(id).padStart(4,'0'))&&summary.includes(initial.grade)&&summary.includes(initial.score))
     await press('close');await gone()
     await press('proof')
     const scoreLink=p.locator('.tx-row a').filter({hasText:/^Score ·/}).first()
     await scoreLink.waitFor()
     assert.equal(await p.locator('#valueRelic').textContent(),slot.address)
     assert.equal(await p.locator('#valueOwner').textContent(),receiver)
     const proofLink=await scoreLink.getAttribute('href')
     await press('close');await gone()
     await press('share')
     await p.locator('#copyImage:enabled').waitFor()
     assert.equal(await p.locator('#card').getAttribute('data-proof'),proofLink)
     await press('close');await gone()
     a.proofLink=proofLink
     a.reportedSlot=slot.address
     a.crossChecked=true
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w)
     writeFileSync(dir+'/history.json',JSON.stringify(report,null,2))

   }
 }
 if(!before){
   assert.equal(await p.locator('#again').innerText(),'Live chart')
   await press('again')
   await p.locator('body[data-state=idle][data-ready] #chart').waitFor()
   assert.equal(await p.locator('#chart').getAttribute('data-bounds'),null)
   assert.equal(new URL(p.url()).search,'')
 }
 return report
}
if(import.meta.main){
 const engine=process.env.ENGINE||'chromium',browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'})
 const dir='build/'+(process.env.MATRIX||'history')+'/'+engine
 mkdirSync(dir,{recursive:true})
 try{
  const [width,height]=(process.env.VIEWPORT||'390x844').split('x').map(Number)
  const c=await browser.newContext({viewport:{width,height},isMobile:width<=600,hasTouch:width<=600,deviceScaleFactor:width<=600?2:1})
  await authorize(c)
  const p=await c.newPage()
  p.setDefaultTimeout(15500)
  const errors=[]
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  p.on('pageerror',e=>errors.push(e.message))
  const records=await inspect(p,width,dir,!!process.env.BASELINE,Number(process.env.RELIC)||undefined)
  if(!process.env.BASELINE){
    assert.deepEqual(errors,[])
    writeFileSync(dir+'/verified.json',JSON.stringify({width,height,engine,errors,ids:records.map(r=>r.id)},null,2))
  }
 }finally{await browser.close()}
}
