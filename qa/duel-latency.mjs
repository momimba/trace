// Run the actual client on a clock-shifted, signature-audited public round.
// Only availability and transport delays are modeled. No invented oracle
// data, public requests, real keys or write operations against a room.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {ER,pause} from '../shared/protocol.mjs'
import {playerView} from '../duel/rooms.mjs'
import {followResult,observeNext} from '../duel/observe.mjs'
import {compareCheckpoints} from '../duel/lead.mjs'
import {audit} from './duel-verify.mjs'
import {watch,measure,checkReveal,checkProofLayout} from './duel-frames.mjs'
import {watchTiming,readTiming,checkTiming} from './duel-timing.mjs'
import {clipboard,checkShare} from './duel-share.mjs'

const [root='release/public',dir='build/qa-duel-latency',name='public-90631d']=process.argv.slice(2)
const before=process.argv.includes('--before')
const layouts=process.argv.includes('--layouts')
const engine=process.env.ENGINE==='webkit'?webkit:chromium
const capture=JSON.parse(readFileSync('qa/duel-evidence/'+name+'-receipt.json'))
const ranking=await audit(capture)
assert(ranking)
const {scope,locks,records,accounts,txs,slots}=capture
const sig=tx=>tx.transaction.signatures[0]
const receipts={lock:sig(txs[0]),samples:txs.slice(1).map(sig),
  commits:capture.receipts.map(p=>sig(p.commit)),snapshots:capture.receipts.map(p=>sig(p.snapshot)),complete:true}
const room={...capture,ranking,receipts,expires:scope.deadline,
  packet:{crank:records[0].session,creators:records.map(r=>r.creator)}}
const t0=records[0].t0*1000
const origin='https://trace.test'
const browser=await engine.launch()
mkdirSync(dir,{recursive:true})
const failures=[]

// Project a read-only live prefix from the exact records audited above.
// The real final verification will decode both original raw accounts.
function liveRecords(n){
  return records.map(r=>({...r,status:n===6?'SCORED':'LOCKED',accepted:n}))
}
async function profile(seat,oneWay){
  const wallet=scope.wallets[seat],mobile=seat===1
  const [width,height,deviceScaleFactor]=layouts?
    mobile?(oneWay>100?[360,780,3]:[390,844,2.625]):(oneWay>100?[1280,800,1]:[1440,900,2]):
    mobile?[366,596,1.6]:[1512,757,1]
  const label=layouts?width+'x'+height+'@'+deviceScaleFactor:(oneWay>100?'slow':'regular')+'-'+(mobile?'phone':'laptop')
  const ctx=await browser.newContext({viewport:{width,height},
    hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',deviceScaleFactor})
  const p=await ctx.newPage()
  await watch(p)
  await watchTiming(p)
  if(layouts)await clipboard(p)
  p.on('pageerror',e=>failures.push(e.message))
  const shot=id=>p.screenshot({path:dir+'/'+label+'-'+id+'.png',scale:layouts?'device':'css'})
  const prefixes=[]
  let zero,opening=layouts
  const elapsed=()=>Date.now()-zero
  const now=()=>t0+elapsed()
  const count=delay=>Math.min(6,Math.max(0,1+Math.floor((elapsed()-delay)/4000)))
  await ctx.routeWebSocket('**/*',()=>{})
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if(url.origin===ER&&req.method()==='POST'){
      const {id,params}=req.postDataJSON()
      if(params[0]?.length!==2)return route.abort()
      assert.deepEqual(params[0],slots.map(s=>s.address))
      assert.equal(params[1].commitment,'finalized')
      assert(count(620)===6)
      await pause(oneWay*2)
      return route.fulfill({json:{id,result:{value:accounts}}})
    }
    if(url.origin!==origin)return route.abort()
    if(path==='/init')return route.fulfill({contentType:'text/html',body:'<!doctype html>'})
    if(path==='/api/history'){
      if(!layouts||prefixes.includes(6))return route.fulfill({json:[]})
      // Late history on a cold socket. Use only the original T0 and +4s
      // prices, publication times and posted slots from this signed pair.
      const r=records[0]
      await pause(Math.max(0,Math.max(t0+4620,r.published[1]*1000)-now()))
      const samples=[0,1].map(i=>({price:r.actual[i],time:r.published[i]*1000,
        publish:r.published[i],slot:r.postedSlots[i]}))
      return route.fulfill({json:[{assetId:r.assetId,samples}]})
    }
    if(path==='/api/duel'){
      const body=req.postDataJSON()
      assert.equal(body.id,scope.id)
      assert.equal(body.wallet,wallet)
      assert.equal(body.action,'state')
      await pause(oneWay+55)
      if(opening){
        opening=false
        const view=playerView({...room,phase:'sealed'},wallet)
        return route.fulfill({json:{...view,now:now()}})
      }
      const read=()=>{
        const n=count(820)
        const r=n===6?{...room,phase:'result'}:{...room,phase:'live',records:liveRecords(n)}
        return {r,n,view:playerView(r,wallet),verifiedAt:n?t0+(n-1)*4000+620:0}
      }
      let {r,n,view,verifiedAt}=body.after===6?await followResult(read(),async()=>{
        await pause(55)
        return read()
      },now):read()
      if(n<6&&body.after===n){
        const followed=await observeNext(r,body,async()=>{
          await pause(28)
          return {records:liveRecords(count(620))}
        },now)
        if(followed)({view,verifiedAt}=followed)
      }
      if(view.phase==='live'){
        assert(!view.result&&!view.slots&&!view.locks&&!view.receipts)
        assert(!JSON.stringify(view).includes(JSON.stringify(locks[1-seat].offsets)))
        assert.deepEqual(view.actual,records[0].actual.slice(0,view.actual.length))
        assert.deepEqual(view.published,records[0].published.slice(0,view.actual.length))
        assert(view.actual.length<=count(620))
        prefixes.push(view.actual.length)
      }
      const sent=now()
      await pause(oneWay)
      return route.fulfill({json:{...view,now:sent},headers:{'X-Trace-Verified-Ms':String(verifiedAt)}})
    }
    if(path==='/')return route.fulfill({path:root+'/index.html'})
    assert(/^\/(?:fonts\/)?[a-z0-9._-]+$/i.test(path))
    return route.fulfill({path:root+path})
  })
  // A local stand-in for an already authenticated session. The service
  // is intercepted, but both real prediction signatures are verified.
  await p.goto(origin+'/init')
  await p.evaluate(async address=>{
    const key=await crypto.subtle.generateKey('Ed25519',false,['sign','verify'])
    await new Promise((ok,fail)=>{
      const db=indexedDB.open('draw-tomorrow-devnet',1)
      db.onupgradeneeded=()=>db.result.createObjectStore('wallet')
      db.onsuccess=()=>{
        const tx=db.result.transaction('wallet','readwrite')
        tx.objectStore('wallet').put({address,key:key.privateKey},'owner')
        tx.oncomplete=()=>{db.result.close();ok()}
        tx.onerror=fail
      }
    })
  },wallet)
  return async start=>{
    zero=start
    await p.addInitScript(delta=>{
      const wall=Date.now.bind(Date)
      Date.now=()=>wall()+delta
    },t0-start)
    await p.goto(origin+'/duel.html#'+scope.id)
    if(layouts){
      await p.waitForSelector('body[data-phase=sealed]',{timeout:4000})
      assert.equal(await p.innerText('#matchTitle'),'Starting…')
      assert.equal(await p.textContent('#hint'),'')
    }
    await p.waitForSelector('body[data-phase=live]')
    if(layouts){
      await shot('opening')
      assert.equal(prefixes[0],0)
      assert.equal((await measure(p)).head,0,'Market head without an observation')
      assert(await p.locator('#opponentStatus').isHidden())
    }
    if(!before){
      await p.waitForSelector('#progressDots .pending',{timeout:8500})
      await shot('pending')
      await p.waitForSelector('#duelChart[data-checkpoint="1"]',{timeout:5000})
      await p.waitForTimeout(layouts?300:125)
      await shot('hit')
      await p.waitForSelector('#progressDots :nth-child(5).pending',{timeout:21000})
      assert.equal(await p.innerText('#hint'),'Verifying final checkpoint…')
      assert.notEqual(await p.innerText('#clockValue'),'0:00')
      await shot('final')
    }
    await p.waitForSelector('body[data-winner]',{timeout:32000})
    await p.waitForTimeout(280)
    await shot('verdict')
    const timings=await readTiming(p),f=await measure(p)
    const result={label,oneWay,room:scope.id,seat,prefixes,...timings,markers:f.markers,early:f.cyanEarly,runs:f.runs}
    writeFileSync(dir+'/'+label+'.json',JSON.stringify(result,null,2)+'\n')
    console.log(label,'crossing to paint',timings.points.map(row=>row.paint),
      'accept to paint',timings.points.map(row=>row.acceptToPaint),'cyan',timings.cyan,'sweep',timings.sweep)
    assert.equal(await p.getAttribute('body','data-winner'),ranking.winner===null?'draw':ranking.winner===seat?'you':'them')
    checkReveal(f)
    assert.deepEqual(f.markers,[1,2,3,4,5])
    if(!before){
      checkTiming(timings)
      if(layouts){
        assert.deepEqual(f.pills.map(a=>a.point),[1,2,3,4,5])
        assert(f.head>0,'Missing head with an observed price')
        assert.equal(await p.locator('#breakdown a,#runningLead,#verificationNote').count(),0)
        assert.equal(await p.locator('#meanErrors tbody tr').count(),1)
        assert.equal(await p.innerText('#rematch'),'New duel')
        assert.equal(await p.innerText('#shareDuel'),'Share')
      }
      for(const row of timings.points){
        assert(row.serverVerified>=620)
        assert(row.received>=610)
      }
      assert.equal(await p.innerText('#checks [aria-pressed=true] span'),'+'+4*compareCheckpoints(capture).focus+'s')
    }
    assert(await p.locator('#showProof').evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight&&r.height>=44&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
    if(mobile)await p.locator('#showProof').tap()
    else await p.locator('#showProof').press('Enter')
    await p.waitForSelector('#duelProof[open]')
    assert.equal(await p.locator('#proofBody details[open]').count(),0)
    assert.equal(await p.innerText('#proofBody summary'),'Raw round data')
    assert.equal(await p.locator('#proofBody a:visible').count(),17)
    assert.equal(await p.locator('#proofBody a').count(),17)
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await p.waitForTimeout(200)
    await shot('proof')
    const layout=await checkProofLayout(p,[slots[seat].id,slots[1-seat].id])
    writeFileSync(dir+'/'+label+'-ids.json',JSON.stringify(layout))
    if(layouts){
      const box=await p.locator('#duelChart').boundingBox()
      // WebKit snaps the two 1px borders to 0.75 CSS px at 2.625 DPR.
      // Match the native baseline; checkTiming also compares all phases.
      const baseline={1280:352,1440:360,360:302,390:engine===webkit?366.5:366}
      assert.equal(box.height,baseline[width])
      assert.deepEqual(f.anchor,[mobile?20:38,(box.height-12)/2],'First observed pin must be the T0 origin')
      assert(await p.locator('#duelProof').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      assert(await p.locator('#saveDuel').evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }))
      const top=await p.innerText('#proofBody')
      assert(top.includes('Individual scores verified on MagicBlock ER · Duel ranked off-chain'))
      const {margin}=ranking
      assert.equal(await p.innerText('.proof-margin strong'),(margin>0&&margin<.005?'<0.01':margin.toFixed(2))+' bps')
      assert(top.includes('Accuracy'))
      for(const r of records)assert(top.includes(String(r.score))&&top.includes((r.score/100).toFixed(2)+'%'))
      assert(!top.includes(scope.id)&&!top.includes(scope.wallets[seat]))
      await p.locator('#proofBody summary').press('Enter')
      const raw=await p.innerText('#proofBody details')
      assert(raw.includes(String(margin))&&raw.includes(ranking.denominator))
      assert(raw.includes(scope.id)&&scope.wallets.every(w=>raw.includes(w)))
      const r=records[0]
      for(const value of [r.lockPostedSlot,r.lockPrice,r.lockPublish,r.t0,...r.postedSlots,...r.slots,...r.actual,...r.published])
        assert(raw.includes(String(value)))
      assert(await p.locator('#duelProof').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      const saved=p.waitForEvent('download')
      await p.locator('#saveDuel').press('Enter')
      const proof=JSON.parse(readFileSync(await (await saved).path()))
      assert.deepEqual(proof.records,records)
      assert.deepEqual(proof.locks,locks)
      assert.deepEqual(proof.ranking,ranking)
      assert.deepEqual(proof.receipts,receipts)
      await p.keyboard.press('Escape')
      await p.waitForSelector('#duelProof',{state:'hidden'})
      await p.locator('#checks button').nth(1).focus()
      assert((await p.innerText('#pointSummary')).includes('Lead through +8s'))
      assert.equal((await p.innerText('#pointSummary')).includes('Error at +8s'),!mobile)
      if(mobile){
        const [you,opponent]=await p.locator('.checkpoint-error b').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().top))
        assert(Math.abs(you-opponent)<2)
        assert(await p.locator('#rematch').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
      }
      await p.locator('#duelChart').press('ArrowRight')
      assert((await p.innerText('#pointSummary')).includes('Lead through +12s'))
      assert.deepEqual(await p.locator('#duelChart').boundingBox(),box)
      await checkShare(p,dir,label,slots[seat])
      await p.locator('.solo-link').click()
      await p.waitForSelector('body[data-state=idle] #createDuel')
      assert.equal(p.url(),origin+'/')
    }
    await ctx.close()
    return result
  }
}
try{
  const jobs=await Promise.all([70,280].flatMap(ms=>[0,1].map(s=>profile(s,ms))))
  const start=Date.now()+1500
  const results=await Promise.allSettled(jobs.map(job=>job(start)))
  for(const r of results)if(r.status==='rejected')failures.push(String(r.reason))
  assert.deepEqual(failures,[])
}finally{await browser.close()}
