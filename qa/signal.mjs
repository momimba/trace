// Local, isolated browser checks. All quote and receipt bytes are recorded
// devnet data. Only local GETs and an intercepted X draft are allowed.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {ER,PROGRAM,point} from '../shared/protocol.mjs'
import {MARKETS,dollars} from '../shared/markets.mjs'
import capture from '../tests/eu-v3.json' with {type:'json'}
import receipts from './t0-evidence/receipts/verified.json' with {type:'json'}
import {replayPool} from './replay-pool.mjs'
import {viewports} from './viewports.mjs'

const root=process.env.QA_URL||'http://127.0.0.1:4317/'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const engine=process.env.ENGINE||'chromium'
const out='build/'+(process.env.MATRIX||'local')+'/signal/'+engine
const selected=process.argv.slice(2)
const relic=receipts.entries.find(e=>e.slot.id===192)
const accounts=replayPool()
accounts[relic.slot.address]=relic.er.value
const batches=capture.rows.map(row=>({
  time:Number(Buffer.from(row.clock,'base64').readBigInt64LE(32))*1000,
  feeds:row.feeds.map(raw=>({owner:capture.owner,data:[raw,'base64']})),clock:{data:[row.clock,'base64']}
}))
const history=MARKETS.map(({id:assetId},i)=>({assetId,samples:batches.map((batch,k)=>({
  price:point(batch.feeds[i],assetId).price,slot:k+1,time:batch.time-24000
}))}))
const price=(index,id)=>{
  const raw=batches[index].feeds[MARKETS.findIndex(a=>a.id===id)]
  return '$'+dollars(point(raw,id).price,id).toFixed(id===2?2:4)
}

function mock({er,feeds,accounts,batches,relic}){
  const q=window.audit={index:0,delivery:0,delay:0,posts:[],copies:[],done:[],unexpected:[],recovery:[]}
  Date.now=()=>batches[q.index].time
  const receipts=new Promise(resolve=>q.receipts=resolve)
  const pending=new Promise(resolve=>q.copied=resolve)
  const hold=location.search==='?early=1'?new Promise(resolve=>q.allowTick=resolve):null
  window.addEventListener('pointerdown',e=>{
    if(hold)q.firstInput={kind:e.pointerType,ms:performance.now()-window.entrance.start,hit:e.target.id}
  },{once:true,capture:true})
  window.WebSocket=class{static OPEN=1;static CONNECTING=0;readyState=0;close(){this.readyState=3}}
  const native=window.fetch
  window.fetch=async(url,options)=>{
    if(url!==er)return native(url,options)
    const {id,method,params:[key]}=JSON.parse(options.body)
    const result=data=>Response.json({id,result:data})
    if(method==='getMultipleAccounts'){
      if(key[0]!==feeds[0])return result({value:key.map(a=>accounts[a])})
      if(key.length!==5||feeds.some((v,i)=>key[i]!==v))q.unexpected.push('incomplete market batch')
      const delivery=q.delivery,row=batches[delivery],clock=batches[q.index].clock
      const started=performance.now()
      if(hold)await hold
      if(q.delay)await new Promise(r=>setTimeout(r,q.delay))
      if(q.expected&&delivery===q.delivery&&!q.arrived){
        q.arrived=performance.now()
        q.rtt=q.arrived-started
      }
      return result({value:[...(row?row.feeds:[null,null,null,null]),clock]})
    }
    if(method==='getAccountInfo')return result({value:accounts[key]})
    if(method==='getSignaturesForAddress'){
      await receipts
      return result(key===relic.address?relic.history:[])
    }
    if(method==='getTransaction')return result(relic.txs.find(t=>t.transaction.signatures[0]===key))
    q.unexpected.push(method)
    throw Error('Read-only replay: '+method)
  }
  if(!window.ClipboardItem)window.ClipboardItem=class{}
  Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async text=>{
      if(q.deny)throw new DOMException('Denied','NotAllowedError')
      q.copies.push(text)
      await pending
    },
    write:()=>new Promise(()=>{})
  }})
  const open=window.open
  document.addEventListener('click',()=>q.click=true,true)
  window.addEventListener('click',()=>q.click=false)
  window.open=function(url,target,features){
    q.posts.push({url,target,features,sync:q.click,active:navigator.userActivation.isActive})
    return open.call(window,url,target,features)
  }
  const copying=new Map()
  new MutationObserver(list=>{
    if(q.expected&&document.getElementById('quoteText')?.textContent===q.expected){
      q.recovery.push({rtt:q.rtt,lag:performance.now()-q.arrived,enabled:document.getElementById('lock')?.disabled===false})
      q.expected=null
    }
    if(document.querySelector('#toast:not([hidden])'))q.toast=true
    for(const entry of list){
      const el=entry.target
      if(entry.attributeName==='data-enter'&&el.hasAttribute('data-enter'))q.intros=(q.intros||0)+1
      if(entry.attributeName!=='data-copied')continue
      if(el.hasAttribute('data-copied'))copying.set(el,performance.now())
      else if(copying.has(el))q.done.push([el.id||'tx',performance.now()-copying.get(el)])
    }
  }).observe(document,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-enter','data-copied','hidden']})
}

function watch(){
  const stats=window.entrance={frames:[],cls:0,shifts:[],labels:{},head:[],spark:[],sonar:[],pen:[],white:[],ghost:[],rolls:[]}
  if(location.search==='?frame=late'){
    // A cold WebView may run the module well before it schedules its
    // first paint. Delay only frame delivery, keeping the real clock.
    const native=window.requestAnimationFrame.bind(window),queue=[]
    window.requestAnimationFrame=cb=>queue.push(cb)
    window.showFrame=()=>{
      window.requestAnimationFrame=native
      stats.released=performance.now()
      for(const cb of queue)native(cb)
    }
  }
  const elapsed=()=>performance.now()-stats.start
  const canvas=CanvasRenderingContext2D.prototype
  if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
    new PerformanceObserver(list=>{
      for(const row of list.getEntries()){
        if(row.hadRecentInput||row.startTime>=stats.end)continue
        stats.cls+=row.value
        stats.shifts.push([row.startTime,row.sources.map(({node,previousRect:a,currentRect:b})=>
          [node?.id||node?.className||node?.parentNode?.id||node?.nodeName,a.x,a.y,a.width,a.height,b.x,b.y,b.width,b.height])])
      }
    }).observe({type:'layout-shift',buffered:true})
  }
  let tip,arc
  for(const name of ['arc','translate','lineTo','fillText','stroke']){
    const orig=canvas[name]
    canvas[name]=function(...args){
      if(this.canvas.id==='chart'&&!stats.end&&document.body.hasAttribute('data-enter')){
        const [x,y,r]=args,t=elapsed()
        if(name==='arc'){
          arc=[x,y,r]
          if(r===5.5)stats.head.push([t,x,y])
          if(r===2.7)stats.spark.push([t,x,y])
        }else if(name==='lineTo')tip=[x,y]
        else if(name==='translate')stats.pen.push([t,x,y])
        else if(name==='fillText'&&this.globalAlpha>0)stats.labels[x]??=[t,y,r]
        else if(name==='stroke'){
          const ink=String(this.strokeStyle).toLowerCase()
          if(arc&&ink==='#c8ff2e'&&arc[2]>=7)stats.sonar.push([t,...arc])
          if(tip&&ink==='#f8fafc'&&this.lineWidth>2)stats.white.push([t,...tip])
          if(tip&&this.getLineDash().length&&this.lineWidth>=2)stats.ghost.push([t,...tip])
          arc=undefined
        }
      }
      return orig.apply(this,args)
    }
  }
  new MutationObserver(()=>{
    if(document.body?.hasAttribute('data-enter'))stats.start??=performance.now()
    else if(stats.start)stats.end??=performance.now()
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-enter']})
  const frame=ms=>{
    if(stats.end)return
    if(document.body?.hasAttribute('data-enter')){
      const chart=document.getElementById('chart'),rect=chart.getBoundingClientRect()
      const svg=document.querySelector('.sight svg').getBoundingClientRect()
      const price=document.getElementById('price')
      const tape=document.querySelector('#reels i[data-roll]')
      if(tape)stats.rolls.push([elapsed(),getComputedStyle(tape,'::before').transform])
      stats.frames.push({ms,point:[svg.left+svg.width/2-rect.x,svg.top+svg.height/2-rect.y],
        box:[rect.x,rect.y,rect.width,rect.height,price.offsetWidth],filter:getComputedStyle(chart).filter})
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

function verify(entry){
  const {start,end,frames,head,labels,rolls,spark,sonar,pen,white,ghost,cls}=entry
  const ms=end-start
  const fps=1000*(frames.length-1)/(frames.at(-1).ms-frames[0].ms)
  const [,x,y]=head.at(-1)
  const offset=Math.max(...frames.map(({point:[a,b]})=>Math.hypot(a-x,b-y)))
  assert(ms>=820&&ms<1000&&fps>=52,JSON.stringify({ms,fps}))
  assert.equal(cls,0)
  assert(offset<.05&&Math.abs(labels.NOW[1]-x)<.1,'reticle offset '+offset)
  assert.equal(new Set(frames.map(f=>f.box.join())).size,1,'chart or price width changed')
  assert(frames.every(f=>f.filter==='none'))
  assert(new Set(rolls.map(f=>f[1])).size>=6,'digits did not roll')
  assert(Math.abs(rolls.at(-1)[0]-rolls[0][0]-260)<45)
  for(const group of [['+12','+8','+4','0','-4','-8','-12'],['-20s','-10s','+4s','+8s','+12s','+16s','+20s']]){
    const times=group.map(s=>labels[s][0])
    assert(times.every((n,i)=>!i||n>=times[i-1])&&times.at(-1)-times[0]>=75)
  }
  assert(spark.length>=6&&white.length>=6&&pen.length>=12&&ghost.length>=12)
  assert(Math.abs(sonar[0][0]-520)<55&&sonar[0][1]===x&&sonar[0][2]===y)
  assert(Math.abs(sonar[0][0]-pen[0][0])<2,'curve and sonar must meet on one frame')
  assert(Math.abs(white.find(v=>v[1]===x)[0]-sonar[0][0])<2)
  assert(ghost.every((v,i)=>!i||v[1]>=ghost[i-1][1]))
  assert(ghost.at(-1)[1]>labels['+16s'][1]&&ghost.at(-1)[1]<=labels['+20s'][1])
  return {ms,fps,cls,offset,now:[frames[0].box[0]+x,frames[0].box[1]+y],sonar:sonar[0][0],rollFrames:rolls.length}
}

async function layout(page){
  const issues=await page.evaluate(()=>{
    const problems=[]
    if(document.documentElement.scrollWidth>innerWidth)problems.push('document')
    for(const node of document.querySelectorAll('dialog[open],#content,.leader,.holder,.inspect,.position,.grade-badge,.leader-score,.move,#markets button,#resources a,#partners img,.tx-row,.copy-row,#content button,#dock .actions>*')){
      const r=node.getBoundingClientRect()
      if(!r.width||!r.height)continue
      // An Inspect arrow moves 3px on hover. Check the displaced arrow
      // against the row itself as well as the text against its grid cell.
      const arrow=node.classList.contains('inspect')&&node.querySelector('svg')
      if(arrow){
        const label=document.createRange()
        label.selectNodeContents(node.firstChild)
        const text=label.getBoundingClientRect(),icon=arrow.getBoundingClientRect()
        if(text.left<r.left-.51||text.right>icon.left||icon.right>node.closest('.leader').getBoundingClientRect().right)
          problems.push('Inspect label or arrow')
      }
      if(r.left<-.51||r.right>innerWidth+.51||node.scrollWidth>node.clientWidth+1+(arrow?3:0))
        problems.push([node.id||node.className||node.tagName,r.left,r.right,node.scrollWidth,node.clientWidth])
    }
    return problems
  })
  assert.deepEqual(issues,[])
}

async function earlyDrag(page,ctx,root,touch){
  await page.goto(root+'?early=1',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.entrance.start)
  const [x,y,end]=await page.evaluate(()=>{
    const b=document.getElementById('chart').getBoundingClientRect()
    const reticle=document.querySelector('.sight svg').getBoundingClientRect()
    return [reticle.left+reticle.width/2,reticle.top+reticle.height/2,b.right-8]
  })
  const steps=Array.from({length:12},(_,i)=>[x+(end-x)*(i+1)/12,y-28*Math.sin((i+1)*Math.PI/6)])
  if(touch){
    const session=await ctx.newCDPSession(page)
    const finger=(type,x,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]})
    await finger('touchStart',x,y)
    for(const pt of steps)await finger('touchMove',...pt)
    await finger('touchEnd')
    await session.detach()
  }else{
    await page.mouse.move(x,y)
    await page.mouse.down()
    for(const pt of steps)await page.mouse.move(...pt)
    await page.mouse.up()
  }
  const input=await page.evaluate(()=>audit.firstInput)
  assert(input.ms<160&&input.hit==='chart'&&input.kind===(touch?'touch':'mouse'),JSON.stringify(input))
  assert.equal(await page.locator('body[data-enter]').count(),0)
  assert.equal(await page.locator('#chart').getAttribute('data-bounds'),null)
  assert(await page.locator('#lock').isDisabled())
  await page.evaluate(()=>audit.allowTick())
  await page.locator('body[data-state=ready] #lock:enabled').waitFor()
  const prices=(await page.locator('#chart').getAttribute('data-stroke')).split(',').map(Number)
  assert(prices.length===20&&prices[4]>prices[14]&&prices[4]>prices[19])
  return input
}

const browser=await (engine==='webkit'?webkit:chromium).launch()
const reports=[]
try{
  for(const [width,height] of viewports){
    const size=width+'x'+height,touch=width<=768
    if(selected.length&&!selected.includes(size))continue
    const dir=out+'/'+size
    mkdirSync(dir,{recursive:true})
    const row={size,errors:[]}
    reports.push(row)
    const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1,locale:'en-US',colorScheme:'dark'})
    const p=await ctx.newPage()
    p.setDefaultTimeout(7500)
    p.on('pageerror',e=>row.errors.push(e.message))
    p.on('console',e=>{if(e.type()==='error')row.errors.push(e.text().slice(0,200))})
    await ctx.route('**/*',route=>{
      const req=route.request(),url=req.url()
      if(url.startsWith('https://twitter.com/intent/tweet?')&&req.method()==='GET')return route.fulfill({contentType:'text/html',body:'<title>Intercepted draft</title>'})
      if(req.method()!=='GET'||!url.startsWith(root)){row.errors.push('Blocked '+req.method()+' '+new URL(url).hostname);return route.abort()}
      if(url===root+'api/history?asset=all')return route.fulfill({json:history})
      return route.continue()
    })
    await p.addInitScript(mock,{er:ER,feeds:capture.keys,accounts,batches,relic:{address:relic.slot.address,history:relic.history,txs:relic.txs}})
    await p.addInitScript(watch)
    const tap=selector=>touch?p.locator(selector).tap():p.locator(selector).click()
    const close=async()=>{await tap('#close');await p.locator('dialog').waitFor({state:'detached'})}
    const shot=async label=>{await layout(p);await p.screenshot({path:dir+'/'+label+'.png',scale:'css'})}
    try{
      await p.goto(root+'?frame=late')
      await p.waitForTimeout(1100)
      await p.evaluate(()=>showFrame())
      await p.waitForFunction(()=>window.entrance.end)
      const late=await p.evaluate(()=>window.entrance)
      row.deferred={ms:late.end-late.released,frames:late.frames.length}
      assert(late.start>=late.released&&row.deferred.ms>=820&&row.deferred.ms<1000&&late.frames.length>=44,
        'Deferred first paint skipped the entrance '+JSON.stringify(row.deferred))
      await p.goto(root+'?frame=late')
      await p.keyboard.press('Tab')
      await p.evaluate(()=>showFrame())
      await p.waitForFunction(()=>document.body.hasAttribute('data-ready'))
      assert.equal(await p.evaluate(()=>!!audit.intros),false,'Input before first paint must cancel the pending entrance')
      await p.goto(root)
      await p.waitForFunction(()=>window.entrance.end)
      const entry=await p.evaluate(()=>window.entrance)
      writeFileSync(dir+'/entrance.json',JSON.stringify(entry))
      row.motion=verify(entry)
      assert.equal(await p.locator('#price').textContent(),price(0,6))
      assert((await p.locator('#drawPrompt').boundingBox()).y+50<=height)
      await shot('cold')
      await tap('[data-market=ETH]')
      await p.locator('#chart').focus()
      for(let i=0;i<5;i++)await p.keyboard.press('ArrowRight')
      await p.locator('#lock:enabled').waitFor()
      const drawing=await p.locator('#chart').getAttribute('data-stroke')
      const percentBox=()=>p.locator('#delta').evaluate(el=>el.getBoundingClientRect().toJSON())
      const percent=await percentBox()
      await p.evaluate(()=>{Object.assign(window.audit,{index:3,delivery:-1})})
      await p.locator('#oraclePause:visible').waitFor()
      assert(await p.locator('#lock').isDisabled())
      assert.deepEqual(await percentBox(),percent,'price change moved on expiry')
      await shot('expired')
      row.quotes=[]
      for(const [index,delivery,delay] of [[4,3,3100],[5,4,0],[6,5,0]]){
        const value=price(delivery,2)
        await p.evaluate(opts=>{Object.assign(window.audit,opts)},{index,delivery,delay,expected:value,arrived:0})
        await p.waitForFunction(v=>document.querySelector('#price').textContent===v,value)
        assert(await p.locator('#lock').isEnabled(),value+' displayed with a disabled lock')
        assert.equal(await p.locator('#network').getAttribute('data-transport'),'Polling')
        assert.equal(await p.locator('#tip').textContent(),'')
        assert.deepEqual(await percentBox(),percent,'price change moved on recovery')
        assert.equal(await p.locator('#chart').getAttribute('data-stroke'),drawing)
        row.quotes.push(value)
      }
      row.recovery=await p.evaluate(()=>audit.recovery)
      assert.equal(row.recovery.length,3)
      assert(row.recovery[0].rtt>=3090)
      assert(row.recovery.every(t=>t.enabled&&t.lag>=0&&t.lag<100),JSON.stringify(row.recovery))
      await shot('recovered')
      await tap('#clear')
      await tap('#topSnipers')
      for(const tab of ['topSnipers','recentRelics']){
        await tap('#'+tab)
        if(tab==='topSnipers')assert.deepEqual(await p.locator('.leader[data-place]').evaluateAll(els=>els.map(e=>e.dataset.place)),['1','2','3'])
        const first=await p.locator('.leader').first().getAttribute('data-relic')
        await tap('#nextPage')
        assert.notEqual(await p.locator('.leader').first().getAttribute('data-relic'),first)
        await shot(tab+'-2')
        await tap('#prevPage')
        assert.equal(await p.locator('.leader').first().getAttribute('data-relic'),first)
      }
      await tap('.leader[data-relic="192"]')
      await p.locator('body[data-state=VIEWING_RELIC]').waitFor()
      await p.waitForFunction(()=>scrollY===0)
      await shot('inspect')
      await tap('#proof')
      await p.locator('#copyProgram').waitFor()
      await p.waitForTimeout(170)
      for(const key of ['Program','Owner','Relic'])await tap('#copy'+key)
      await p.evaluate(()=>window.audit.receipts())
      const tx=p.locator('.tx-row').filter({hasText:'Lock ·'}).locator('.copy-tx')
      await tx.waitFor()
      await p.evaluate(()=>window.audit.copied())
      if(touch)await tx.tap()
      else await tx.click()
      await p.waitForFunction(()=>document.querySelectorAll('[data-copied] svg').length===4)
      await shot('inline')
      await p.waitForFunction(()=>window.audit.done.length===4)
      const result=await p.evaluate(()=>({copies:audit.copies,done:audit.done,toast:!!audit.toast}))
      assert.deepEqual(result.copies,[PROGRAM,relic.state.owner,relic.slot.address,new URL(relic.primary.lock).pathname.split('/').pop()])
      assert(!result.toast&&result.done.every(([,ms])=>ms>=1990&&ms<2170))
      row.resets=result.done
      await p.evaluate(()=>audit.deny=true)
      await tap('#copyProgram')
      await p.locator('#copyProgram').filter({hasText:'Select'}).waitFor()
      assert.equal(await p.evaluate(()=>getSelection().toString()),PROGRAM)
      assert.equal(await p.locator('#toast:visible,[data-copied]').count(),0)
      await shot('manual')
      await close()
      await tap('#share')
      await p.locator('#post:enabled').waitFor()
      await p.waitForTimeout(160)
      await shot('share')
      const popup=p.waitForEvent('popup')
      await tap('#post')
      const composer=await popup
      await composer.waitForLoadState('domcontentloaded')
      const post=await p.evaluate(()=>window.audit.posts[0])
      assert(post.sync&&post.active&&post.target==='_blank'&&post.features==='noopener,noreferrer')
      assert.equal(composer.url(),post.url)
      assert.equal(await composer.evaluate(()=>window.opener),null)
      assert.equal(new URL(post.url).searchParams.get('url'),new URL(root).origin)
      assert.match(new URL(post.url).searchParams.get('text'),/BTC.*86\.90%/)
      await composer.close()
      await p.locator('#copyNote a').waitFor()
      assert.equal(await p.locator('#copyNote a').getAttribute('href'),post.url)
      row.X='synchronous popup with stalled clipboard'
      await close()
      await tap('#again')
      await p.locator('body[data-state=idle]').waitFor()
      await p.locator('footer').evaluate(el=>el.scrollIntoView())
      const sign=p.locator('#signature')
      await p.waitForTimeout(200)
      const box=await sign.boundingBox()
      const x=box.x+box.width*.22,y=box.y+box.height*.52
      row.footer=await sign.evaluate(s=>{
        const beam=s.querySelector('.ambient rect')
        const partners=[...document.querySelectorAll('#partners img')]
        const contours=group=>[...s.querySelectorAll(group+' use')].map(u=>[u.x.baseVal.value,u.y.baseVal.value])
        return {width:s.getBoundingClientRect().width,period:getComputedStyle(beam).animationDuration,
          rim:getComputedStyle(s.querySelector('.rim')).stroke,logos:partners.filter(i=>i.complete&&i.naturalWidth).map(i=>i.alt),
          layers:['.contours','#edges','.light'].map(contours),stroke:getComputedStyle(s.querySelector('#letters')).vectorEffect}
      })
      assert.equal(row.footer.width,width)
      for(const stack of row.footer.layers)assert.deepEqual(stack,[[-14,14],[-7,7],[0,0]])
      assert.deepEqual(row.footer.logos,['Solana','MagicBlock','Pyth'])
      if(touch){
        assert.equal(row.footer.stroke,'non-scaling-stroke')
        assert.equal(row.footer.period,'6s')
        const pos=()=>sign.locator('.ambient rect').evaluate(r=>getComputedStyle(r).transform)
        const a=await pos()
        await p.waitForTimeout(120)
        assert.notEqual(await pos(),a)
        if(engine==='chromium'){
          const cdp=await ctx.newCDPSession(p)
          const finger=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]})
          await finger('touchStart',x)
          await p.waitForTimeout(120)
          const start=await p.locator('#beam').getAttribute('gradientTransform')
          await finger('touchMove',width*.76)
          await p.waitForTimeout(240)
          const end=await p.locator('#beam').getAttribute('gradientTransform')
          assert(start&&end&&start!==end)
          assert(await sign.evaluate(s=>s.hasAttribute('data-lit')))
          await shot('drag')
          await finger('touchEnd')
          assert(!await sign.evaluate(s=>s.hasAttribute('data-lit')))
          row.footer.drag=[start,end]
        }else await p.touchscreen.tap(x,y)
      }else{
        assert.equal(row.footer.stroke,'none')
        assert.equal(row.footer.period,'0s')
        await p.mouse.move(x,y)
        await p.locator('#signature[data-lit]').waitFor()
        await p.mouse.move(width*.65,y,{steps:10})
      }
      await shot('footer')
      assert.deepEqual(await p.evaluate(()=>[audit.intros,!!audit.toast,audit.unexpected]),[1,false,[]])
      row.early=await earlyDrag(p,ctx,root,touch&&engine==='chromium')
      await p.reload()
      await p.waitForFunction(()=>window.entrance.end)
      // Real historical samples may arrive before the first oracle account.
      // The white line is useful immediately, but the cached price must never
      // become a live quote, a lockable price or a second entrance.
      assert(await p.evaluate(()=>entrance.white.length>5&&!document.body.hasAttribute('data-ready')))
      assert.equal(await p.locator('#quoteText').textContent(),'$—.————')
      await p.evaluate(()=>audit.allowTick())
      await p.locator('body[data-ready]').waitFor()
      assert.equal(await p.locator('#price').textContent(),price(0,6))
      assert.equal(await p.evaluate(()=>audit.intros),1)
      // Changing the system preference while the curtain is opening must
      // stop the canvas as well as the CSS on the next paint.
      await p.goto(root)
      await p.waitForFunction(()=>window.entrance.start)
      await p.emulateMedia({reducedMotion:'reduce'})
      await p.waitForFunction(()=>window.entrance.end,null,{timeout:350})
      row.reducedAt=await p.evaluate(()=>entrance.end-entrance.start)
      assert(row.reducedAt<520)
      await p.goto(root)
      await p.locator('body[data-ready]').waitFor()
      assert.deepEqual(await p.evaluate(()=>[!!audit.intros,!!entrance.start,document.querySelector('#signature .ambient rect').getAnimations().length]),[false,false,0])
      assert.deepEqual(row.errors,[])
      row.pass=true
      console.log(engine,size,'PASS',row.motion.fps.toFixed(1)+' fps',row.motion.offset.toFixed(2)+' px offset',row.quotes.join(' '))
    }catch(error){
      row.failure=error.stack?.slice(0,850)
      console.error(engine,size,'FAIL',row.failure,row.errors)
      await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
      process.exitCode=1
    }finally{
      writeFileSync(out+'/checks.json',JSON.stringify(reports,null,2))
      await ctx.close()
    }
  }
}finally{await browser.close()}
