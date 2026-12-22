// Local-only browser replays of captured ER progress logs and final accounts.
// Replace the boot sequence in memory. All external traffic and signing are
// disabled, and no replay code is shipped in dist or release.
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium,devices,webkit} from 'playwright'
import {decode,ER,CLOCK} from '../shared/protocol.mjs'
import {market} from '../shared/markets.mjs'
import {trajectory} from '../shared/scoring.mjs'
import {viewports as cases} from './viewports.mjs'
const engine=process.env.ENGINE||'chromium'
const root=process.env.QA_URL||'http://127.0.0.1:4317/'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const path='build/'+(process.env.MATRIX||'local')+'/checkpoints/'+engine
const only=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const cadence=process.argv.includes('--cadence')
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
const btc=captured(192,JSON.parse(readFileSync('qa/t0-evidence/receipts/verified.json')).entries)
assert.equal(btc.record.formula,3)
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
  window.play=({slot,record,scores},realtime=false)=>{
    if(player.game)reset()
    const {id,t0}=record
    guest=owner={name:'Device wallet',address:record.owner,device:true,sign:()=>{throw Error('No signatures in replay')}}
    walletLabel()
    selectMarket(record.assetId)
    if(record.formula===3){chart.center=record.center;chart.originTime=record.lockedAt*1000}
    const game=player.game={slot,record,signatures:{},observed:record.roundMs}
    const stats=[]
    clock=5000
    base=t0*1000-clock
    function commit(n){
      game.record=n===5?record:{...record,accepted:n+1,status:'LOCKED',score:scores[n]??65535,grade:'',committed:0}
      game.confirming=n===5
      update(game)
    }
    function step(ms,n){
      clock=5000+ms
      if(n!==undefined)commit(n)
      window.paint={}
      frame(clock)
      const accuracy=$('accuracy')
      const result=$('resultScore'),grade=$('grade')
      return {...window.paint,proof:$('proof').textContent,text:accuracy?.textContent,tier:accuracy?.dataset.rank,
        color:accuracy&&getComputedStyle(accuracy).color,verified:accuracy?.dataset.verified,
        hits:document.querySelectorAll('#segments .hit').length,
        glow:document.querySelector('.tickset')?.getAnimations().some(a=>a.effect.getTiming().duration===220),
        result:result?.textContent,ink:result&&getComputedStyle(result).color,stamp:grade&&getComputedStyle(grade).visibility}
    }
    if(realtime)return new Promise(resolve=>{
      let start,next=-1
      step(0,-1)
      const sample=ms=>{
        start??=ms
        const time=ms-start
        const n=next<5&&time>=(next+1)*4000+700?++next:undefined
        const {head,sheen,sonar,hits,pill}=step(time,n)
        stats.push([time,head,!!sheen,hits,sonar?.r,pill?.s])
        if(time<21000)requestAnimationFrame(sample)
        else{clock=0;resolve(stats)}
      }
      requestAnimationFrame(sample)
    })
    const launch=[step(0,-1),step(350),step(699),step(700,0)]
    for(let i=1;i<=5;i++){
      const target=i*4000
      stats.push({early:step(target-251),approach:step(target-125),before:step(target-1),
        contact:step(target),cross:step(target+80),end:step(target+160),wait:step(target+699),
        commit:step(target+700,i),pop:step(target+770),rest:step(target+840),settled:step(target+880),fade:step(target+920)})
    }
    const held=step(23700)
    game.confirming=false
    update(game)
    const reveal=[held,step(23700),step(23810),step(23919),step(23920),step(27000)]
    clock=0
    window.shown=nativeNow()
    $('share').click()
    return {hits:stats,reveal,launch}
  }
`
const entry=source.replace(/void init\(\)\.catch\(fail\)[\s\S]*$/,'').replace('requestAnimationFrame(frame)','')+fixture
const bundle=await build({stdin:{contents:entry,resolveDir:'web',loader:'ts'},bundle:true,format:'esm',target:['safari17','chrome116'],loader:{'.svg':'base64'},write:false})
function instrument(){
  const nativeNow=performance.now.bind(performance)
  const c=CanvasRenderingContext2D.prototype,arc=c.arc,write=c.fillText,stroke=c.stroke
  let circle
  c.stroke=function(...args){
    if(this.canvas.id==='chart'&&window.paint){
      const paint=window.paint,ink=String(this.strokeStyle).toLowerCase()
      if(Math.abs(this.lineWidth-1.35)<.001&&this.strokeStyle instanceof CanvasGradient)paint.sheen=true
      if(this.lineWidth===1&&ink==='#f8fafc'&&this.getLineDash().length)paint.bright=this.globalAlpha
      if(Math.abs(this.lineWidth-2.2)<.001)paint.tether=ink
      if(circle&&!paint.sonar&&circle.r>=4&&circle.r<=23&&ink===paint.tether)paint.sonar=circle
    }
    circle=undefined
    return stroke.apply(this,args)
  }
  c.arc=function(x,y,r,...args){
    if(this.canvas.id==='chart'&&window.paint){
      if(r===5.5)window.paint.head=x
      circle={x,y,r}
      if(r===3.35)window.paint.verifiedDot=x
    }
    return arc.call(this,x,y,r,...args)
  }
  c.fillText=function(s,x,y,...args){
    if(this.canvas.id==='chart'&&window.paint){
      if(/^[+-]?<?\d+\.\d{2} bps$/.test(s)){
        const rect=this.canvas.getBoundingClientRect()
        window.paint.pill={s,x,y,ink:this.fillStyle.toLowerCase(),alpha:this.globalAlpha,scale:this.getTransform().a/(this.canvas.width/rect.width),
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
  if(typeof ClipboardItem==='undefined')window.ClipboardItem=class{types=['image/png']}
  Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async tx=>{window.copied=tx},
    write:async([item])=>{window.imageTypes=[...item.types]}
  }})
  // WebKit can advertise file sharing even in a headless Mac process.
  // Model an unsupported WebView here. The other cases run in clipboard.mjs.
  Object.defineProperty(navigator,'canShare',{value:()=>false})
  new MutationObserver(()=>{
    const card=document.querySelector('#card[data-proof]')
    if(window.shown&&(card&&document.querySelector('#copyImage:enabled')||document.getElementById('retryCard'))){
      window.prepared=nativeNow()-window.shown
      window.shown=0
    }
    const tx=document.querySelector('[data-panel="sent"] .copy-tx')
    if(tx?.dataset.copied!==undefined&&!window.copyMark)window.copyMark=nativeNow()
    if(tx&&window.copyMark&&tx.textContent==='Copy TX'&&!window.copyDuration)window.copyDuration=nativeNow()-window.copyMark
    const image=document.getElementById('copyImage')
    if(image?.hasAttribute('data-copied'))window.imageMark||=nativeNow()
    if(image&&window.imageMark&&image.textContent==='Copy image')window.imageDuration||=nativeNow()-window.imageMark
    if(document.querySelector('#toast:not([hidden])'))window.toastShown=true
  }).observe(document,{subtree:true,childList:true,attributes:true})
}
const pass=[]
const browser=await (engine==='webkit'?webkit:chromium).launch()
try{
  for(const [width,height] of cases){
    const size=width+'x'+height
    if(only.length&&!only.includes(size))continue
    const mobile=width<=768,dir=path+'/'+size
    mkdirSync(dir,{recursive:true})
    const row={size,errors:[],cards:[]}
    pass.push(row)
    // Touch emulation alone leaves Chromium with a desktop user agent.
    const userAgent=mobile&&engine==='chromium'?devices['Pixel 7'].userAgent:undefined
    const p=await browser.newPage({viewport:{width,height},userAgent,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
    p.setDefaultTimeout(7500)
    p.on('console',m=>{if(m.type()==='error')row.errors.push([m.text().slice(0,160),m.location()])})
    p.on('pageerror',e=>row.errors.push(e.message+' '+e.stack?.slice(0,380)))
    await p.addInitScript(instrument)
    await p.route('**/*',r=>{
      const req=r.request()
      if(req.url()===root+'api/history?asset=all')return r.fulfill({json:[]})
      // The replay replaces app boot, including its initial quote request.
      if(req.method()==='POST'&&req.url()===new URL(ER).href){
        const {id,method,params}=req.postDataJSON()
        if(method==='getMultipleAccounts'&&params[0].at(-1)===CLOCK)
          return r.fulfill({json:{id,result:{value:[]}}})
      }
      if(req.method()==='GET'&&req.url().startsWith('blob:'+root))return r.continue()
      if(!req.url().startsWith(root)||req.method()!=='GET'){
        row.errors.push('unexpected traffic '+req.method()+' '+new URL(req.url()).protocol)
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
      if(cadence){
        const frames=await p.evaluate(data=>window.play(data,true),btc)
        const gaps=frames.slice(1).map(([time],j)=>time-frames[j][0]).sort((a,b)=>a-b)
        const heads=frames.filter(([t])=>t<=20200)
        const hz=(frames.length-1)*1000/frames.at(-1)[0]
        const crossings=Array.from({length:5},(_,i)=>{
          const target=(i+1)*4000
          const shine=frames.filter(([ms,,lit])=>lit&&ms>=target&&ms<target+160)
          const ring=frames.filter(([ms,,,hits,r])=>hits===i+1&&r&&ms>=target+700&&ms<target+950)
          return {shine:shine.length,ring:ring.length,delta:ring[0]?.[5]}
        })
        const stalls=heads.slice(1).filter(([,x],i)=>!(x>heads[i][1])).length
        row.cadence={hz,p95:gaps[Math.floor(gaps.length*.95)],max:gaps.at(-1),heads:heads.length,stalls,crossings}
        assert(stalls===0&&hz>=55&&crossings.every(c=>c.shine>=7&&c.ring>=9),JSON.stringify(row.cadence))
        writeFileSync(dir+'/timing.json',JSON.stringify(frames))
      }
      for(const data of [btc,...records]){
        const symbol=market(data.record.assetId).ticker
        const {hits,reveal,launch}=await p.evaluate(data=>window.play(data),data)
        await p.locator('#card[data-proof]').waitFor()
        const card=await p.evaluate(()=>({ms:window.prepared,buttons:document.querySelectorAll('#content button:enabled').length,...document.querySelector('#card').dataset}))
        row.cards.push({symbol,id:data.record.id,card,hits,reveal,launch})
        assert(launch.every(value=>value.proof==='Round proof'))
        assert.equal(await p.locator('#proof').textContent(),'Verified on MagicBlock ER')
        assert(launch.every((value,i)=>!i||value.head>launch[i-1].head),'Time cursor stalled waiting for T0')
        assert(card.ms<400&&card.buttons===3&&card.asset===symbol&&card.proof===data.account,JSON.stringify(card))
        assert(!reveal[0].result&&reveal[0].hits===5,'Result visible before finalized read')
        const target=(data.record.score/100).toFixed(2)+'%'
        assert(reveal.slice(1).every(f=>f.result===target&&f.stamp==='visible'),'Final score changed after reveal')
        assert(reveal.slice(1).every(f=>f.ink===reveal[4].ink&&f.ink!=='rgb(248, 250, 252)'))
        const {deltas}=trajectory(data.record)
        for(const [j,h] of hits.entries()){
          const i=j+1,grid=h.contact['+'+i*4+'s']
          assert(h.before.head<grid&&!h.early.bright&&h.before.bright>h.approach.bright&&h.approach.bright>0)
          assert.equal(h.contact.head,grid)
          assert(h.contact.sheen&&h.cross.sheen&&!h.end.sheen&&!h.before.sheen)
          assert(h.cross.head>grid&&h.end.head>h.cross.head)
          if(i<5)assert(h.wait.head>h.end.head&&h.commit.head>h.wait.head&&h.pop.head>h.commit.head)
          else assert(!h.wait.head)
          assert.equal(h.wait.hits,j)
          assert.equal(h.commit.hits,i)
          assert(h.commit.glow)
          assert.equal(h.commit.verifiedDot,grid)
          const d=Math.abs(deltas[j]),ink=d<=3?'#c8ff2e':d<=6?'#3bf4c5':d<=9?'#f59e0b':'#ff4d6d'
          assert.equal(h.commit.tether,ink)
          assert.equal(h.commit.pill.ink,ink)
          assert.equal(h.commit.sonar.x,grid)
          assert(h.commit.sonar.r===4&&h.pop.sonar.r>20&&h.settled.sonar.r<=23&&!h.fade.sonar)
          assert(!h.wait.tether&&h.settled.tether&&!h.fade.tether)
          const rounded=d.toFixed(2),sign=deltas[j]>0?'+':deltas[j]<0?'-':''
          assert.equal(h.commit.pill.s,sign+(d&&rounded==='0.00'?'<0.01':rounded)+' bps')
          assert.equal(h.settled.text,(data.scores[i]/100).toFixed(2)+'%')
          if(i===5)assert.equal(h.commit.text,target,'fifth hit must already show the Result score')
          if(!j){
            assert.equal(h.wait.text,'—')
            assert.equal(h.commit.text,'0.00%')
            assert.equal(h.settled.text,h.commit.verified)
            assert.notEqual(h.commit.color,'rgb(248, 250, 252)')
          }
          assert.equal(h.commit.pill.alpha,1)
          assert(Math.abs(h.commit.pill.scale-.78)<.003)
          assert(h.pop.pill.scale>1)
          assert(Math.abs(h.rest.pill.scale-1)<.003)
          assert(h.commit.pill.y>55)
        }
        await p.evaluate(url=>window.deliver(url),data.score)
        await p.waitForFunction(url=>document.querySelector('#card')?.dataset.proof===url,data.score)
        const image=data.record.formula===3?'BTC-v3':symbol
        await shot(image)
        if(data===btc){
          await tap('#copyImage')
          await p.locator('#copyImage[data-copied] svg').waitFor()
          assert.equal(await p.locator('#copyImage').innerText(),'Copied')
          assert.equal(await p.locator('#copyNote:visible,#toast:visible').count(),0)
          assert.deepEqual(await p.evaluate(()=>window.imageTypes),['image/png'])
          await p.waitForFunction(()=>window.imageDuration)
          row.imageReset=await p.evaluate(()=>window.imageDuration)
          assert(row.imageReset>=1990&&row.imageReset<2150)
        }
        if(mobile){
          await tap('#download')
          await p.locator('#savePreview').waitFor()
          assert.equal(await p.locator('#copyNote').textContent(),'Long-press card to save PNG')
          await shot(image+'-save')
        }else if(size==='1280x800'){
          const downloaded=p.waitForEvent('download')
          await tap('#download')
          await (await downloaded).saveAs(dir+'/TRACE-'+image+'.png')
        }
        await close()
        if(symbol==='SOL'||data===btc){
          await tap('#proof')
          const raw=p.locator('#rawRound')
          await raw.waitFor()
          assert.equal(await raw.evaluate(el=>el.open),false)
          assert(!/publish ts/i.test(await p.innerText('#content')))
          const actual=await p.locator('#content table tbody tr:first-child td:last-child').innerText()
          assert.equal(actual,(data.record.actual[0]/1e8).toFixed(symbol==='SOL'?4:2))
          await shot(symbol+'-proof')
          await tap('#rawRound summary')
          const values=await raw.innerText()
          for(const [i,price] of data.record.actual.entries()){
            assert(values.includes((price/1e8).toFixed(8)))
            assert(values.includes(String(data.record.published[i])))
          }
          await raw.evaluate(el=>el.scrollIntoView({block:'start'}))
          await shot(symbol+'-raw')
          await close()
        }
      }
      // Real +14.2 and -16.2 bps deltas at the chart's right edge. Deliver
      // the score signature while the first PNG is still being encoded.
      row.extremes=[]
      for(const data of extremes){
        const pill=await p.evaluate(data=>{
          window.inFlight=data.score
          return window.play(data).hits.at(-1).commit.pill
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
      assert(await p.locator('#review').isDisabled())
      await p.locator('#destination').fill('bad address')
      await tap('#review')
      await p.locator('#modalError').waitFor()
      assert.equal(await p.locator('#confirm').count(),0)
      await p.locator('#destination').fill(records[0].record.owner)
      await tap('#review')
      await shot('transfer-review')
      await tap('#back')
      assert.equal(await p.locator('#destination').inputValue(),records[0].record.owner)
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
      assert.equal(await p.evaluate(()=>!!window.toastShown),false)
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
