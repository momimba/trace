// One hosted, fee-free devnet lock. Without --live this stops before signing.
// Only the test adapter is supplied. The app, Clock, feeds, relay, and
// checkpoint traffic are all live. Never load a user's wallet or profile.
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {PublicKey} from '@solana/web3.js'
import {authorize,previewName,previewUrl} from './preview.mjs'
import {observeTracking,checkTracking} from './tracking.mjs'
import {devnetOnly} from '../scripts/rpc.mjs'
import {programHash} from '../scripts/tx.mjs'
import {lockApproval} from '../shared/authorization.mjs'
import {MARKETS} from '../shared/markets.mjs'
import {trajectory,T0_FORMULA} from '../shared/scoring.mjs'
import {ACTIVE_POOL,PROGRAM,ER,point,pubkey,read,rpc,fmt,decode,makeKey,pause} from '../shared/protocol.mjs'
import deployment from '../phase1/evidence/multi-deployment.json' with {type:'json'}

const live=process.argv.includes('--live'),root=previewUrl()
assert.equal(root,'https://trace20.vercel.app/')
assert(previewName&&process.env.PLAYWRIGHT_BROWSERS_PATH)
const base='build/'+(process.env.MATRIX||'t0')
const dir=base+(live?'/live':'/preflight')
mkdirSync(dir,{recursive:true})
const save=(name,data)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(data,null,2)+'\n')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const r={root,started:new Date().toISOString(),errors:[],ticks:MARKETS.map(()=>0),states:[]}
const reserve=dir+'/attempted'
if(live)assert(!existsSync(reserve),'A live lock was already attempted')
await devnetOnly('eu')
const code=await programHash(new PublicKey(PROGRAM),'finalized')
assert.equal(code.hash,deployment.upgrades.at(-1).sha256)
assert.equal(code.authority,deployment.payer)
assert.equal(code.hash,hash(readFileSync('build/chart_relic.so')))
async function slots(){
  const records=[]
  for(let offset=0;offset<ACTIVE_POOL.length;offset+=75){
    const part=ACTIVE_POOL.slice(offset,offset+75)
    const {value}=await rpc('getMultipleAccounts',[part.map(a=>a.address),fmt])
    records.push(...value.map((a,i)=>decode(a,part[i].id)))
  }
  return records
}
const pool=await slots(),empty=pool.filter(x=>x.status==='EMPTY').map(x=>x.id)
assert(empty.length&&!pool.some(x=>x.status==='LOCKED'))
r.availableBefore=empty.length
const wallet=await makeKey()
const browser=await chromium.launch()
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,colorScheme:'dark'})
const p=await ctx.newPage(),id=s=>p.locator('#'+s)
p.setDefaultTimeout(15500)
const tap=s=>id(s).tap()
const shot=s=>p.screenshot({path:dir+'/'+s+'.png',scale:'css'})
const persist=()=>save('browser',r)
try{
  await authorize(ctx)
  p.on('pageerror',e=>r.errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,200))})
  p.on('response',async res=>{
    const u=new URL(res.url())
    if(!res.ok())r.errors.push([u.hostname,u.pathname,res.status()])
    if(u.origin!==new URL(root).origin)return
    if(u.pathname==='/app.js')r.sha256=hash(await res.body())
    if(u.pathname==='/api/crank')r.relay=await res.json().catch(()=>({ok:false}))
  })
  p.on('websocket',s=>{
    assert.equal(s.url().replace(/\/$/,''),ER.replace('https','wss'))
    s.on('framereceived',({payload})=>{
      const m=JSON.parse(payload.toString())
      if(m.error)r.errors.push(m.error)
      if(m.method!=='accountNotification')return
      for(const [i,a] of MARKETS.entries()){
        try{point(m.params.result.value,a.id);r.ticks[i]++;break}catch{}
      }
    })
  })
  await p.exposeFunction('approveTrace',async text=>{
    assert(live&&!r.prompt,'Only one test approval is permitted')
    const session=text.match(/Session: (\w+)/)?.[1],expires=Number(text.split('Expires (Unix): ')[1])
    assert(session&&session!==wallet.address&&pubkey(session).length===32)
    const message=lockApproval(wallet.address,session,expires)
    assert.equal(new TextDecoder().decode(message),text)
    r.prompt={at:Date.now(),session}
    await pause(3000)
    const proof=await crypto.subtle.sign('Ed25519',wallet.key,message)
    r.prompt.delay=Date.now()-r.prompt.at
    return [...new Uint8Array(proof)]
  })
  await p.addInitScript(observeTracking)
  await p.addInitScript(({address,key})=>{
    const chains=['solana:devnet'],features=['solana:signMessage','solana:signTransaction']
    const account={address,publicKey:new Uint8Array(key),chains,features}
    const trace=window.traceQA={finalized:[],calls:0,transactionRequests:0,states:[],overflow:0,positions:{},knots:[],labels:[]}
    window.addEventListener('wallet-standard:app-ready',event=>event.detail.register({
      name:'Phantom',version:'1.0.0',chains,accounts:[account],features:{
        'standard:connect':{connect:async()=>({accounts:[account]})},
        'standard:events':{on:()=>()=>{}},
        'solana:signTransaction':{signTransaction:async()=>{trace.transactionRequests++;throw Error('Forbidden transaction request')}},
        'solana:signMessage':{signMessage:async request=>{
          if(request.chain!==chains[0]||request.account!==account||request.transaction||!(request.message instanceof Uint8Array))
            throw Error('Bad Wallet Standard request')
          trace.calls++
          const signature=new Uint8Array(await window.approveTrace(new TextDecoder().decode(request.message)))
          return [{signedMessage:request.message.slice(),signature,signatureType:'ed25519'}]
        }}
      }
    }))
    const fetch=window.fetch
    window.fetch=async(...args)=>{
      const response=await fetch(...args)
      if(typeof args[1]?.body==='string'&&args[1].body.includes('"finalized"')){
        const req=JSON.parse(args[1].body)
        if(req.method==='getAccountInfo')trace.finalized.push([req.params[0],performance.now(),response.status])
      }
      return response
    }
    const canvas=CanvasRenderingContext2D.prototype,arc=canvas.arc,fill=canvas.fillText
    canvas.arc=function(x,y,r,...args){
      if(this.canvas.id==='card'&&(r===12||r===11))trace.knots.push([x,y,r])
      if(this.canvas.id==='chart'&&r===3.35&&document.body?.dataset.state==='live')trace.positions[x]=y
      return arc.call(this,x,y,r,...args)
    }
    canvas.fillText=function(text,x,y,...args){
      if(this.canvas.id==='card')trace.labels.push([text,x,y])
      return fill.call(this,text,x,y,...args)
    }
    const sample=()=>{
      const state=document.body?.dataset.state,now=performance.now()
      const pill=document.getElementById('network')?.dataset.status
      const previous=trace.states.at(-1)
      if(previous?.state!==state||previous?.pill!==pill)trace.states.push({state,pill,now})
      trace.overflow=Math.max(trace.overflow,document.documentElement.scrollWidth-innerWidth)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  },{address:wallet.address,key:[...pubkey(wallet.address)]})
  await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
  await p.locator('body[data-ready] #chart[data-history-ready=true]').waitFor({timeout:30000})
  await p.locator('.leader').first().waitFor()
  await p.locator('[data-market=BTC]').tap()
  await tap('wallet');await tap('ext0')
  await p.locator('dialog').waitFor({state:'detached'})
  assert.equal(await id('wallet').getAttribute('data-address'),wallet.address)
  await p.locator('body[data-ready][data-asset=BTC] #chart[data-history-ready=true]').waitFor({timeout:26000})
  for(let n=0;n<40&&!r.ticks.every(n=>n>1);n++)await pause(250)
  assert(r.ticks.every(n=>n>1))
  assert.equal(r.sha256,hash(readFileSync('release/public/app.js')))
  assert.deepEqual(r.errors,[])
  await id('chart').focus()
  for(let i=0;i<5;i++)await p.keyboard.press('ArrowRight')
  await p.locator('body[data-state=ready] #lock:enabled').waitFor()
  r.stroke=(await id('chart').getAttribute('data-stroke')).split(',').map(Number)
  assert(r.stroke.length===20&&r.stroke.every(n=>n===r.stroke[0]))
  await shot('before-lock')
  r.owner=wallet.address
  console.log('Verified build, feeds and flat BTC drawing',r.sha256,r.ticks,empty.length,'free')
  if(live){
    writeFileSync(reserve,r.started,{flag:'wx'})
    await tap('lock')
    await p.locator('body[data-state=live],body[data-state=void]').waitFor({timeout:21000})
    r.id=Number(new URL(p.url()).searchParams.get('relic'))
    assert(empty.includes(r.id))
    console.log('Locked',r.id,'after',r.prompt.delay,'ms');persist()
    await p.waitForFunction(()=>window.liveStats.pills.length>=2||document.body.dataset.state==='void',null,{timeout:16000})
    await shot('tracking')
    await p.locator('body[data-state=result],body[data-state=void],body[data-state=unknown]').waitFor({timeout:36000})
    await p.waitForTimeout(1000)
    await shot('result')
    const slot=ACTIVE_POOL.find(s=>s.id===r.id)
    for(let n=0;n<16;n++){
      r.record=await read(slot,'finalized')
      if(r.record.status==='VOID'||r.record.committed)break
      await pause(900)
    }
    const record=r.record
    const frames=await p.evaluate(()=>window.liveStats)
    save('frames',frames)
    r.observations=await p.evaluate(()=>window.traceQA)
    r.availableAfter=(await slots()).filter(x=>x.status==='EMPTY').length
    console.log('Verified ER account',record.status,record.score,record.grade,record.committed,frames.pills);persist()
    assert.equal(record.status,'SCORED')
    assert.equal(record.formula,T0_FORMULA)
    assert.equal(record.creator,wallet.address)
    assert.deepEqual(record.stroke,r.stroke)
    assert.equal(record.accepted,6)
    assert.equal(record.assetId,1)
    assert.equal(record.committed,1)
    const entry={label:'390x844',device:'Wallet Standard · Ed25519 · 3s delay',shape:'flat BTC',id:r.id,record,pass:true}
    save('matrix',[entry])
    r.displayed=await id('resultScore').textContent()
    r.stamp=await id('grade').textContent()
    await tap('proof')
    await p.locator('.tx-row a').filter({hasText:'Score ·'}).first().waitFor()
    r.proof=await id('content').innerText()
    r.proofDeltas=await p.locator('td:nth-child(3) .tick-ms').allTextContents()
    r.proofWidth=await id('sheet').evaluate(el=>el.scrollWidth-el.clientWidth)
    entry.links=await p.locator('#content a').evaluateAll(as=>as.map(a=>[a.textContent,a.href]))
    save('matrix',[entry])
    await p.waitForTimeout(220);await shot('proof')
    await tap('close');await p.locator('dialog').waitFor({state:'detached'})
    await tap('share')
    await p.locator('#copyImage:enabled').waitFor()
    await p.waitForTimeout(410);await shot('share')
    const png=await id('card').evaluate(canvas=>canvas.toDataURL('image/png').split(',')[1])
    writeFileSync(dir+'/TRACE-'+String(r.id).padStart(4,'0')+'.png',Buffer.from(png,'base64'))
    r.observations=await p.evaluate(()=>window.traceQA)
    r.bps=trajectory(record)
    r.legacyScore=trajectory({...record,formula:2}).score
    persist()
    const o=r.observations
    assert.equal(o.calls,1);assert.equal(o.transactionRequests,0)
    assert.equal(o.overflow,0);assert.equal(r.proofWidth,0)
    assert(r.prompt.delay>=3000&&r.relay.ok)
    const result=o.states.find(x=>x.state==='result')
    assert(o.finalized.some(([key,t,status])=>key===slot.address&&t<result.now&&status===200))
    assert.equal(r.displayed,(record.score/100).toFixed(2)+'%')
    assert.equal(r.stamp,record.grade)
    assert.equal(r.bps.score,record.score)
    assert(r.proofDeltas.length===5&&r.proofDeltas.every((v,i)=>Math.abs(parseFloat(v)-r.bps.deltas[i])<=.00005))
    assert(o.labels.some(([text,,y])=>y===485&&text===r.displayed.slice(0,-1)))
    assert(o.labels.some(([text])=>text===record.grade))
    const y=delta=>836-(198/13.5)*Math.max(-13.5,Math.min(13.5,delta))
    assert.deepEqual(o.knots.slice(-10),record.actual.slice(1).flatMap((price,i)=>[
      [94+186*(i+1),836,12],[94+186*(i+1),y((price-record.actual[0])/record.actual[0]*10000),11]]))
    assert.deepEqual(r.errors,[])
    r.motion=checkTracking(frames,record)
    console.log('Validated live lock, five deltas, ER finality, result, grade, PNG, remaining slots',r.id,r.displayed,r.motion.hz,r.availableAfter)
    r.pass=true
  }
}finally{persist();await browser.close()}
