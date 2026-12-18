// Drop transports, never replace market data. Verify a fresh empty wallet
// can sign a lock, then shut the page while the independently hosted crank runs.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
import {FEED,POOL,read,ER,pause} from '../shared/protocol.mjs'
import {rpc,L1} from '../scripts/rpc.mjs'
const root=previewUrl(),out='build/'+(process.env.MATRIX||'extra')+'/resilience'
mkdirSync(out,{recursive:true})
const report={root,time:new Date().toISOString(),errors:[],polls:0,reconnects:0}
const browser=await chromium.launch({channel:'chrome'})
const ctx=await browser.newContext({viewport:{width:390,height:720},hasTouch:true,isMobile:true,deviceScaleFactor:2})
await authorize(ctx)
let blocked,release,tab
const original=await ctx.newPage()
const monitor=p=>{
  tab=p
  p.setDefaultTimeout(15500)
  p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,200))})
  p.on('pageerror',e=>report.errors.push(e.message))
  const log=(...args)=>console.log(new Date().toISOString().slice(11,23),...args)
  p.on('requestfailed',r=>log('failed',r.request?.method?.()||r.method(),new URL(r.url()).hostname,r.failure()?.errorText))
  p.on('response',async r=>{
    if(r.url()===ER+'/'&&r.request().method()==='POST'){
      const m=r.request().postDataJSON().method
      const data=await r.json().catch(()=>({}))
      log(m,r.status(),data.error?.message?.slice(0,100)??'',data.result?.context?.slot??'')
    }
  })
  p.on('console',m=>{if(m.text().startsWith('status:'))log(m.text().slice(0,170))})
}
const shot=name=>tab.screenshot({path:out+'/'+name+'.png',scale:'css'})
const $=id=>tab.locator('#'+id)
async function retry(fn){
 let err
 for(const delay of [0,800,2300,4900]){
   await pause(delay)
   try{return await fn()}catch(e){err=e}
 }
 throw err
}
const balance=async()=>retry(async()=> (await rpc(L1,'getBalance',[report.address,{commitment:'finalized'}])).value)
try{
 monitor(original)
 await original.routeWebSocket(/^wss:\/\/devnet-eu\.magicblock\.app/,async w=>{
   report.reconnects++
   await w.close({code:1000,reason:'Test HTTP fallback'})
 })
 await original.route(ER+'/',async route=>{
   const body=route.request().postDataJSON()
   if(body?.method==='getMultipleAccounts'&&body.params[0][0]===FEED){
     report.polls++
     if(blocked)await blocked
   }
   await route.continue().catch(()=>{})
 })
 await original.goto(root,{waitUntil:'domcontentloaded',timeout:30000})
 await original.locator('#network[data-transport=Polling]').waitFor({state:'attached'})
 await original.locator('body[data-ready] #chart').waitFor()
 report.address=await $('wallet').getAttribute('data-address')
 report.before=await balance()
 assert.equal(report.before,0)
 console.log('Polling, fresh device balance:',report.before)
 const canvas=$('chart')
 await canvas.focus()
 for(const key of ['ArrowUp','ArrowDown','ArrowUp','ArrowRight','ArrowDown'])await original.keyboard.press(key)
 await original.locator('#lock:enabled').waitFor()
 const frozen=await canvas.getAttribute('data-bounds')
 const stroke=await canvas.getAttribute('data-stroke')
 blocked=new Promise(r=>release=r)
 await original.getByText('PAUSED',{exact:true}).waitFor({timeout:10000})
 await shot('01-stale')
 assert.equal(await $('lock').isEnabled(),false)
 assert.equal(await $('resultScore').count(),0)
 assert.equal(await canvas.getAttribute('data-bounds'),frozen)
 console.log('Temporarily paused an actual draft')
 release()
 blocked=null
 await original.locator('#lock:enabled').waitFor()
 assert.equal(await canvas.getAttribute('data-stroke'),stroke)
 assert.equal(await canvas.getAttribute('data-bounds'),frozen)
 report.fallback=await $('network').getAttribute('data-transport')
 assert.equal(report.fallback,'Polling')
 await shot('02-resumed')
 await original.evaluate(()=>new MutationObserver(()=>console.log('status:',document.body.dataset.state,document.querySelector('#toast').innerText)).observe(document.body,{attributes:true,attributeFilter:['data-state','hidden'],subtree:true}))
 const response=original.waitForResponse(r=>r.url()===root+'api/crank',{timeout:16000})
 await $('lock').tap()
 report.relay=await (await response).json()
 assert.equal(report.relay.ok,true)
 await original.locator('body[data-state=live]').waitFor()
 const url=original.url()
 const id=Number(new URL(url).searchParams.get('relic'))
 const slot=POOL.find(s=>s.id===id)
 assert.equal(id,report.relay.id)
 report.slot=slot
 await shot('03-lock')
 await original.close()
 report.tabClosedAt=Date.now()
 const lock=await retry(()=>read(slot))
 assert.equal(lock.status,'LOCKED')
 assert.equal(lock.owner,report.address)
 assert.equal(lock.stroke.join(','),stroke)
 console.log('Tab closed, ER still locked',id,lock.accepted)
 report.atClose=lock
 await pause((lock.t0+24)*1000-Date.now())
 const after=await retry(()=>read(slot))
 report.after=after
 console.log('No active browser page. ER:',after.status,after.accepted,after.committed,after.score,after.reason)
 assert.equal(after.status,'SCORED')
 assert.equal(after.accepted,6)
 assert.equal(after.committed,1)
 report.afterBalance=await balance()
 assert.equal(report.afterBalance,0)
 assert(report.reconnects>0&&report.reconnects<=6&&report.polls>1)
 const p=await ctx.newPage()
 monitor(p)
 await p.goto(url,{waitUntil:'domcontentloaded',timeout:30000})
 await p.locator('#transfer:enabled').waitFor()
 assert.equal(await $('wallet').getAttribute('data-address'),report.address)
 assert.equal(await $('resultScore').textContent(),(after.score/100).toFixed(2)+'%')
 await shot('04-restore')
 await $('again').tap()
 await $('wallet').tap()
 await $('rc'+id).waitFor()
 await shot('05-owned')
 await $('rc'+id).tap()
 await $('transfer').waitFor()
 assert.equal(await $('chart').getAttribute('data-bounds'),frozen)
 assert.equal(await $('chart').getAttribute('data-stroke'),stroke)
 assert.deepEqual(report.errors,[])
 report.pass=true
 console.log('PASS polling, safe pause, zero-SOL device wallet, off-page sampling and owned receipt')
}catch(e){
 console.log(e.message,report.errors)
 await shot('failure').catch(()=>{})
 report.pass=false;report.failure=e.message
 process.exitCode=1
}finally{
 release?.()
 writeFileSync(out+'/audit.json',JSON.stringify(report,null,2))
 await browser.close()
}
