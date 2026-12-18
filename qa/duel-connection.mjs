// Replay an audited paired receipt in two completely offline browser profiles.
// The stub room restores the recorded seat locally. It never authenticates
// against a service. Binding, both lock signatures, raw accounts, scores,
// pinned observations, verdict and all rendering use the actual app bundle.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {checkReveal,measure,watch} from './duel-frames.mjs'
import {ER} from '../shared/protocol.mjs'
import {playerView} from '../duel/rooms.mjs'

const [receipt='qa/duel-evidence/release-qa-receipt.json',root='release/public',dir='build/qa-connection']=process.argv.slice(2)
const before=process.argv.includes('--before')
const engine=process.env.ENGINE==='webkit'?webkit:chromium
const input=JSON.parse(readFileSync(receipt))
const {scope,locks,records,accounts,txs}=input
const sig=tx=>tx.transaction.signatures[0]
const receipts={lock:sig(txs[0]),samples:txs.slice(1).map(sig),
  commits:input.receipts.map(p=>sig(p.commit)),snapshots:input.receipts.map(p=>sig(p.snapshot)),complete:true}
const room={...input,receipts,expires:scope.deadline}
const r=records[0],origin='https://trace.test'
mkdirSync(dir,{recursive:true})
const browser=await engine.launch()
async function exercise(seat,mode){
  const phone=seat===1,screen=phone?'phone':'desktop',label=screen+'-'+mode
  const viewport=phone?{width:393,height:660}:{width:1512,height:755}
  const ctx=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,serviceWorkers:'block'})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await watch(p)
  await p.addInitScript(t=>{
    const start=performance.now()
    Date.now=()=>Math.round(t+performance.now()-start)
    const proto=CanvasRenderingContext2D.prototype,arc=proto.arc
    const frames=window.review={heads:[],beam:[],sizes:[],overflow:[]}
    // This replay deliberately has no quote stream. The time beam should
    // still advance, without inventing a market head along the upper edge.
    const fill=proto.fillRect
    proto.fillRect=function(x,y,w,h){
      if(this.canvas.id==='duelChart'&&w===18&&document.body.dataset.phase==='live')
        frames.beam.push(x+9)
      return fill.call(this,x,y,w,h)
    }
    const fillText=proto.fillText
    proto.fillText=function(text,x,y,...args){
      if(this.canvas.id==='duelChart'&&/^[+-]\d+\.\d{2}$/.test(text)){
        const {a,d,e,f}=this.getTransform()
        if(e+a*x>0&&e+a*x<this.canvas.width&&f+d*y>0&&f+d*y<this.canvas.height&&
           !frames.overflow.includes(text))frames.overflow.push(text)
      }
      return fillText.call(this,text,x,y,...args)
    }
    proto.arc=function(x,y,r,...args){
      if(this.canvas.id==='duelChart'&&r===5.1&&document.body.dataset.phase==='live')
        frames.heads.push([performance.now(),x,y])
      return arc.call(this,x,y,r,...args)
    }
    function sizes(){
      const body=document.body
      if(body?.dataset.phase==='result'){
        const {height,top}=document.getElementById('duelChart').getBoundingClientRect()
        const state=[body.dataset.tracing?'trace':'verdict',height,top]
        if(String(frames.sizes.at(-1))!==String(state))frames.sizes.push(state)
      }
      requestAnimationFrame(sizes)
    }
    requestAnimationFrame(sizes)
  },(r.t0+17)*1000)
  const late=mode==='late'
  let result=late,failed=mode==='tampered',navigations=0,via=0,pairs=0,retries=0,reads=0
  await ctx.routeWebSocket('**/*',()=>{})
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname
    if(url.origin===ER&&req.method()==='POST'){
      const {id,params}=req.postDataJSON()
      if(params[0]?.length!==2)return route.abort()
      pairs++
      assert.deepEqual(params[0],room.slots.map(s=>s.address))
      assert.equal(params[1].commitment,'finalized')
      if(mode==='blocked')return // Deliberately never answer. The app must time out.
      const value=failed?[accounts[1],accounts[0]]:accounts
      return route.fulfill({json:{id,result:{value}}})
    }
    if(url.origin!==origin)return route.abort()
    if(path==='/init')return route.fulfill({contentType:'text/html',body:'<!doctype html>'})
    if(path==='/api/history')return route.fulfill({json:[]})
    if(path==='/api/duel'){
      const body=req.postDataJSON()
      assert.equal(body.id,scope.id)
      if(late){
        if(body.action==='receipts')retries++
        else {assert.equal(body.action,'state');reads++}
        const finishedAt=(r.t0+21)*1000
        const pending={lock:receipts.lock,samples:receipts.samples}
        const proof=retries<2?pending:retries===2?{...receipts,snapshots:receipts.snapshots.slice(1)}:receipts
        const view=playerView({...room,phase:'result',finishedAt,receipts:proof},scope.wallets[seat])
        return route.fulfill({json:{...view,now:finishedAt+(navigations===1?118_000:121_000)}})
      }
      assert.equal(body.action,'state')
      const view=playerView({...room,phase:result?'result':'live',records:result?records:[{...r,accepted:5}]},scope.wallets[seat])
      if(result&&body.witness){via++;view.witness=accounts}
      return route.fulfill({json:{...view,now:(r.t0+(result?20:17))*1000}})
    }
    if(path==='/duel.html')navigations++
    assert(/^\/(?:fonts\/)?[a-z0-9._-]+$/i.test(path))
    return route.fulfill({path:root+path})
  })
  await p.goto(origin+'/init')
  // Only for the in-memory, intercepted state endpoint above. There are
  // no recorded private keys. Both actual prediction signatures are kept.
  await p.evaluate(async address=>{
    const pair=await crypto.subtle.generateKey('Ed25519',false,['sign','verify'])
    await new Promise((ok,fail)=>{
      const db=indexedDB.open('draw-tomorrow-devnet',1)
      db.onupgradeneeded=()=>db.result.createObjectStore('wallet')
      db.onsuccess=()=>{
        const t=db.result.transaction('wallet','readwrite')
        t.objectStore('wallet').put({address,key:pair.privateKey},'owner')
        t.oncomplete=()=>{db.result.close();ok()}
        t.onerror=fail
      }
    })
  },scope.wallets[seat])
  await p.goto(origin+'/duel.html#'+scope.id)
  if(late){
    const retry=p.locator('#retryReceipts'),share=p.locator('#shareDuel')
    const pending=async()=>{
      await p.waitForSelector('#retryReceipts:enabled',{timeout:4500})
      assert(await share.isDisabled()&&await share.isHidden())
      assert(await p.locator('#rematch').isVisible())
      assert.equal(await p.locator('#duelShare').isVisible(),false)
    }
    await p.waitForSelector('body[data-winner] #shareDuel:disabled',{timeout:4500})
    assert.match(await share.innerText(),/Finalizing/)
    await pending()
    await p.reload()
    await pending()
    await p.setViewportSize({width:320,height:568})
    await p.locator('#checks button').last().tap()
    assert(await retry.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight))
    await p.waitForTimeout(2800)
    assert.deepEqual([reads,retries],[2,0],'Reopening must not restart the automatic worker')
    for(const count of [1,2,3]){
      failed=count===3 // Complete response but mismatched finalized accounts.
      await retry.tap()
      await pending()
      assert.equal(retries,count)
    }
    failed=false
    const previous=pairs
    await retry.tap()
    await p.waitForSelector('#shareDuel:enabled',{timeout:4500})
    assert.equal(pairs,previous+1,'Late receipts must revalidate both finalized records')
    assert(await retry.isHidden())
    assert.equal(await p.locator('#checks button').last().getAttribute('aria-pressed'),'true')
    assert(await share.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight))
    await share.tap()
    await p.waitForSelector('#duelShare[open]',{timeout:2500})
    assert.deepEqual(errors,[])
    console.log('Reopened at +121s, incomplete and mismatched receipts blocked, verified share restored')
    await ctx.close()
    return
  }
  await p.waitForSelector('body[data-phase=live]',{timeout:5000})
  assert.equal(await p.locator('#progressDots .received').count(),4)
  await p.waitForTimeout(1860)
  const shot=suffix=>p.screenshot({path:dir+'/'+label+'-'+suffix+'.png'})
  await shot('live')
  const movement=await p.evaluate(()=>{
    const {heads,beam}=window.review
    return {heads:heads.length,frames:beam.length,travel:beam.at(-1)-beam[0],unique:new Set(beam).size}
  })
  assert.equal((await measure(p)).markers.length,0,'Old checkpoints must not pulse on restore')
  await p.waitForTimeout(1100)
  result=true
  const started=Date.now()
  await p.waitForSelector('body[data-winner],#checkAgain',{timeout:30000})
  const elapsed=Date.now()-started
  await p.waitForTimeout(250)
  const review=await p.evaluate(()=>window.review.sizes)
  await shot('finish')
  const report={label,elapsed,movement,review,via,pairs}
  if(failed||before&&mode==='blocked'){
    assert(await p.locator('#checkAgain').isVisible())
    assert.equal(via,0,'A mismatched account cannot be treated as a network outage')
    assert(!await p.locator('body[data-winner]').count())
    failed=false
    await p.locator('#checkAgain').click()
    if(before){
      await p.waitForTimeout(800)
      await shot('retry')
      await p.waitForSelector('#checkAgain',{timeout:30000})
      assert.equal(navigations,2)
      report.retryElapsed=Date.now()-started-elapsed
    }else{
      await p.waitForSelector('body[data-winner]',{timeout:5000})
      assert.equal(navigations,1,'Retry must retain the room and avoid a page reload')
    }
  }
  if(!(before&&mode==='blocked')){
    const f=await measure(p)
    checkReveal(f)
    report.reveal=f.revealMs
    assert.deepEqual(f.markers,[5])
    assert.equal(await p.getAttribute('body','data-winner'),room.ranking.winner===null?'draw':room.ranking.winner===seat?'you':'them')
    await p.locator('#showProof').click()
    assert.equal(await p.locator('#proofBody a').count(),17)
    await p.locator('#proofBody summary').click()
    assert((await p.innerText('#proofBody')).includes(String(r.lockPublish)))
    await p.locator('#hideProof').click()
    if(!before){
      if(mode==='blocked'){assert.equal(via,1);assert(elapsed<5000)}
      if(mode!=='tampered')assert.equal(new Set(review.map(a=>String(a.slice(1)))).size,1,'Chart moved during reveal')
      assert.equal(movement.heads,0)
      assert(movement.unique>movement.frames*.7&&movement.travel>(viewport.width-120)*.07)
      const moves=r.actual.map(v=>(v-r.actual[0])/r.actual[0]*10000)
      const outside=moves.filter(v=>Math.abs(v)>13.5)
      if(outside.length){
        const signed=(v,n)=>(v>0?'+':'')+v.toFixed(n)
        const labels=await p.evaluate(()=>window.review.overflow)
        for(const v of outside)assert(labels.includes(signed(v,2)),'Missing off-scale checkpoint')
        const index=moves.indexOf(outside.at(-2)??outside[0])
        for(const [w,h] of phone?[[393,660],[320,568]]:[[1512,755]]){
          await p.setViewportSize({width:w,height:h})
          await p.locator('#checks button').nth(0).click()
          const box=await p.locator('#duelChart').boundingBox()
          await p.locator('#checks button').nth(index-1).click()
          await p.waitForTimeout(300)
          assert((await p.textContent('#pointSummary')).includes(signed(moves[index],2)))
          await shot('selected-'+w)
          assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
          assert.deepEqual(await p.locator('#duelChart').boundingBox(),box,'Summary changed plot size')
        }
      }
      await p.reload()
      await p.waitForSelector('body[data-winner]',{timeout:5000})
      assert.equal((await measure(p)).revealMs,0)
    }
  }
  assert.deepEqual(errors,[])
  console.log(JSON.stringify(report))
  writeFileSync(dir+'/'+label+'.json',JSON.stringify(report,null,2)+'\n')
  await ctx.close()
}
try{
  await Promise.all([exercise(0,'blocked'),exercise(1,'direct'),...before?[]:[exercise(0,'tampered'),exercise(1,'late')]])
}finally{await browser.close()}
