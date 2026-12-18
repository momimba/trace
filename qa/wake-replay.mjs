// Playwright, local build only. Replay recorded EU prices and BTC #0192.
// All RPC, wallet and socket traffic terminates inside this test. Never
// forward a signed message, a transaction or a crank request to a server.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {Transaction} from '@solana/web3.js'
import bs58 from 'bs58'
import {decode,ER,makeKey,point,pubkey} from '../shared/protocol.mjs'
import {viewports as sizes} from './viewports.mjs'
import {MARKETS} from '../shared/markets.mjs'
import {lockApproval} from '../shared/authorization.mjs'
import capture from '../tests/eu-v3.json' with {type:'json'}
import saved from './t0-evidence/receipts/verified.json' with {type:'json'}
import {replayPool} from './replay-pool.mjs'

const root=process.env.QA_URL||'http://127.0.0.1:4317/'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const engine=process.env.ENGINE||'chromium'
const direct=process.argv.includes('--direct')
const only=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const out='build/'+(process.env.MATRIX||'local')+(direct?'/sign/':'/wake/')+engine
const {slot,er}=saved.entries.find(e=>e.slot.id===192)
const record=decode(er.value,slot.id)
const accounts=replayPool()
assert.equal(decode(accounts[slot.address],slot.id).status,'EMPTY')
const batches=capture.rows.map(row=>({
  time:Number(Buffer.from(row.clock,'base64').readBigInt64LE(32))*1000,
  value:[...row.feeds.map(raw=>({owner:capture.owner,data:[raw,'base64']})),{data:[row.clock,'base64']}]
}))
const history=MARKETS.map(({id:assetId},i)=>({assetId,samples:batches.map((batch,j)=>{
  const {price}=point(batch.value[i],assetId)
  return {price,slot:j+1,time:batch.time-24000}
})}))

// Use the original five price observations and score. Bind this isolated
// replay to the transient signer and its equally flat BTC drawing.
function replay(wire,owner){
  const tx=Transaction.from(Buffer.from(wire,'base64'))
  assert(tx.verifySignatures())
  const {data,keys}=tx.instructions.at(-1)
  const signature=bs58.encode(tx.signature)
  if(data[0]===4)return {signature,commit:true}
  assert.equal(data[0],5)
  assert.equal(keys[1].pubkey.toBase58(),slot.address)
  const b=Buffer.from(er.value.data[0],'base64')
  b.set(pubkey(owner),16)
  b.set(pubkey(owner),48)
  b.set(data.subarray(1,33),80)
  b.set(data.subarray(33,41),120)
  b.set(data.subarray(41,201),232)
  const account=()=>({owner:er.value.owner,data:[b.toString('base64'),'base64']})
  const committed=account()
  b.writeBigUInt64LE(0n,632)
  const scored=account()
  assert.equal(decode(scored,slot.id).score,record.score)
  b.writeBigUInt64LE(1n,128)
  b.writeBigUInt64LE(5n,136)
  b.writeBigUInt64LE(9455n,160)
  b.writeBigUInt64LE(0n,168)
  const locked=account()
  assert.equal(decode(locked,slot.id).status,'LOCKED')
  return {signature,locked,scored,committed}
}

function sandbox({url,address,key,slot,batches,accounts,feeds,broken,direct}){
  const clock=()=>performance.now()
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const q=window.qa={index:0,sockets:[],events:[],states:[],scores:[],prompts:0,stall:!direct}
  const log=name=>q.events.push([name,clock()])
  Date.now=()=>batches[q.index].time
  const held=new Promise(resolve=>q.release=resolve)
  const first=new Promise(resolve=>q.allowTick=resolve)
  if(direct)q.allowTick()
  document.addEventListener('pointerdown',e=>{
    if(e.target.id==='chart'&&!q.input)q.input={time:clock(),kind:e.pointerType}
    if(e.target.closest('#again'))q.pressed=clock()
  },true)
  const chains=['solana:devnet']
  const account={address,publicKey:new Uint8Array(key),chains,features:['solana:signMessage']}
  window.addEventListener('wallet-standard:app-ready',event=>event.detail.register({
    name:'Phantom',version:'1.0.0',chains,accounts:[account],features:{
      'standard:connect':{connect:async()=>({accounts:[account]})},
      'standard:events':{on:()=>()=>{}},
      'solana:signMessage':{signMessage:async({message})=>{
        q.prompts++
        const signature=new Uint8Array(await window.approve(new TextDecoder().decode(message)))
        // A ten-second native sheet. Wall time advances, the open socket
        // is silent, and no focus/visibility callback rescues this case.
        await wait(180)
        q.index=3
        log('signed')
        return [{signedMessage:message.slice(),signature,signatureType:'ed25519'}]
      }}
    }
  }))
  window.WebSocket=class {
    static OPEN=1
    static CONNECTING=0
    readyState=0
    keys=[]
    constructor(){
      q.sockets.push(this)
      setTimeout(()=>{if(this.readyState===0){this.readyState=1;this.onopen()}},5)
    }
    send(data){
      const {id,method,params}=JSON.parse(data)
      if(method==='accountUnsubscribe'&&q.finished&&broken)throw Error('WebView socket suspended')
      if(method==='accountSubscribe'){
        this.keys.push(params[0])
        if(params[0]===slot)q.sub=id
        queueMicrotask(()=>this.onmessage({data:JSON.stringify({id,result:id})}))
      }
    }
    close(){this.readyState=3}
  }
  q.finish=()=>{
    q.finished=true
    q.state=q.tx.scored
    q.sockets.at(-1).onmessage({data:JSON.stringify({method:'accountNotification',
      params:{subscription:q.sub,result:{value:q.state}}})})
  }
  q.visible=visible=>{
    Object.defineProperty(document,'hidden',{value:!visible,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const nativeFetch=window.fetch
  window.fetch=async(input,init)=>{
    if(input==='/api/crank')return Response.json({ok:true})
    if(input!==url)return nativeFetch(input,init)
    const {id,method,params}=JSON.parse(init.body)
    const result=data=>Response.json({id,result:data})
    if(method==='getMultipleAccounts'){
      if(params[0][0]===feeds[0]){
        const index=q.index
        log('batch'+index)
        if(params[0].length!==5||feeds.some((feed,i)=>params[0][i]!==feed))throw Error('Incomplete batch')
        if(!index)await first
        // Simulate a WebView in which even aborting a hung fetch does not
        // reject its promise. The first automatic replacement must win.
        if(index===3&&direct&&broken&&!q.hungWake){
          q.hungWake=true
          return new Promise(()=>{})
        }
        if(index===5&&document.body.dataset.state==='locking')return new Promise(()=>{})
        await wait(55)
        log('ticks'+index)
        return result({value:batches[index].value})
      }
      if(params[1].commitment!=='finalized')
        return result({value:params[0].map(a=>a===slot?(q.state??accounts[slot]):null)})
      if(q.state&&params[1].commitment==='finalized'){
        log('standings')
        await held
        log('indexed')
      }
      return result({value:params[0].map(a=>a===slot&&q.state||accounts[a])})
    }
    if(method==='getLatestBlockhash'){
      if(q.stall){
        // A suspended preflight read must never submit a lock when it
        // eventually completes. Keep it pending across the first retry.
        log('hung')
        await new Promise(resolve=>q.unstall=resolve)
        log('lateHash')
      }
      return result({value:{blockhash:slot}})
    }
    if(method==='getAccountInfo'){
      if(params[1].commitment==='finalized'){
        await wait(175)
        log('finalized')
      }
      return result({value:q.state??accounts[slot]})
    }
    if(method==='sendTransaction'){
      const tx=await window.replayWire(params[0])
      if(tx.commit){
        log('commit')
        await held
        q.state=q.tx.committed
        log('committed')
      }else{
        log('lock')
        q.tx=tx
        q.state=tx.locked
      }
      return result(tx.signature)
    }
    if(method==='getSignaturesForAddress'){
      log('receipts')
      await held
      log('delivered')
      return result([])
    }
    throw Error('Unexpected RPC '+method)
  }
  const fill=CanvasRenderingContext2D.prototype.fillText
  document.addEventListener('animationstart',e=>{
    if(q.input&&e.animationName==='lock-on')q.swept=true
  })
  CanvasRenderingContext2D.prototype.fillText=function(s,...args){
    if(this.canvas.id==='chart'&&s==='Draw here')q.guide=clock()
    return fill.call(this,s,...args)
  }
  const $=id=>document.getElementById(id)
  new MutationObserver(()=>{
    const phase=document.body?.dataset.state
    if(phase&&phase!==q.states.at(-1)){
      q.states.push(phase)
      log(phase)
    }
    // Measure the first actual DOM recovery, independently of Playwright's
    // locator retry intervals and screenshot time.
    if(q.index===5&&phase==='ready'&&$('network')?.dataset.status==='LIVE'&&
      !$('lock')?.disabled&&document.body.hasAttribute('data-ready')&&!document.querySelector('[data-paused]')){
      q.recovery??=clock()-q.events.findLast(([name])=>name==='ready')[1]
    }
    if($('resultScore')&&q.scores.at(-1)!==$('resultScore').textContent)q.scores.push($('resultScore').textContent)
    if($('toast')&&!$('toast').hidden&&/copied/i.test($('toast').textContent))q.toast=true
  }).observe(document,{subtree:true,attributes:true,childList:true})
  document.addEventListener('click',e=>{
    if(!e.target.closest('#again'))return
    const start=clock()
    q.clicks=(q.clicks||0)+1
    window.addEventListener('click',()=>{
      q.sync=clock()-start
      q.inputToIdle=clock()-q.pressed
      q.afterReveal=q.pressed-q.events.find(([name])=>name==='result')[1]
      q.idle=document.body.dataset.state==='idle'&&!!$('drawPrompt')&&q.guide>=start&&
        !$('chart').hasAttribute('data-stroke')&&!location.search&&!document.querySelector('[data-market]:disabled')
      requestAnimationFrame(()=>q.frame=clock()-start)
    },{once:true})
  },true)
}

const browser=await (engine==='webkit'?webkit:chromium).launch()
const reports=[]
try{
  for(const [width,height] of sizes){
    const size=width+'x'+height,mobile=width<600
    if(only.length&&!only.includes(size))continue
    const dir=out+'/'+size
    mkdirSync(dir,{recursive:true})
    const row={size,errors:[]}
    reports.push(row)
    const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,
      reducedMotion:direct?'reduce':'no-preference',colorScheme:'dark'})
    p.setDefaultTimeout(6500)
    p.on('pageerror',e=>row.errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')row.errors.push(m.text().slice(0,200))})
    const wallet=await makeKey()
    await p.exposeFunction('approve',async text=>{
      const key=text.match(/Session: (\w+)/)?.[1],expires=Number(text.split('Expires (Unix): ')[1])
      const bytes=lockApproval(wallet.address,key,expires)
      assert.equal(new TextDecoder().decode(bytes),text)
      return [...new Uint8Array(await crypto.subtle.sign('Ed25519',wallet.key,bytes))]
    })
    await p.exposeFunction('replayWire',wire=>{
      try{return replay(wire,wallet.address)}
      catch(error){row.errors.push(error.message);throw error}
    })
    await p.addInitScript(sandbox,{url:ER,address:wallet.address,key:[...pubkey(wallet.address)],
      slot:slot.address,batches,accounts,feeds:capture.keys,broken:height===720||width===1280,direct})
    await p.route('**/*',route=>{
      const req=route.request()
      if(req.method()!=='GET'||!req.url().startsWith(root)){
        row.errors.push('Blocked external or write request')
        return route.abort()
      }
      if(req.url()===root+'api/history?asset=all')return route.fulfill({json:history})
      return route.continue()
    })
    const tap=selector=>mobile?p.locator(selector).tap():p.locator(selector).click()
    const state=phase=>p.locator('body[data-state='+phase+']').waitFor()
    const shot=label=>p.screenshot({path:dir+'/'+label+'.png',scale:'css'})
    const flat=async()=>{
      await p.locator('#chart').focus()
      for(let i=0;i<5;i++)await p.keyboard.press('ArrowRight')
      await p.locator('#lock:enabled').waitFor()
      return p.locator('#chart').getAttribute('data-stroke')
    }
    try{
      await p.goto(root,{waitUntil:'domcontentloaded'})
      if(!direct){
        // A real tap/click during acquisition, with the first oracle packet
        // held back until the entire 20s gesture has been entered.
        const {x,y}=await p.evaluate(()=>{
          const b=document.getElementById('chart').getBoundingClientRect()
          return {x:b.left+b.width*.4,y:b.top+b.height*.5}
        })
        if(mobile)await p.touchscreen.tap(x,y)
        else await p.mouse.click(x,y)
        row.early=await p.evaluate(()=>({
          ms:qa.input.time-qa.events.find(([e])=>e==='idle')[1],kind:qa.input.kind,phase:document.body.dataset.state
        }))
        assert(row.early.ms<320&&row.early.phase==='drawing',JSON.stringify(row.early))
        assert.equal(row.early.kind,mobile?'touch':'mouse')
        assert.equal(await p.locator('body[data-enter]').count(),0)
        await p.locator('#chart').focus()
        for(const key of ['Up','Up','Down','Down','Right'])await p.keyboard.press('Arrow'+key)
        assert.equal(await p.locator('#chart').getAttribute('data-bounds'),null)
        assert(await p.locator('#lock').isDisabled())
        await p.evaluate(()=>qa.allowTick())
        await p.locator('body[data-ready] #lock:enabled').waitFor()
        const early=(await p.locator('#chart').getAttribute('data-stroke')).split(',').map(Number)
        assert.equal(early.length,20)
        assert(early[7]>early[3]&&early[3]>early[19]&&early[19]===early[15])
        await tap('#clear')
        await state('idle')
      }else{
        assert.equal(await p.locator('body[data-enter]').count(),0)
        await p.waitForFunction(()=>window.qa.guide)
      }
      await p.locator('body[data-ready] #chart').waitFor()
      await tap('[data-market=BTC]')
      await tap('#wallet')
      await tap('#ext0')
      await p.locator('dialog').waitFor({state:'detached'})
      assert.equal(await p.locator('#wallet').getAttribute('data-address'),wallet.address)
      assert.equal(await p.locator('#wallet').innerText(),wallet.address.slice(0,3)+'…'+wallet.address.slice(-3))
      assert.equal(await p.locator('#wallet svg').count(),1)
      assert.equal(await p.locator('#wallet').evaluate(e=>e.offsetHeight),mobile?32:36)
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
      await p.locator('#hud').screenshot({path:dir+'/connected.png',scale:'css'})
      const stroke=await flat()
      // Allow the initial 4.2s grace for market badges to elapse before
      // staging a full outage in the timeout case.
      if(!direct)await p.waitForFunction(()=>performance.now()-qa.events.find(([e])=>e==='idle')[1]>4200)
      await tap('#lock')
      await p.waitForFunction(()=>window.qa.events.some(([e])=>e==='ticks3'))
      await p.waitForFunction(()=>document.querySelector('#network').dataset.status==='LIVE'&&!document.querySelector('[data-paused]'))
      const resumed=await p.evaluate(()=>({events:qa.events,sockets:qa.sockets.map(s=>s.keys),now:performance.now()}))
      const event=name=>resumed.events.find(([e])=>e===name)?.[1]
      row.refresh=event('batch3')-event('signed')
      row.live=resumed.now-event('signed')
      assert(row.refresh>=0&&row.refresh<100&&row.live<1000,JSON.stringify(resumed))
      assert.deepEqual(resumed.sockets.map(a=>a.slice(0,4)),[capture.keys,capture.keys])
      if(!direct){
        // Withhold all four feeds through the lock timeout. No foreground
        // event or manual Retry is allowed to rescue this recovery.
        await p.evaluate(()=>qa.index=5)
        await p.locator('#network[data-status=PAUSED]').waitFor({state:'attached'})
        assert.equal(await p.locator('[data-paused]').count(),4)
        assert.equal(await p.locator('#network i').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(245, 158, 11)')
        await state('ready')
        await p.waitForFunction(()=>qa.recovery!==undefined)
        row.recovery=await p.evaluate(()=>qa.recovery)
        assert(row.recovery<1000)
        assert.equal(await p.locator('[data-paused]').count(),0)
        assert.equal(await p.locator('#network i').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(34, 197, 94)')
        assert.equal(await p.locator('#chart').getAttribute('data-stroke'),stroke)
        assert.match(await p.locator('#tip').innerText(),/Line preserved/)
        await shot('preserved')
        // A separate tab return with a dead socket and no user Retry.
        await p.evaluate(()=>{
          qa.visible(false)
          qa.index=6
          qa.stall=false
          qa.unstall()
          qa.returned=performance.now()
          qa.visible(true)
          dispatchEvent(new Event('focus'))
        })
        await p.waitForFunction(()=>qa.events.some(([e])=>e==='ticks6'))
        await p.locator('body[data-ready] #lock:enabled').waitFor()
        row.wake=await p.evaluate(()=>performance.now()-qa.returned)
        assert(row.wake<1000)
        assert.equal(await p.locator('#chart').getAttribute('data-stroke'),stroke)
        await tap('#lock')
      }
      await state('live')
      await p.evaluate(()=>qa.finish())
      // Use the button's center on the first Result frame. A locator's
      // built-in wait for stability could mask an early disabled period.
      const target=await (await p.waitForFunction(()=>{
        if(document.body.dataset.state!=='result')return
        const el=document.getElementById('again'),b=el.getBoundingClientRect()
        const x=b.left+b.width/2,y=b.top+b.height/2
        return {x,y,label:el.innerText,enabled:!el.disabled&&el.contains(document.elementFromPoint(x,y))}
      })).jsonValue()
      assert.equal(target.label,'Play again')
      assert(target.enabled)
      if(mobile)await p.touchscreen.tap(target.x,target.y)
      else await p.mouse.click(target.x,target.y)
      await state('idle')
      assert.equal(await p.locator('body[data-enter]').count(),0)
      await p.waitForFunction(()=>qa.frame!==undefined)
      const next=await flat()
      await p.waitForTimeout(2300)
      await p.evaluate(()=>qa.release())
      await p.waitForFunction(()=>['indexed','committed','delivered'].every(name=>qa.events.some(([e])=>e===name)))
      await p.waitForTimeout(1450)
      assert.equal(await p.locator('body').getAttribute('data-state'),'ready')
      assert.equal(await p.locator('#chart').getAttribute('data-stroke'),next)
      assert.notEqual(next,stroke)
      Object.assign(row,await p.evaluate(()=>({sync:qa.sync,frame:qa.frame,idle:qa.idle,clicks:qa.clicks,
        inputToIdle:qa.inputToIdle,afterReveal:qa.afterReveal,
        scores:qa.scores,states:qa.states,events:qa.events,prompts:qa.prompts,toast:!!qa.toast,
        swept:!!qa.swept,overflow:document.documentElement.scrollWidth-innerWidth})))
      assert(!row.swept&&!row.toast)
      assert(row.idle&&row.clicks===1&&row.sync<16&&row.frame<50,JSON.stringify(row))
      assert(row.afterReveal<150&&row.inputToIdle<50,JSON.stringify(row))
      assert.deepEqual(row.scores,['86.90%'])
      assert.equal(row.prompts,1)
      assert.equal(row.events.filter(([e])=>e==='lock').length,1)
      const when=name=>row.events.find(([e])=>e===name)?.[1]
      if(!direct)assert(when('lateHash')<when('lock'))
      assert(when(direct?'ticks3':'ticks6')<when('lock')&&when('finalized')<when('result'))
      assert(when('committed')-when('result')>2250)
      assert(['standings','commit','receipts'].every(name=>when(name)<when('result')))
      assert.equal(row.overflow,0)
      assert.deepEqual(row.errors,[])
      row.pass=true
      console.log(engine,size,'PASS',row.sync.toFixed(1)+'ms click',row.frame.toFixed(1)+'ms frame',Math.round(row.live)+'ms approval',
        direct?'':Math.round(row.recovery)+'ms auto-recovery, '+Math.round(row.wake)+'ms wake')
    }catch(error){
      row.failure=error.stack?.slice(0,600)
      row.events=await p.evaluate(()=>window.qa?.events)
      console.error(engine,size,'FAIL',row.failure,row.events,row.errors)
      await shot('failure').catch(()=>{})
      process.exitCode=1
    }finally{
      writeFileSync(out+'/checks.json',JSON.stringify(reports,null,2)+'\n')
      await p.close()
    }
  }
}finally{await browser.close()}
