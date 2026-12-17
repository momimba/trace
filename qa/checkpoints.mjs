// Local-only browser replays of captured ER progress logs and final accounts.
// Replace the boot sequence in memory. All external traffic and signing are
// disabled, and no replay code is shipped in dist or release.
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright'
import {decode} from '../shared/protocol.mjs'
import {market} from '../shared/markets.mjs'
const engine=process.env.ENGINE||'chromium'
const root=process.env.QA_URL||'http://127.0.0.1:4317/'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const path='build/'+(process.env.MATRIX||'local')+'/checkpoints/'+engine
const cases=[[390,844],[360,780],[390,720],[1280,800],[1440,900]]
const only=process.argv.slice(2)
const {entries}=JSON.parse(readFileSync('qa/finish-evidence/receipts/verified.json'))
function captured(id,collection=entries){
  const {slot,primary,er,txs}=collection.find(v=>v.slot.id===id)
  const record=decode(er.value,id)
  const progress=txs.flatMap(({meta:{logMessages:logs}})=>logs.flatMap((s,i)=>
    s.includes('PROGRESS |')?[Number(logs[i+1].split(', ')[3])]:[]))
  assert.equal(progress.length,4)
  return {slot,record,scores:[65535,...progress,record.score],account:primary.account,score:primary.score}
}
const records=[164,165,163,166].map(id=>captured(id))
const extremes=[captured(162),captured(111,JSON.parse(readFileSync('qa/polish-evidence/receipts/verified.json')).entries)]
const transfer=entries.find(e=>e.slot.id===166).txs.find(t=>t.meta.logMessages.some(x=>x.includes('TRANSFER |'))).transaction.signatures[0]
const source=readFileSync('web/app.ts','utf8')
const fixture=`
  const nativeNow=performance.now.bind(performance)
  let clock=0,base=0
  Object.defineProperty(performance,'now',{value:()=>clock||nativeNow()})
  feed.now=()=>base+clock
  player.prepare=()=>{}
  player.receipts=()=>new Promise(()=>{})
  player.commit=async()=>{}
  board.refresh=async()=>{}
  window.mockTransfer=signature=>{player.transfer=async()=>signature}
  window.deliver=tx=>{
    player.game.signatures.score=new URL(tx).pathname.split('/').pop()
    update(player.game)
  }
  window.play=({slot,record,scores})=>{
    if(player.game)reset()
    const {id,t0}=record
    guest=owner={name:'Device wallet',address:record.owner,device:true,sign:()=>{throw Error('No signatures in replay')}}
    walletLabel()
    selectMarket(record.assetId)
    const game=player.game={slot,record,signatures:{},observed:record.roundMs}
    const stats=[]
    clock=5000
    base=t0*1000-clock
    function commit(n){
      game.record=n===5?record:{...record,accepted:n+1,status:'LOCKED',score:scores[n],grade:'',committed:0}
      update(game)
    }
    function step(ms,n){
      clock=5000+ms
      if(n!==undefined)commit(n)
      window.paint={}
      frame(clock)
      const accuracy=$('accuracy')
      return {...window.paint,text:accuracy?.textContent,tier:accuracy?.dataset.rank,
        color:accuracy&&getComputedStyle(accuracy).color,verified:accuracy?.dataset.verified,
        hits:document.querySelectorAll('#segments .hit').length,sparks:document.querySelectorAll('#segments .flash .spark').length}
    }
    step(0,0)
    for(let i=1;i<=5;i++){
      const target=i*4000
      stats.push({before:step(target-1),contact:step(target),wait:step(target+699),
        commit:step(target+700,i),pop:step(target+820),settled:step(target+880)})
    }
    step(21066)
    clock=0
    window.shown=nativeNow()
    $('share').click()
    return stats
  }
`
const entry=source.replace(/void init\(\)\.catch\(fail\)[\s\S]*$/,'').replace('requestAnimationFrame(frame)','')+fixture
const bundle=await build({stdin:{contents:entry,resolveDir:'web',loader:'ts'},bundle:true,format:'esm',target:['safari17','chrome116'],loader:{'.svg':'base64'},write:false})
function instrument(){
  const nativeNow=performance.now.bind(performance)
  const c=CanvasRenderingContext2D.prototype,arc=c.arc,write=c.fillText
  c.arc=function(x,y,r,...args){
    if(this.canvas.id==='chart'&&window.paint){
      if(r===5.5)window.paint.head=x
      if(r===8)window.paint.contact=x
      if(r===3.35)window.paint.verifiedDot=x
    }
    return arc.call(this,x,y,r,...args)
  }
  c.fillText=function(s,x,y,...args){
    if(this.canvas.id==='chart'&&window.paint){
      if(/^[+-]?\d+\.\d bps$/.test(s)){
        const rect=this.canvas.getBoundingClientRect()
        window.paint.pill={s,x,y,alpha:this.globalAlpha,scale:this.getTransform().a/(this.canvas.width/rect.width),
          half:this.measureText(s).width/2+9,width:rect.width,height:rect.height}
      }
      if(/^\+\d+s$/.test(s))window.paint[s]=x
    }
    return write.call(this,s,x,y,...args)
  }
  const real=HTMLCanvasElement.prototype.toBlob
  window.attempts=[]
  window.addEventListener('click',e=>{if(e.target.id==='retryCard')window.attempts.push('retry')},true)
  HTMLCanvasElement.prototype.toBlob=function(cb,type){
    window.attempts.push(window.stall||'encode')
    if(window.stall==='png')return
    if(window.stall==='fail')return cb(null)
    if(window.inFlight){
      const tx=window.inFlight
      window.inFlight=''
      window.deliver(tx)
    }
    const start=nativeNow()
    return real.call(this,blob=>{
      window.attempts.push(Math.round(nativeNow()-start))
      cb(blob)
    },type)
  }
  // Old implementations also stalled here on mobile.
  HTMLImageElement.prototype.decode=()=>new Promise(()=>{})
  document.fonts.check=()=>false
  document.fonts.load=()=>new Promise(()=>{})
  Object.defineProperty(document.fonts,'ready',{get:()=>new Promise(()=>{})})
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async tx=>{window.copied=tx}}})
  new MutationObserver(()=>{
    const card=document.querySelector('#card[data-proof]')
    if(window.shown&&(card&&document.querySelector('#copyImage:enabled')||document.getElementById('retryCard'))){
      window.prepared=nativeNow()-window.shown
      window.shown=0
    }
    const tx=document.querySelector('[data-panel="sent"] .copy-tx')
    if(tx?.dataset.copied!==undefined&&!window.copyMark)window.copyMark=nativeNow()
    if(tx&&window.copyMark&&tx.textContent==='Copy TX'&&!window.copyDuration)window.copyDuration=nativeNow()-window.copyMark
  }).observe(document,{subtree:true,childList:true,attributes:true})
}
const pass=[]
const browser=await (engine==='webkit'?webkit:chromium).launch()
try{
  for(const [width,height] of cases){
    const size=width+'x'+height
    if(only.length&&!only.includes(size))continue
    const mobile=width<640,dir=path+'/'+size
    mkdirSync(dir,{recursive:true})
    const row={size,errors:[],cards:[]}
    pass.push(row)
    const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
    p.setDefaultTimeout(7500)
    p.on('console',m=>{if(m.type()==='error')row.errors.push([m.text().slice(0,160),m.location()])})
    p.on('pageerror',e=>row.errors.push(e.message+' '+e.stack?.slice(0,380)))
    await p.addInitScript(instrument)
    await p.route('**/*',r=>{
      const req=r.request()
      if(!req.url().startsWith(root)||req.method()!=='GET'){
        row.errors.push('unexpected traffic')
        return r.abort()
      }
      return req.url()===root+'app.js'?r.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text}):r.continue()
    })
    const tap=selector=>mobile?p.locator(selector).tap():p.locator(selector).click()
    const closed=()=>p.locator('dialog').waitFor({state:'detached'})
    const close=async()=>{await tap('#close');await closed()}
    const shot=async label=>{
      await p.waitForTimeout(170)
      await p.screenshot({path:dir+'/'+label+'.png',scale:'css'})
      assert.deepEqual(await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,
        document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth]),[0,0])
    }
    try{
      await p.goto(root)
      await p.waitForFunction(()=>window.play)
      for(const data of records){
        const symbol=market(data.record.assetId).ticker
        const hits=await p.evaluate(data=>window.play(data),data)
        await p.locator('#card[data-proof]').waitFor()
        const card=await p.evaluate(()=>({ms:window.prepared,buttons:document.querySelectorAll('#content button:enabled').length,...document.querySelector('#card').dataset}))
        row.cards.push({symbol,card,hits})
        assert(card.ms<400&&card.buttons===3&&card.asset===symbol&&card.proof===data.account,JSON.stringify(card))
        for(const [j,h] of hits.entries()){
          const i=j+1,grid=h.contact['+'+i*4+'s']
          assert(h.before.head<grid&&!h.before.contact)
          assert.equal(h.contact.head,grid)
          assert.equal(h.contact.contact,grid)
          assert.equal(h.wait.head,grid)
          assert.equal(h.wait.hits,j)
          assert.equal(h.commit.hits,i)
          assert.equal(h.commit.sparks,10)
          assert.equal(h.commit.verifiedDot,grid)
          if(i<5)assert.equal(h.commit.head,grid)
          assert.equal(h.settled.text,(data.scores[i]/100).toFixed(2)+'%')
          if(!j){
            assert.equal(h.wait.text,'—')
            assert.equal(h.commit.text,h.commit.verified)
            assert.notEqual(h.commit.color,'rgb(248, 250, 252)')
          }
          assert.equal(h.commit.pill.alpha,1)
          assert(Math.abs(h.commit.pill.scale-.92)<.003)
          assert(Math.abs(h.pop.pill.scale-1)<.003)
          assert(h.commit.pill.y>55)
        }
        await p.evaluate(url=>window.deliver(url),data.score)
        await p.waitForFunction(url=>document.querySelector('#card')?.dataset.proof===url,data.score)
        await shot(symbol)
        if(size==='390x720'){
          const downloaded=p.waitForEvent('download')
          await tap('#download')
          await (await downloaded).saveAs(dir+'/TRACE-'+symbol+'.png')
        }
        await close()
      }
      // Real +14.2 and -16.2 bps deltas at the chart's right edge. Deliver
      // the score signature while the first PNG is still being encoded.
      row.extremes=[]
      for(const data of extremes){
        const pill=await p.evaluate(data=>{
          window.inFlight=data.score
          return window.play(data).at(-1).commit.pill
        },data)
        assert(Math.abs(parseFloat(pill.s))>=14)
        assert(pill.x-pill.half>0&&pill.x+pill.half<pill.width&&pill.y>55&&pill.y+12<pill.height-39)
        await p.waitForFunction(url=>document.querySelector('#card')?.dataset.proof===url,data.score)
        assert.equal(await p.locator('#content button:enabled').count(),3)
        row.extremes.push(pill)
        await close()
      }
      for(const mode of ['fail','png']){
        await p.evaluate(stall=>{window.stall=stall;window.shown=performance.now();document.getElementById('share').click()},mode)
        await p.locator('#retryCard:enabled').waitFor()
        row[mode]=await p.evaluate(()=>window.prepared)
        assert(row[mode]<400)
        // The native encoder remains broken through the retry.
        await tap('#retryCard')
        await p.locator('#copyImage:enabled').waitFor()
        await p.evaluate(()=>window.stall='')
        await close()
      }
      // Return to the recorded HYPE round whose transfer is replayed.
      await p.evaluate(data=>window.play(data),records.at(-1))
      await p.locator('#copyImage:enabled').waitFor()
      await close()
      await p.evaluate(tx=>window.mockTransfer(tx),transfer)
      await tap('#transfer')
      await shot('transfer-form')
      await p.locator('#destination').fill(records[0].record.owner)
      await tap('#review')
      await tap('#confirm')
      await p.locator('[data-panel="sent"] .copy-tx').waitFor()
      await tap('.copy-tx')
      await p.locator('.copy-tx[data-copied]').waitFor()
      await shot('copied')
      assert.equal(await p.locator('.copy-tx').innerText(),'Copied')
      assert.equal(await p.locator('#toast:visible,#copyNote:visible').count(),0)
      assert.equal(await p.evaluate(()=>window.copied),transfer)
      await p.waitForFunction(()=>window.copyDuration)
      row.reset=await p.evaluate(()=>window.copyDuration)
      assert(row.reset>=1990&&row.reset<2150)
      await tap('#done')
      await closed()
      assert.deepEqual(row.errors,[])
      row.pass=true
      console.log(engine,size,'PASS',row.cards.map(c=>c.symbol+' '+c.card.ms.toFixed(1)+'ms').join(', '),'retry',row.png,'copy',row.reset)
    }catch(e){
      row.failure=e.stack?.slice(0,720)
      row.attempts=await p.evaluate(()=>window.attempts)
      console.error(engine,size,'FAIL',row.failure,row.errors)
      await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
      process.exitCode=1
    }finally{
      writeFileSync(path+'/checks.json',JSON.stringify(pass,null,2)+'\n')
      await p.close()
    }
  }
}finally{await browser.close()}
