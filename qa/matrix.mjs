// Run each viewport on its own actual signed devnet round. The only reused
// state is the terminal VOID from an intentionally missed live checkpoint.
// With --dry no lock is sent. With --keep-some only the 390×720 and
// 1280×800 rounds transfer. The historical gallery expects all transfers.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {POOL,read,ER,PROGRAM,point} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'
import {authorize,previewUrl} from './preview.mjs'
import {inspect,receiver} from './history.mjs'
import {observeTracking,checkTracking} from './tracking.mjs'
import {trajectory} from '../shared/scoring.mjs'
const root=previewUrl(), batch=process.env.MATRIX||'local'
const out='build/'+batch
mkdirSync(out,{recursive:true})
// Playwright headless shell has an isolated clipboard. Test only that
// clipboard, never an installed browser profile or the system pasteboard.
assert(process.env.PLAYWRIGHT_BROWSERS_PATH)
const browser=await chromium.launch({headless:true})
const matrix=[
  [390,844,[0,1.8,1.1,3.8,3.2,5.1],'gradual climb'],
  [360,780,[0,-2.4,-3.6,-2.1,1.8,2.4],'dip and recovery'],
  [390,720,[0,2.1,4.2,.3,-1.7,-3.5],'rise and pullback'],
  [1280,800,[0,-1.2,-3.8,-3.1,-5.7,-6.8],'falling'],
  [1440,900,[0,.7,-.9,1.4,.4,1.6],'shallow zigzag']
]
const dry=process.argv.includes('--dry')
const subset=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const marketOrder=(process.env.ROUND_MARKETS||'SOL,BTC,ETH,HYPE,BTC').split(',')
const tests=matrix.map(([w,h,v,shape])=>({w,h,v,shape,label:w+'x'+h})).filter(t=>!subset.length||subset.includes(t.label))
const summary=[]
function save(row,dir){
 writeFileSync(dir+'/audit.json',JSON.stringify(row,null,2)+'\n')
 writeFileSync(out+'/matrix.json',JSON.stringify(summary,null,2)+'\n')
}
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function readRound(id){
 const slot=POOL.find(s=>s.id===id)
 for(let n=0;n<3;n++)try{return await read(slot)}catch(e){if(n===2)throw e;await delay(400)}
}
const audit=(label)=>{
  const $=s=>document.querySelector(s)
  const errors=[]
  const rect=e=>{const {x,y,width,height}=e.getBoundingClientRect()
    return [x,y,width,height].map(n=>Math.round(n*10)/10)}
  const shown=e=>e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0
  const screen=e=>{
    const r=e.getBoundingClientRect()
    if(r.left<-.51||r.right>innerWidth+.51||r.top<-.51||r.bottom>innerHeight+.51)errors.push('outside '+(e.id||e.className))
  }
  const visible=s=>[...document.querySelectorAll(s)].filter(shown)
  const pairs=s=>{
    const els=visible(s)
    for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){
      const a=els[i].getBoundingClientRect(),b=els[j].getBoundingClientRect()
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>.55&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.55)
        errors.push('overlap '+s+' '+els[i].textContent+' x '+els[j].textContent)
    }
  }
  if(document.documentElement.scrollWidth>innerWidth||document.body.scrollWidth>innerWidth)errors.push('horizontal overflow')
  if($('#arena').scrollHeight!==innerHeight||$('#protocol').offsetTop!==innerHeight||
     document.documentElement.scrollHeight<=innerHeight)errors.push('gameplay viewport or proof fold')
  if(/5(?:\/5)? checkpoints|Devnet fees covered|5 points ready|Line locked|20s round|Solana devnet · (?:Round fees|Fees) covered|Explorer may ask/i.test(document.body.innerText))errors.push('removed copy')
  const groups=['#hud, .market, #surface, .legend, #dock','.bar>*','.brand-group>*','.header-end>*','.market>*','.quote>*','.numbers>*','.market-end>*',
    '#ticketHead>*','.ticket-id>*','.result-mark>*','.legend>*','#dock>*','.stats>*','#dock .actions>*',
    'dialog[open] .sheet-head>*','dialog[open] #content>*','dialog[open] .actions>*',
    '.address-entry>*','.connectors>*','.brand>*','#segments>*','#card,#copyNote']
  for(const s of groups)pairs(s)
  visible('#hud,.market,#surface,.legend,#dock,#dock button,.bar button,#proof,dialog[open],dialog[open] button:not(.copy-tx)').forEach(screen)
  for(const el of visible('button,.legend>span,.ticket-id>*,#resultScore,#grade,#price,#delta,dialog[open] #content,dialog[open] table')){
    if(el.scrollWidth>el.clientWidth+1&&el.clientWidth>0)errors.push('horizontal clip '+(el.id||el.className))
    if(el.matches('button')&&el.scrollHeight>el.clientHeight+1)errors.push('vertical clip '+el.id)
  }
  if(label==='01-idle'){
    if(!shown($('.brand span'))||shown($('#boardLink'))!==(innerWidth>=640)||
      shown($('#network'))!==(innerWidth>=640)||$('#connection').textContent!=='Devnet')errors.push('navbar breakpoint')
    if(!document.title.startsWith('TRACE')||$('#draw')||!$('#tip').textContent.includes('Drag right from NOW'))errors.push('idle prompt')
  }
  for(const el of visible('#chart,button,#grade,#remaining,#network,#counter,#resultScore')){
    if(getComputedStyle(el).userSelect!=='none')errors.push('long press '+(el.id||el.className))
  }
  const chart=$('#chart')
  const fonts=['Sora','Instrument Sans','IBM Plex Mono'].map(n=>({name:n,ready:[...document.fonts].some(f=>f.family.replace(/["']/g,'')===n&&f.status==='loaded')}))
  if(fonts.some(f=>!f.ready))errors.push('unloaded fonts')
  for(const el of visible('#price,#delta,#network,#remaining,#accuracy,#counter,#resultScore,code,table')){
    if(!getComputedStyle(el).fontVariantNumeric.includes('tabular-nums'))errors.push('non-tabular '+(el.id||el.tagName))
  }
  const copy=document.createElement('canvas')
  copy.width=chart.width;copy.height=chart.height
  const c=copy.getContext('2d',{willReadFrequently:true})
  c.drawImage(chart,0,0)
  const image=c.getImageData(0,0,chart.width,chart.height)
  let lime=0,white=0,fill=0
  for(let i=0;i<image.data.length;i+=16){
    const R=image.data[i],G=image.data[i+1],B=image.data[i+2],A=image.data[i+3]
    if(R>122&&G>220&&B<112&&A>100)lime++
    if(R>218&&G>224&&B>232&&A>150)white++
    if(A>28&&A<149&&((G>R+55&&G>B+25)||(R>G+80&&R>B+55)))fill++
  }
  return {label,state:document.body.dataset.state,screen:[innerWidth,innerHeight],scroll:[document.documentElement.scrollWidth,$('#arena').scrollHeight],
    chart:rect(chart),sheet:$('dialog[open]')?rect($('dialog[open]')):undefined,bounds:chart.dataset.bounds,stroke:chart.dataset.stroke,points:$('#counter')?.textContent,
    score:$('#accuracy')?.textContent||$('#resultScore')?.textContent, drawn:{lime,white,fill},fonts,errors}
}
for(const {w,h,v,shape,label} of tests){
 const asset=MARKETS.find(m=>m.ticker===marketOrder[matrix.findIndex(([a,b])=>a===w&&b===h)])
 assert(asset)
 const mobile=w<600,dir=out+'/'+label
 mkdirSync(dir,{recursive:true})
 const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
 await authorize(ctx)
 await ctx.grantPermissions(['clipboard-write','clipboard-read'],{origin:new URL(root).origin})
 const p=await ctx.newPage()
 await p.addInitScript(observeTracking)
 await p.route('https://twitter.com/**',r=>r.abort())
 const seen=[]
 p.on('websocket',s=>s.on('framereceived',({payload})=>{
   try{
     const q=point(JSON.parse(payload).params.result.value,asset.id)
     seen.push({at:Date.now(),price:q.price,slot:q.slot})
   }catch{}
 }))
 const row={label,shape,ticker:asset.ticker,device:mobile?'touch':'mouse',url:root,captures:[],errors:[],warnings:[],network:[],rpc:[],when:new Date().toISOString()}
 summary.push(row)
 const log=(...args)=>console.log(new Date().toISOString().slice(11,19),label,...args)
 p.setDefaultTimeout(10500)
 p.on('console',m=>{if(m.type()==='error')row.errors.push(m.text().slice(0,200));if(m.type()==='warning')row.warnings.push(m.text().slice(0,180))})
 p.on('pageerror',e=>row.errors.push(e.message))
 p.on('requestfailed',r=>{const url=new URL(r.url());row.network.push([url.hostname,url.protocol==='blob:'?'PNG download':url.pathname,r.failure()?.errorText])})
 p.on('response',async r=>{
  try{
    if(r.url()===root+'api/crank')row.relay=await r.json()
    if(r.url().startsWith(root+'api/history')){
      const data=await r.json()
      const history=Array.isArray(data)?data.find(h=>h.assetId===asset.id):data
      if(history?.assetId===asset.id)row.history=history.samples.length
    }
    if(r.url()===ER+'/'&&r.request().method()==='POST'){
      const m=r.request().postDataJSON().method
      const res=await r.json()
      if(m==='sendTransaction'||res.error)row.rpc.push({m,sig:res.result?.toString()?.slice(0,96),error:res.error?.message})
    }
  }catch{}
 })
 const $=id=>p.locator('#'+id)
 const press=async id=>mobile?$(id).tap():$(id).click()
 const state=(name,ms=12000)=>p.locator('body[data-state="'+name+'"]').waitFor({timeout:ms})
 const capture=async (name,audited=true)=>{
   await p.evaluate(()=>document.fonts.ready)
   // Capture resting layouts. The separate dialog test samples animation
   // and delayed ownership loads on every frame, including a fast reversal.
   await p.evaluate(()=>Promise.allSettled(Array.from(document.querySelector('dialog[open]')?.getAnimations()||[],a=>a.finished)))
   await p.waitForTimeout(140)
   const result=await p.evaluate(audit,name)
   await p.screenshot({path:dir+'/'+name+'.png',scale:'css',timeout:8500})
   row.captures.push(result)
   if(audited&&result.errors.length)row.errors.push(...result.errors.map(e=>name+' '+e))
   save(row,dir);log(name,result.state,result.score||'',result.errors.join(' | '))
   return result
 }
 try{
  await p.goto(root,{waitUntil:'domcontentloaded',timeout:32000})
  await p.locator('body[data-ready] #chart').waitFor({timeout:18000})
  await p.locator('[data-market='+asset.ticker+']').click()
  await p.locator('body[data-ready][data-asset='+asset.ticker+']').waitFor()
  await p.locator('#chart[data-history-ready=true]').waitFor({timeout:23500})
  await p.waitForTimeout(260)
  const idle=await capture('01-idle')
  assert.deepEqual(idle.screen,[w,h]);assert.ok(idle.drawn.lime>40&&idle.drawn.white>30)
  const box=await $('chart').boundingBox()
  const touch=mobile?await ctx.newCDPSession(p):null
  async function gesture(phase,f,level,index=0){
    const start=mobile?13:24,rail=mobile?39:62,top=mobile?45:50,bottom=mobile?39:44
    const usable=box.width-start-rail,split=mobile?.403:.44
    const x=box.x+start+usable*(split+f*(1-split)),y=box.y+top+(box.height-top-bottom)*(.5-level/27)+(mobile?12:0)
    if(touch){
      const type=phase==='down'?'touchStart':phase==='up'?'touchEnd':'touchMove'
      await touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:4,radiusX:5,radiusY:5,force:.46}]})
    }else{
      await p.mouse.move(x,y)
      if(phase==='down')await p.mouse.down()
      if(phase==='up')await p.mouse.up()
    }
  }
  assert.equal(await $('draw').count(),0)
  assert.equal(await $('sound').getAttribute('aria-pressed'),'true')
  await press('sound')
  assert.equal(await $('sound').getAttribute('aria-pressed'),'false')
  await press('sound')
  assert.equal(await $('sound').getAttribute('aria-pressed'),'true')
  assert.equal(await $('chart').getAttribute('data-bounds'),null)
  await gesture('down',0,0);await gesture('move',.33,2);await gesture('up',.33,2)
  assert.equal(await $('lock').isEnabled(),false)
  const partial=await capture('partial')
  assert.equal(partial.state,'drawing')
  assert.deepEqual(partial.chart,idle.chart)
  assert.equal(await $('tip').textContent(),'Keep drawing to +20s')
  assert(await $('tip').evaluate(e=>e.clientHeight>=20))
  const lockStyle=()=>$('lock').evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color])
  assert.deepEqual(await lockStyle(),['rgb(20, 26, 34)','rgb(90, 101, 119)'])
  assert(await $('chart').getAttribute('data-bounds'))
  await press('clear')
  assert.equal(await $('chart').getAttribute('data-bounds'),null)
  await gesture('down',0,0)
  const frozen=await $('chart').getAttribute('data-bounds')
  assert(frozen)
  const [lo,hi]=frozen.split(',').map(Number)
  assert(Math.abs((hi-lo)/(hi+lo)*1e4-12)<1e-6)
  const steps=mobile?38:56
  for(let i=1;i<=steps;i++){
    const t=i/steps,u=t*5,j=Math.floor(u),y=v[j]+((v[j+1]??v[5])-v[j])*(u-j)
    await gesture('move',t,y+Math.sin(i*.87)*.085+Math.sin(i*.45)*.15,i)
    if(i===14)await gesture('move',t-.04,y+.6,i)
    await p.waitForTimeout(mobile?11:8)
  }
  await p.getByText('Release to lock your line',{exact:true}).waitFor()
  assert(await $('tip').evaluate(e=>e.clientHeight>=20))
  assert.deepEqual(await $('chart').boundingBox(),box)
  await gesture('up',1,v[5])
  await state('ready')
  const draft=await capture('02-drawing')
  assert.deepEqual(draft.chart,idle.chart)
  assert.equal(draft.bounds,frozen)
  assert.equal(draft.stroke.split(',').length,20)
  assert.equal(await $('lock').isEnabled(),true)
  assert.equal((await lockStyle())[0],'rgb(200, 255, 46)')
  if(dry){
    assert.deepEqual(row.errors,[])
    row.drawingChecked=true
    log('PASS',asset.ticker,'no lock submitted')
    continue
  }
  await press('lock')
  await state('live',22000)
  row.id=Number(new URL(p.url()).searchParams.get('relic'))
  log('locked',row.id)
  seen.length=0
  const previous=await $('chart').boundingBox()
  row.geometry=[]
  row.timing=[]
  for(let i=0;i<7;i++){
    await p.waitForTimeout(1350)
    const b=await $('chart').boundingBox()
    row.geometry.push(b)
    const reading=await p.evaluate(()=>{
      const $=id=>document.getElementById(id)
      const rect=id=>$(id).getBoundingClientRect()
      return {time:$('remaining').textContent,score:$('accuracy').textContent,
        points:$('counter').textContent,stream:$('network').dataset.transport,
        anchors:[rect('segments').x,rect('remaining').x,rect('remaining').width,rect('accuracy').right,rect('price').x]}
    })
    row.timing.push(reading)
    assert.deepEqual(reading.anchors,row.timing[0].anchors,'tracking controls moved')
    assert.deepEqual(b,previous)
    assert.equal(await $('chart').getAttribute('data-bounds'),frozen)
  }
  const tracked=await capture('03-live')
  assert.notEqual(row.timing[0].time,row.timing.at(-1).time)
  assert.notEqual(row.timing[0].points,row.timing.at(-1).points)
  assert.equal(tracked.state,'live')
  assert.equal(tracked.bounds,frozen)
  assert.equal(tracked.stroke,draft.stroke)
  assert.ok(tracked.drawn.lime>30&&tracked.drawn.white>30&&tracked.drawn.fill>0)
  assert(tracked.score.endsWith('%'))
  await press('proof')
  await $('modalTitle').waitFor()
  await p.waitForTimeout(300)
  await p.screenshot({path:dir+'/proof-live.png',scale:'css'})
  await press('close')
  await p.locator('#sheet[open]').waitFor({state:'detached'})
  // A locator's backoff can skip the entire 220 ms pulse. Watch each frame.
  await p.waitForFunction(()=>document.querySelector('.tickset')?.getAnimations().some(a=>a.effect.getTiming().duration===220),null,{polling:'raf',timeout:8500})
  await p.screenshot({path:dir+'/burst.png',scale:'css'})
  await p.waitForTimeout(210)
  await p.screenshot({path:dir+'/delta.png',scale:'css'})
  await state('result',22000)
  await p.waitForTimeout(950)
  const result=await capture('04-result')
  assert.equal(result.bounds,frozen)
  assert.equal(result.stroke,draft.stroke)
  assert.deepEqual(result.chart,draft.chart)
  if(mobile)assert(await p.evaluate(()=>document.querySelector('.result-unit').getBoundingClientRect().bottom<=document.getElementById('resultScore').getBoundingClientRect().top))
  const record=await readRound(row.id)
  row.record=record
  assert.equal(record.assetId,asset.id)
  assert.equal(await p.locator('#ticketHead .asset-badge').textContent(),asset.ticker)
  assert.equal(await p.locator('#transfer:enabled').count(),1)
  const metrics=await p.evaluate(()=>window.liveStats)
  writeFileSync(dir+'/frames.json',JSON.stringify(metrics))
  row.motion=checkTracking(metrics,record)
  if(label==='390x844'){
    mkdirSync(out+'/motion',{recursive:true})
    const frames=metrics.frames.map(([t])=>({t}))
    const dx=metrics.heads.slice(1).map(([x],i)=>Math.abs(x-metrics.heads[i][0]))
    const result={viewport:[w,h],chartFps:row.motion.hz,absDx:{max:Math.max(...dx)},errors:row.errors}
    writeFileSync(out+'/motion/hosted-live.json',JSON.stringify({result,frames,seen}))
  }
  log('Tracking',JSON.stringify(row.motion))
  if(!mobile){
    const c=await $('chart').boundingBox()
    const start=Math.round(24+(c.width-86)*.44),x=start+(c.width-62-start)*.6
    await p.mouse.move(c.x+x,c.y+c.height*.5)
    assert((await $('inspect').innerText()).includes('+12s'))
    await capture('hover')
  }
  assert.equal(record.stroke.join(','),draft.stroke)
  assert.equal(record.status,'SCORED')
  assert.equal(record.threshold,12)
  assert.equal(record.accepted,6)
  assert.equal((record.score/100).toFixed(2)+'%',result.score)
  assert.ok(record.published.every((t,i)=>Math.abs(t-(record.t0+i*4))<=1&&t>(record.published[i-1]??record.lockPublish)))
  // Keep distinct owners in Recent Relics, and exercise an actual transfer
  // from both the shortest mobile screen and a desktop browser.
  if(!process.argv.includes('--keep-some')||h===720||w===1280){
    await press('transfer')
    const transferBox=(await capture('05-transfer')).sheet
    const stayedPut=async()=>{
      const position=await $('sheet').boundingBox()
      assert([position.x,position.y,position.width,position.height].every((v,i)=>Math.abs(v-transferBox[i])<.51),'transfer panel shifted')
    }
    await $('destination').fill('bad-address')
    await press('review')
    await $('modalError').waitFor()
    await stayedPut()
    await p.evaluate(address=>navigator.clipboard.writeText(address),receiver)
    await press('paste')
    await p.waitForFunction(address=>document.querySelector('#destination').value===address,receiver)
    await $('destination').fill('')
    await press('demo')
    assert.equal(await $('destination').inputValue(),receiver)
    assert.equal(await $('confirm').count(),0)
    await press('review')
    await $('confirm').waitFor()
    await capture('confirm')
    await stayedPut()
    assert.ok((await $('content').innerText()).includes(receiver))
    assert((await $('content').innerText()).includes('TRACE demo wallet'))
    {
      await press('confirm')
      await $('received').waitFor({timeout:17000})
      assert.equal(await $('received').textContent(),receiver)
      await capture('transferred')
      await stayedPut()
      const tx=p.locator('.tx-row a')
      assert.equal(await tx.getAttribute('target'),'_blank')
      assert.equal(await tx.getAttribute('rel'),'noopener noreferrer')
      const signature=await p.locator('.copy-tx').getAttribute('data-signature')
      assert((await tx.getAttribute('href')).includes(signature))
      await p.locator('.copy-tx').click()
      await p.locator('.copy-tx').filter({hasText:'Copied'}).waitFor()
      assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),signature)
      await stayedPut()
      row.transferCopy=true
      await press('done')
      const after=await readRound(row.id)
      assert.equal(after.owner,receiver)
      assert.equal(after.transfers,1)
      assert.deepEqual(after.published,record.published)
      assert.equal(after.score,record.score)
      row.transferred=after
    }
    await p.locator('#sheet[open]').waitFor({state:'detached'})
    assert.equal(await $('transfer').count(),0)
    assert.equal(await $('ownership').count(),0)
    assert.equal(await $('transferred').textContent(),'Transferred')
    await press('wallet')
    await $('mine').waitFor()
    await p.locator('#mine[aria-busy=false]').waitFor()
    assert.equal(await p.locator('#mine button').count(),0,'sender still sees transferred Relic')
    await press('close')
    await p.locator('dialog').waitFor({state:'detached'})
  }
  await press('share')
  await p.locator('#card[data-proof]').waitFor()
  await p.locator('#copyImage:enabled').waitFor()
  assert.equal(await $('card').getAttribute('data-asset'),asset.ticker)
  await p.waitForTimeout(140)
  await capture('share')
  assert(!/1200|1500|Draw Tomorrow|Chart Relic/i.test(await $('content').innerText()))
  const cardProof=await $('card').getAttribute('data-proof')
  row.qr=cardProof
  if(mobile){
    await p.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}))
    await press('download')
    await p.locator('#savePreview').waitFor()
    const b64=await p.locator('#savePreview').evaluate(async img=>{
      const blob=await (await fetch(img.src)).blob()
      return new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)})
    })
    writeFileSync(dir+'/card.png',Buffer.from(b64,'base64'))
  }else{
    const downloading=p.waitForEvent('download')
    await press('download')
    const download=await downloading
    assert.equal(download.suggestedFilename(),'TRACE-'+String(row.id).padStart(4,'0')+'.png')
    await download.saveAs(dir+'/card.png')
  }
  const png=readFileSync(dir+'/card.png')
  assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),1500)
  // Capture the composed link without opening an external site or posting.
  await p.evaluate(()=>{
    window.open=(url,where,options)=>{
      window.attempt={url,where,options,active:navigator.userActivation.isActive}
      return null
    }
  })
  await press('post')
  await p.waitForFunction(()=>window.attempt)
  const attempt=await p.evaluate(()=>window.attempt)
  row.shareIntent=attempt.url
  assert(attempt.active,'X must open in the original click')
  await p.locator('#copyNote').filter({hasText:'Paste the card in X'}).waitFor()
  assert.equal(await $('post').textContent(),'Copied')
  assert(await p.evaluate(async()=>(await navigator.clipboard.read()).some(item=>item.types.includes('image/png'))))
  await capture('x-toast')
  assert.equal(await $('copyImage').textContent(),'Copy image')
  assert(await $('copyImage').isVisible())
  const note=await $('copyNote').boundingBox(),card=await $('card').boundingBox()
  row.artworkGap=note.y-card.y-card.height
  assert(row.artworkGap>0)
  const intent=new URL(row.shareIntent)
  assert(intent.searchParams.get('text').startsWith('Traced '+asset.ticker+' for 20s on TRACE'))
  assert.equal(intent.hostname,'twitter.com')
  assert.equal(intent.searchParams.get('url'),new URL(root).origin)
  assert(!/cluster=|customUrl=|_vercel_share|Draw Tomorrow/i.test(decodeURIComponent(row.shareIntent)))
  assert(intent.searchParams.get('text').includes('TRACE')&&intent.searchParams.get('text').includes('@magicblock'))
  assert(intent.searchParams.get('text').includes(result.score)&&intent.searchParams.get('text').includes(record.grade))
  await press('close')
  await p.locator('dialog').waitFor({state:'detached'})
  await press('proof')
  await p.waitForTimeout(1600)
  await p.screenshot({path:dir+'/proof-result.png',scale:'css'})
  row.links=await p.locator('#content a').evaluateAll(els=>els.map(e=>[e.textContent,e.href]))
  const proof=await $('content').innerText()
  for(const [key,value] of [['Owner',(row.transferred||record).owner],['Program',PROGRAM],['Relic',POOL[row.id-1].address]]){
    await press('copy'+key)
    await p.locator('#copy'+key+'[data-copied]').waitFor()
    assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),value)
  }
  assert.equal(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth),true)
  assert(record.published.every(n=>proof.includes(n.toString())))
  assert(record.actual.every(n=>proof.includes((n/1e8).toFixed(8))))
  assert(trajectory(record).predictions.every(n=>proof.includes((n/1e8).toFixed(8))))
  assert(proof.includes(POOL[row.id-1].address))
  const collisions=await p.evaluate(()=>Array.from(document.querySelectorAll('td+td')).some(td=>{
    const left=document.createRange(),right=document.createRange()
    left.selectNodeContents(td.previousElementSibling.firstChild)
    right.selectNodeContents(td.firstChild)
    return right.getBoundingClientRect().left-left.getBoundingClientRect().right<3
  }))
  assert(!collisions,'proof table is cramped')
  for(const title of ['Lock','Score','Delegation','Solana devnet program',...(row.transferred?['Transfer']:[])])assert(row.links.find(([n])=>n.startsWith(title)),title+' missing')
  assert.equal(row.links.find(([n])=>n.startsWith('Score'))[1],cardProof)
  const saved=await readRound(row.id)
  row.confirmations=[...saved.roundMs,...saved.transferMs.filter(Boolean)]
  assert.equal(row.confirmations.length,7+saved.transfers)
  // The backup relay may land a checkpoint before the browser submits it.
  // Report only real timings and keep all five scored deltas independent.
  assert(row.confirmations[0]>0&&row.confirmations.every(n=>n>=0&&n<=60000))
  assert.deepEqual(await p.locator('td:first-child .tick-ms').allTextContents(),
    saved.roundMs.slice(1).filter(Boolean).map(ms=>ms+' ms'))
  const proofDeltas=await p.locator('td:nth-child(3) .tick-ms').allTextContents()
  assert.equal(proofDeltas.length,5)
  assert(proofDeltas.every((s,i)=>Math.abs(parseFloat(s)-trajectory(saved).deltas[i])<=.00005))
  await press('close')
  await p.locator('dialog').waitFor({state:'detached'})
  await press(mobile?'home':'again')
  await state('idle')
  assert.equal(await $('chart').getAttribute('data-bounds'),null)
  assert.equal(row.relay?.ok,true,'background crank did not accept the signed sampling bundle')
  await p.goto(root+'?relic=2',{waitUntil:'domcontentloaded',timeout:25000})
  await state('void',18000)
  const failed=await capture('06-void')
  assert(!failed.score)
  assert.equal(await $('transfer').count(),0)
  assert.equal(await $('share').count(),0)
  assert.match(await $('dock').innerText(),/Round voided.*Missed/)
  const history=await ctx.newPage()
  history.setDefaultTimeout(15500)
  history.on('pageerror',e=>row.errors.push('saved '+e.message))
  history.on('console',m=>{if(m.type()==='error')row.errors.push('saved '+m.text().slice(0,200))})
  if(row.transferred){
    row.saved=await inspect(history,w,dir,false,row.id)
    assert.equal(row.saved[0].id,row.id,'new owner did not receive latest Relic')
  }else{
    await history.goto(root+'?relic='+row.id,{waitUntil:'domcontentloaded',timeout:25000})
    await history.locator('body[data-state=VIEWING_RELIC] #transfer:enabled').waitFor()
    assert.equal(await history.locator('#wallet').getAttribute('data-address'),record.owner)
    assert.equal(await history.locator('#chart').getAttribute('data-stroke'),draft.stroke)
  }
  await history.close()
  assert.equal(row.errors.length,0,'UI issues')
  row.pass=true
  log('PASS',row.id,record.score,record.grade,row.relay?.ok)
 }catch(e){
   row.pass=false;row.errors.push(e.message.slice(0,450))
   log('FAIL',row.errors.join(' / '))
   await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
   process.exitCode=1
 }finally{save(row,dir);await ctx.close()}
}
await browser.close()
