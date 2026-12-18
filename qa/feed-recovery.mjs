// Read-only Playwright regression. Drop or hold real transport messages only.
// No inserted prices, forged timestamps, transaction submission or wallet adapter.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {MARKETS,dollars} from '../shared/markets.mjs'
import {ER,POOL,point,explorer} from '../shared/protocol.mjs'
import {receipt} from './history.mjs'
import {authorize,previewUrl} from './preview.mjs'

const root=previewUrl(),engine=process.env.ENGINE||'chromium'
const [width,height]=(process.env.VIEWPORT||'390x844').split('x').map(Number)
const dir='build/'+(process.env.MATRIX||'local')+'/feed/'+engine+'-'+width+'x'+height
mkdirSync(dir,{recursive:true})
const report={root,engine,width,height,errors:[],http:{},sockets:[],markets:[],recovery:{},resubscribed:{},proofs:[]}
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'})
const ctx=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,colorScheme:'dark'})
await authorize(ctx)
const page=await ctx.newPage()
page.setDefaultTimeout(13000)
const id=name=>page.locator('#'+name)
const market=t=>page.locator('[data-market='+t+']')
const live=()=>page.locator('body[data-ready] #network.online').waitFor({state:'attached'})
const paused=()=>page.locator('#oraclePause:not([hidden]) #oracleRetry').waitFor()
const shot=async label=>{
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  await page.screenshot({path:dir+'/'+label+'.png',scale:'css'})
}
const prices=MARKETS.map(()=>new Map())
page.on('pageerror',e=>report.errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,200))})
page.on('response',async r=>{
  const url=new URL(r.url()),key=r.status()+' '+url.hostname+url.pathname
  report.http[key]=(report.http[key]||0)+1
  if(!r.ok())report.errors.push(key)
  if(url.pathname==='/api/history'){
    const rows=await r.json().catch(()=>[])
    report.history=rows.map(({assetId,samples})=>[assetId,samples.length])
  }
})
page.on('requestfailed',r=>{
  const error=r.failure()?.errorText
  if(!/ABORTED|cancelled/i.test(error))report.errors.push(error+' '+new URL(r.url()).hostname)
})
page.on('websocket',ws=>{
  const s={url:ws.url(),sent:0,received:0,closed:false}
  report.sockets.push(s)
  ws.on('framesent',()=>s.sent++)
  ws.on('close',()=>s.closed=true)
  ws.on('socketerror',e=>report.errors.push(String(e)))
  ws.on('framereceived',({payload})=>{
    s.received++
    const m=JSON.parse(payload.toString())
    if(m.error)report.errors.push(m.error)
    if(m.method!=='accountNotification')return
    const account=m.params.result.value
    for(const [i,asset] of MARKETS.entries()){
      try{
        const tick=point(account,asset.id)
        prices[i].set(tick.slot,tick.price)
        break
      }catch{ /* Different market, or a Relic notification. */ }
    }
  })
})
await page.addInitScript(({feeds,er})=>{
  const probe=window.probe={mute:'',hold:false,held:0,polls:[],sockets:[],received:[],batch:0}
  const nativeFetch=window.fetch
  window.fetch=function(url,options){
    if(String(url)===er&&options?.body){
      const req=JSON.parse(options.body)
      if(req.method==='sendTransaction')throw Error('Read-only test')
      if(req.method==='getMultipleAccounts'&&req.params[0].includes(feeds[0])){
        const at=performance.now()
        probe.polls.push({at,keys:req.params[0]})
        if(probe.hold){
          probe.held++
          return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}))
        }
        return nativeFetch.call(this,url,options).then(async response=>{
          const row=await response.clone().json()
          if(row.result?.value.slice(0,4).every(Boolean))probe.batch=at
          return response
        })
      }
    }
    return nativeFetch.call(this,url,options)
  }
  window.WebSocket=class extends WebSocket{
    constructor(...args){
      super(...args)
      this.requests=new Map()
      this.subs=new Map()
      probe.sockets.push(this)
      this.addEventListener('message',e=>{
        const msg=JSON.parse(e.data)
        if(this.requests.has(msg.id))this.subs.set(msg.result,this.requests.get(msg.id))
        if(msg.method!=='accountNotification')return
        const feed=this.subs.get(msg.params.subscription)
        if(!feeds.includes(feed))return
        if(probe.mute==='all'||probe.mute===feed){e.stopImmediatePropagation();return}
        if(this===probe.sockets.at(-1)){
          probe.received[feeds.indexOf(feed)]=performance.now()
        }
      })
    }
    send(data){
      const req=JSON.parse(data)
      if(req.method==='accountSubscribe')this.requests.set(req.id,req.params[0])
      super.send(data)
    }
  }
  probe.visible=visible=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:!visible})
    Object.defineProperty(document,'visibilityState',{configurable:true,value:visible?'visible':'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
  }
},{feeds:MARKETS.map(m=>m.feed),er:ER})
const mode=(mute='',hold=false)=>page.evaluate(({mute,hold})=>{Object.assign(window.probe,{mute,hold})},{mute,hold})
const waitForReturn=async trigger=>{
  // Measure the first fresh data (batch or notifications) plus visible live
  // state separately from the time until every socket subscription is ticking.
  let start=await page.evaluate(trigger=>{
    const p=window.probe
    const resume=()=>{
      p.mute=''
      p.hold=false
      p.received=[]
      return {at:performance.now(),count:p.sockets.length,opening:p.sockets.at(-1)?.readyState===WebSocket.CONNECTING}
    }
    if(trigger==='retry'){
      // Keep blocking deliveries until the actual click. Playwright can
      // otherwise wait for a button that a real update has already hidden.
      document.querySelector('#oracleRetry').addEventListener('click',()=>{
        p.retryStart=resume()
      },{capture:true,once:true})
      return
    }
    const before=resume()
    if(trigger==='wake')p.visible(true)
    if(trigger==='online')dispatchEvent(new Event('online'))
    if(trigger==='drop')p.sockets.at(-1).close()
    return before
  },trigger)
  if(trigger==='retry'){
    await id('oracleRetry').click()
    start=await page.evaluate(()=>window.probe.retryStart)
  }
  await page.waitForFunction(({at,count,opening})=>{
    const p=window.probe
    // A handshake already in flight can finish without replacing the socket.
    // Require a new batch or all four post-trigger updates in either case.
    return (p.sockets.length>count||opening&&p.sockets.length===count)&&(p.batch>=at||p.received.filter(t=>t>=at).length===4)&&
      document.querySelector('#network').dataset.status==='LIVE'&&
      !document.querySelector('[data-paused]')
  },start,{timeout:3500})
  const elapsed=Math.round(await page.evaluate(at=>performance.now()-at,start.at))
  report.recovery[trigger]=elapsed
  await page.waitForFunction(({at})=>window.probe.received.filter(t=>t>=at).length===4&&
    document.querySelector('#network').dataset.transport==='WebSocket',start,{timeout:10000})
  report.resubscribed[trigger]=Math.round(await page.evaluate(at=>performance.now()-at,start.at))
  console.log(trigger,elapsed+' ms live, '+report.resubscribed[trigger]+' ms subscribed')
  assert(elapsed<2000,trigger+' took '+elapsed+' ms')
}
try{
  await page.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
  await live()
  await page.waitForFunction(()=>window.probe.received.filter(Boolean).length===4)
  assert.equal(report.sockets.length,1)
  await page.locator('#chart[data-history-ready=true]').waitFor()
  await shot('live')
  for(const [i,m] of MARKETS.entries()){
    await market(m.ticker).click()
    await page.locator('body[data-asset='+m.ticker+'][data-ready]').waitFor()
    const first=await id('price').textContent()
    await page.waitForFunction(first=>document.querySelector('#price').textContent!==first,first)
    const second=await id('price').textContent()
    const displayed=new Set([...prices[i].values()].map(v=>'$'+dollars(v,m.id).toFixed(m.id<3?2:4)))
    assert(displayed.has(first)&&displayed.has(second),'price missing from actual WS for '+m.ticker)
    report.markets.push({ticker:m.ticker,first,second,ticks:prices[i].size})
  }
  console.log('real prices',report.markets)
  await market('SOL').click()
  await waitForReturn('drop')
  await page.evaluate(()=>window.probe.visible(false))
  await mode('all',true)
  await paused()
  await shot('paused')
  assert.equal(await id('price').textContent(),'$—.————')
  assert.equal(await id('network').getAttribute('data-status'),'PAUSED')
  assert.equal(await page.locator('#network i').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(245, 158, 11)')
  await waitForReturn('wake')
  assert.equal(await page.locator('#network i').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(34, 197, 94)')
  await mode(MARKETS[0].feed,true)
  await id('chart').focus()
  for(let i=0;i<5;i++)await page.keyboard.press('ArrowRight')
  const stroke=await id('chart').getAttribute('data-stroke')
  assert(stroke)
  await page.waitForTimeout(3000)
  assert.equal(await id('network').getAttribute('data-status'),'LIVE')
  assert(await id('lock').isEnabled(),'the displayed quote is still in the seven-second window')
  await paused()
  assert(await id('lock').isDisabled())
  await shot('draft')
  assert.deepEqual(await page.locator('[data-paused]').evaluateAll(els=>els.map(e=>e.dataset.market)),['SOL'])
  await waitForReturn('online')
  assert.equal(await id('chart').getAttribute('data-stroke'),stroke)
  await page.locator('#lock:enabled').waitFor()
  await id('clear').click()
  await mode(MARKETS[0].feed,true)
  await paused()
  for(const m of ['BTC','ETH','HYPE']){
    await market(m).click()
    assert.equal(await id('network').getAttribute('data-status'),'LIVE')
    assert.equal(await page.locator('body').getAttribute('data-asset'),m)
  }
  await shot('isolated')
  await market('SOL').click()
  await paused()
  await mode('all',true)
  await id('how').click()
  await id('guideNext').click()
  await id('guideError').fill('2.7')
  await id('guideNext').click()
  assert.equal(await id('guideTitle').textContent(),'Own & transfer your Relic')
  await id('close').click()
  await page.locator('dialog[open]').waitFor({state:'detached'})
  await page.waitForFunction(()=>document.querySelectorAll('[data-paused]').length===4)
  for(const tab of ['topSnipers','recentRelics']){
    await id(tab).click()
    await page.locator('.leader').first().waitFor()
    assert.equal(await id(tab).getAttribute('aria-pressed'),'true')
    const row=page.locator('.leader').first(),serial=Number(await row.getAttribute('data-relic'))
    const record=await receipt(serial)
    await row.click()
    await page.locator('body[data-state=VIEWING_RELIC]').waitFor()
    assert.equal(await id('resultScore').textContent(),(record.score/100).toFixed(2)+'%')
    await id('proof').click()
    await page.locator('.tx-row a').filter({hasText:'Score ·'}).first().waitFor()
    const links=await page.locator('#content a').evaluateAll(as=>as.map(a=>[a.innerText,a.href]))
    assert(links.some(([,url])=>url===explorer(POOL[serial-1].address,'address')))
    assert(links.some(([,url])=>url===explorer(POOL[serial-1].delegation,'tx',true)))
    assert(links.some(([text,url])=>text.startsWith('Lock')&&url.includes('cluster=custom')))
    assert.equal(await page.locator('#content tbody tr').count(),6)
    assert.equal(await id('network').getAttribute('data-status'),'PAUSED')
    report.proofs.push({tab,serial,links})
    await shot(tab+'-proof')
    await id('close').click()
    await id('again').click()
    await paused()
  }
  await waitForReturn('retry')
  await live()
  const check=await page.evaluate(()=>({held:window.probe.held,polls:window.probe.polls,
    open:window.probe.sockets.filter(s=>s.readyState===1).length}))
  assert.equal(check.open,1)
  assert(check.held>0&&check.polls.every(({keys})=>keys.length===5&&MARKETS.every((m,i)=>keys[i]===m.feed)))
  report.held=check.held
  report.polls=check.polls.length
  assert.deepEqual(report.errors,[])
  report.pass=true
  console.log('PASS',report.http,report.history,report.recovery,report.proofs.map(x=>x.serial))
} catch(e){
  await shot('failure').catch(()=>{})
  console.error('Failure',e.message.slice(0,500),report.errors)
  process.exitCode=1
} finally{
  writeFileSync(dir+'/report.json',JSON.stringify(report,null,2)+'\n')
  await browser.close()
}
