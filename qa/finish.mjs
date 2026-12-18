// Read-only cross-market QA. Live ER values supply charts, ranks, ownership
// and proofs. This adapter cannot sign. X and Explorer are never submitted to.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {previewUrl,authorize} from './preview.mjs'
import {receiver} from './history.mjs'
import {POOL,ER,PROGRAM,decode,fmt,explorer,point,rpc} from '../shared/protocol.mjs'
import {MARKETS,market,dollars} from '../shared/markets.mjs'
import {netMove,summarize} from '../shared/ranking.mjs'

const engine=process.env.ENGINE||'chromium',root=previewUrl()
const out='build/'+(process.env.MATRIX||'finish')+'/markets/'+engine
const cases=[[390,844],[360,780],[390,720],[1280,800],[1440,900]]
const only=process.argv.slice(2)
const reports=[]
const wallets=['Phantom','Solflare','Backpack','Jupiter']
const board=[]
for(let i=0;i<POOL.length;i+=75){
  const slots=POOL.slice(i,i+75)
  const {value}=await rpc('getMultipleAccounts',[slots.map(s=>s.address),fmt],9000)
  board.push(...slots.map((slot,j)=>({slot,record:decode(value[j],slot.id)})))
}
const summary=summarize(board)
function install({names,address,fakePaste}){
  window.calls=[]
  window.writes=[]
  window.open=(url,where,features)=>{window.composer={url,where,features};return null}
  if(fakePaste)Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async v=>{window.writes.push(v)},write:async data=>window.writes.push(data[0].types.join(','))
  }})
  const chains=['solana:devnet']
  window.addEventListener('wallet-standard:app-ready',event=>{
    const add=()=>event.detail.register(...names.map(name=>({
      name,chains,version:'1.0.0',features:{
        'standard:connect':{connect:async options=>{
          window.calls.push({name,options:options||null})
          if(sessionStorage.getItem('denied'))throw Error('Trust revoked')
          return {accounts:[{address,chains}]}
        }},
        'solana:signMessage':{signMessage:()=>{window.calls.push('sign');throw Error('read-only')}},
        'solana:signTransaction':{signTransaction:()=>{window.calls.push('tx');throw Error('read-only')}}
      }
    })))
    if(sessionStorage.getItem('slow'))setTimeout(add,1700)
    else add()
  })
}
function measure(){
  const $=s=>document.querySelector(s)
  const rect=s=>$(s).getBoundingClientRect()
  const chart=rect('#chart')
  return {
    height:innerHeight,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
    arena:rect('#arena').height,fold:$('#protocol').offsetTop,
    chart:[chart.x,chart.y,chart.width,chart.height],dock:rect('#dock').bottom,
    price:$('#price').textContent,ticker:document.body.dataset.asset,
    tip:$('#tip')?.clientHeight,scrollY
  }
}
function geometry(){
  const table=document.querySelector('#leaderboard')
  const rows=[...table.querySelectorAll('.leader')].map(button=>{
    const {y,height}=button.getBoundingClientRect()
    const child=s=>button.querySelector(s).getBoundingClientRect()
    const rank=child('.position'),svg=button.querySelector('.crest')
    return [button.dataset.relic,height,rank.x,rank.width,rank.y+rank.height/2-y-height/2,
      child('.asset-badge').x,child('.holder').x,child('.leader-score').right,
      button.scrollWidth-button.clientWidth,svg&&svg.getBoundingClientRect().width,
      svg&&svg.querySelector('text').textContent]
  })
  return {rows,overflow:document.documentElement.scrollWidth-innerWidth}
}
const browser=await (engine==='webkit'?webkit:chromium).launch()
try{
for(const [w,h] of cases){
 const size=w+'x'+h
 if(only.length&&!only.includes(size))continue
 const mobile=w<=600,dir=out+'/'+size
 mkdirSync(dir,{recursive:true})
 const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,locale:'en-US',colorScheme:'dark',deviceScaleFactor:mobile?2:1})
 await authorize(ctx)
 if(engine==='chromium')await ctx.grantPermissions(['clipboard-write','clipboard-read'],{origin:new URL(root).origin})
 await ctx.route('https://explorer.solana.com/**',r=>r.fulfill({status:200,body:'Explorer navigation boundary'}))
 const p=await ctx.newPage()
 await p.addInitScript(install,{names:wallets,address:receiver,fakePaste:engine==='webkit'})
 p.setDefaultTimeout(15500)
 const row={size,engine,root,errors:[],warnings:[],switches:[],reconnects:[],shots:[]}
 reports.push(row)
 const log=(...a)=>console.log(size,engine,...a)
 p.on('console',m=>{if(['warning','error'].includes(m.type()))row[m.type()+'s'].push(m.text().slice(0,150))})
 p.on('pageerror',e=>row.errors.push(e.message))
 const streams=new Map(MARKETS.map(m=>[m.id,new Map()])),history=new Map()
 const observe=info=>{
   for(const m of MARKETS){
     try{
       const quote=point(info,m.id)
       streams.get(m.id).set(quote.slot,quote.price)
       return
     }catch{}
   }
 }
 p.on('websocket',s=>s.on('framereceived',({payload})=>{
   try{observe(JSON.parse(payload).params.result.value)}catch{}
 }))
 p.on('response',async r=>{
   if(r.url()===ER+'/'&&r.request().method()==='POST'){
     const request=r.request().postDataJSON()
     if(request.method==='getMultipleAccounts'&&request.params[0].length===MARKETS.length+1){
       const data=await r.json().catch(()=>null)
       for(const entry of data?.result?.value?.slice(0,-1)??[])observe(entry)
     }
     return
   }
   if(new URL(r.url()).pathname!=='/api/history')return
   const data=await r.json().catch(()=>null)
   for(const row of Array.isArray(data)?data:[data]){
     if(row?.samples?.length)history.set(row.assetId,row.samples)
   }
 })
 const id=s=>p.locator('#'+s)
 const press=async loc=>mobile?loc.tap():loc.click()
 const tap=async s=>press(id(s))
 const state=async s=>p.locator('body[data-state="'+s+'"]').waitFor()
 const closed=()=>p.locator('dialog').waitFor({state:'detached'})
 const close=async()=>{await tap('close');await closed()}
 const shot=async(name,scale='css')=>{
   await p.waitForTimeout(235)
   await p.screenshot({path:dir+'/'+name+'.png',scale})
   row.shots.push(name)
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,name+' overflow')
 }
 async function view(which){
   await id('leaderboard').evaluate(el=>scrollTo(0,el.getBoundingClientRect().top+scrollY-26))
   await tap(which)
   await p.locator('#refreshBoard:enabled').waitFor()
   await shot(which,'device')
   const audit=await p.evaluate(geometry)
   const top=which==='topSnipers',data=top?summary.top:summary.recent
   const ids=await p.locator('.leader').evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.relic)))
   assert.deepEqual(ids,data.slice(0,10).map(r=>r.slot.id))
   assert.equal(audit.overflow,0)
   assert.equal(await p.locator('svg.crest').count(),top?3:0)
   assert.equal(await p.locator('[data-place]').count(),top?3:0)
   const x=audit.rows[0][2]
   for(const [i,[rid,height,left,width,off,asset,owner,right,overflow,crest,glyph]] of audit.rows.entries()){
     assert.equal(height,mobile?80:57)
     assert.equal(width,36)
     assert.equal(left,x)
     assert(Math.abs(off)<=.51)
     assert.equal(overflow,0)
     assert.equal(asset,owner)
     assert(asset>=left+width+6)
     assert.equal(crest,top&&i<3?32:null)
     assert.equal(glyph,top&&i<3?String(i+1):null)
     const item=p.locator('.leader').nth(i),r=data[i].record
     assert.equal(await item.locator('.asset-badge').innerText(),market(r.assetId).ticker)
     assert.equal(await item.locator('.grade-badge').textContent(),r.grade)
     assert.equal(await item.locator('.leader-score').innerText(),(r.score/100).toFixed(2)+'%')
     const move=Number((await item.locator('.move').innerText()).split(' ')[0])
     assert(Math.abs(move-netMove(r))<=.0501)
     if(!top)assert.equal(await item.locator('.position').textContent(),'#'+rid.padStart(4,'0'))
   }
   row[which]=audit
   if(!mobile&&top){
     const first=p.locator('.leader').first()
     await first.hover()
     await shot('hover')
     assert.match(await first.locator('.crest').evaluate(el=>getComputedStyle(el).filter),/brightness/)
     await p.mouse.move(1,1)
   }
 }
 try{
   await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
   await p.locator('body[data-ready] #chart[data-history-ready=true]').waitFor({timeout:26000})
   await p.locator('.leader').first().waitFor()
   await p.evaluate(()=>document.fonts.ready)
   const guest=await id('wallet').getAttribute('data-address')
   const display=await p.evaluate(measure)
   row.idle=display
   assert.equal(display.arena,h)
   assert.equal(display.fold,h)
   assert.equal(display.scrollY,0)
   assert(display.dock<=h&&display.overflow===0)
   assert.equal(await p.locator('#markets button').count(),4)
   assert.equal(await p.locator('#markets button').evaluateAll(nodes=>new Set(nodes.map(el=>el.offsetTop)).size),1)
   for(const m of MARKETS){
     if(m.ticker!=='SOL')await press(p.locator('[data-market='+m.ticker+']'))
     await p.locator('body[data-ready][data-asset='+m.ticker+'] #chart[data-history-ready=true]').waitFor({timeout:26000})
     await shot(m.ticker)
     const metrics=await p.evaluate(measure)
     assert.deepEqual(metrics.chart,display.chart)
     assert.equal(metrics.ticker,m.ticker)
     assert.equal(await p.locator('#markets [aria-pressed=true]').innerText(),m.ticker)
     assert.equal(await id('actualLabel').innerText(),'Live '+m.ticker)
     const prices=streams.get(m.id)
     const ticks=history.get(m.id)
     assert(ticks?.length>5&&ticks.every((v,i)=>!i||v.time>=ticks[i-1].time))
     let matched=false
     for(let i=0;i<20&&!matched;i++){
       const price=await id('price').textContent()
       matched=[...prices.values()].slice(-45).some(v=>'$'+dollars(v,m.id).toFixed(m.id<3?2:4)===price)
       if(!matched)await p.waitForTimeout(80)
     }
     assert(prices.size&&matched,'display did not match '+m.ticker+' live ER bytes')
     row.switches.push({ticker:m.ticker,price:metrics.price,history:ticks.length,received:prices.size})
   }
   // Switch before the last history fetch completes. Neither a late response
   // nor a late accountSubscribe may restore the previous quote.
   await p.evaluate(()=>{for(const t of ['BTC','ETH','HYPE','BTC'])document.querySelector('[data-market='+t+']').click()})
   await p.locator('body[data-ready][data-asset=BTC] #chart[data-history-ready=true]').waitFor({timeout:26000})
   await p.waitForTimeout(460)
   assert.equal(await id('actualLabel').innerText(),'Live BTC')
   await id('chart').focus()
   await p.keyboard.press('ArrowUp')
   await state('drawing')
   row.drawing=await p.evaluate(measure)
   assert.deepEqual(row.drawing.chart,display.chart)
   assert(row.drawing.tip>=20)
   for(let i=0;i<4;i++)await p.keyboard.press('ArrowRight')
   await state('ready')
   row.ready=await p.evaluate(measure)
   assert.deepEqual(row.ready.chart,display.chart)
   assert(row.ready.tip>=20)
   await tap('clear')
   await state('idle')
   assert.equal(await id('minted').textContent(),String(summary.top.length))
   assert.equal(await id('rate').textContent(),Number(summary.rate.toFixed(1))+'%')
   assert.equal(await id('latency').textContent(),Math.round(summary.latency)+' ms')
   assert.equal(await id('topScore').textContent(),(summary.top[0].record.score/100).toFixed(2)+'%')
   row.kpis=await p.locator('.kpis>div').allTextContents()
   const footer=await p.locator('footer a').evaluateAll(nodes=>nodes.map(el=>[el.href,el.target,el.rel]))
   assert.deepEqual(footer.map(x=>x[0]),['https://solana.com/','https://magicblock.gg/','https://www.pyth.network/',explorer(PROGRAM,'address',true),explorer(PROGRAM,'address'),'https://github.com/momimba/trace'])
   assert(footer.every(x=>x[1]==='_blank'&&x[2]==='noopener noreferrer'))
   await id('protocol').evaluate(el=>el.scrollIntoView())
   await shot('protocol')
   await p.locator('footer').evaluate(el=>el.scrollIntoView())
   await shot('footer')
   await view('topSnipers')
   await press(p.locator('.leader').first())
   await state('VIEWING_RELIC')
   await p.waitForFunction(()=>scrollY===0)
   assert.equal(p.url(),root+'?relic='+summary.top[0].slot.id)
   await shot('topInspect')
   assert.equal(await p.locator('#ownership,#transfer,#transferred').count(),0)
   assert.deepEqual(await p.locator('#dock .actions>*').allTextContents(),['Share','Live chart'])
   assert.equal(await p.locator('.owner-pill').count(),1)
   await tap('proof')
   await p.locator('.tx-row .copy-tx').first().waitFor()
   await shot('topProof')
   await close()
   await tap('home')
   await state('idle')
   assert.equal(p.url(),root)
   await view('recentRelics')
   if(w===390&&h===844){
     const ids=[]
     for(let i=0;i<Math.ceil(summary.top.length/10);i++){
       ids.push(...await p.locator('.leader').evaluateAll(nodes=>nodes.map(el=>+el.dataset.relic)))
       if(await id('nextPage').isDisabled())break
       await tap('nextPage')
     }
     assert.deepEqual(ids,summary.recent.map(v=>v.slot.id))
     row.paginated=ids.length
     await tap('recentRelics')
   }
   const selected=board.find(v=>v.slot.id===162),r=selected.record
   let item=p.locator('[data-relic="162"]')
   while(!await item.count()&&await id('nextPage').isEnabled())await tap('nextPage')
   await press(item)
   await state('VIEWING_RELIC')
   await p.waitForFunction(()=>scrollY===0)
   assert.deepEqual(await p.locator('#dock .actions>*').allTextContents(),['Share','Live chart'])
   assert.equal(await p.locator('#ticketHead .asset-badge').textContent(),market(r.assetId).ticker)
   await shot('nonOwner')
   await tap('proof')
   await p.locator('.tx-row').nth(3).waitFor()
   await shot('timedProof')
   assert.equal(await p.locator('.tick-ms').count(),6)
   assert.deepEqual(await p.locator('.tick-ms').allTextContents(),r.roundMs.slice(1).map(n=>n+' ms'))
   assert((await id('content').innerText()).includes(r.transferMs[0]+' ms'))
   assert.equal(await id('valueOwner').textContent(),r.owner)
   await p.locator('.tx-row').evaluateAll(list=>{
     for(const el of list){
       const a=el.querySelector('a'),btn=el.querySelector('button'),tx=btn.dataset.signature
       if(!a.href.includes('/tx/'+tx+'?cluster=custom')||a.target!=='_blank'||a.rel!=='noopener noreferrer'||!a.textContent.includes(tx.slice(0,5)+'…'+tx.slice(-5))||!btn.textContent.includes('Copy TX'))throw Error('Incorrect TX action')
     }
   })
   const transfer=p.locator('.tx-row').filter({hasText:'Transfer ·'}),copy=transfer.locator('button')
   const sig=await copy.getAttribute('data-signature')
   await press(copy)
   await copy.filter({hasText:'Copied'}).waitFor()
   assert.equal(await p.evaluate(async fake=>fake?window.writes.at(-1):await navigator.clipboard.readText(),engine==='webkit'),sig)
   const original=p.url()
   const next=ctx.waitForEvent('page')
   await press(transfer.locator('a'))
   const popup=await next
   await popup.waitForURL(explorer(sig))
   assert.equal(await popup.evaluate(()=>window.opener===null),true)
   await popup.close()
   assert.equal(p.url(),original)
   assert(await p.locator('dialog[open][data-panel=proof]').count())
   row.transfer={copied:true,isolated:true,source:original,href:explorer(sig)}
   await close()
   await tap('share')
   await p.locator('#copyImage:enabled').waitFor()
   await id('sheet').evaluate(el=>Promise.allSettled(el.getAnimations().map(a=>a.finished)))
   const before=await id('copyImage').boundingBox()
   await tap('post')
   await p.waitForFunction(()=>!!window.composer)
   await shot('xFeedback')
   const {url,features,where}=await p.evaluate(()=>window.composer)
   assert.equal(where,'_blank')
   assert.equal(features,'noopener,noreferrer')
   assert(new URL(url).searchParams.get('text').startsWith('Traced HYPE for 20s on TRACE'))
   assert.equal(new URL(url).searchParams.get('url'),new URL(root).origin)
   assert.equal(await id('card').getAttribute('data-asset'),'HYPE')
   assert((await id('copyNote').textContent()).includes('Paste the card in XOpen X'))
   assert.equal(await id('post').textContent(),'Copied')
   assert.equal(await id('copyImage').textContent(),'Copy image')
   const note=await id('copyNote').boundingBox(),after=await id('copyImage').boundingBox()
   assert(note.y+note.height<=after.y+.1)
   assert(Math.abs(before.y-after.y)<.51,'copy button moved from '+before.y+' to '+after.y)
   await tap('copyImage')
   await p.locator('#copyImage[data-copied]').waitFor()
   await close()
   await tap('home')
   await state('idle')
   for(const [i,name] of wallets.entries()){
     await tap('wallet')
     await tap('ext'+i)
     await closed()
     assert.equal(await id('wallet').getAttribute('data-address'),receiver)
     if(w===390&&h===844&&i===3)await p.evaluate(()=>sessionStorage.setItem('slow','1'))
     await p.goto(root+'?relic=145',{waitUntil:'domcontentloaded',timeout:33000})
     await state('VIEWING_RELIC')
     await p.locator('#wallet[data-address="'+receiver+'"]').waitFor()
     await p.locator('#transfer').waitFor()
     await p.evaluate(()=>sessionStorage.removeItem('slow'))
     const calls=await p.evaluate(()=>window.calls)
     assert.deepEqual(calls,[{name,options:{silent:true,onlyIfTrusted:true}}])
     row.reconnects.push(calls[0])
     if(!i){
       await shot('restored')
       await tap('recentRelics')
       await p.locator('.holder b').first().waitFor()
       await shot('ownedRows')
       await p.evaluate(()=>scrollTo(0,0))
       await tap('share')
       await p.locator('#copyImage:enabled').waitFor()
       await tap('post')
       await p.waitForFunction(()=>!!window.composer)
       await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
       assert.equal(await id('wallet').getAttribute('data-address'),receiver)
       await close()
     }
     if(i===wallets.length-1){
       await p.evaluate(()=>sessionStorage.setItem('denied','1'))
       await p.reload({waitUntil:'domcontentloaded',timeout:33000})
       await state('VIEWING_RELIC')
       assert.equal(await id('wallet').getAttribute('data-address'),guest)
       assert.equal(await p.locator('#transfer,#transferred').count(),0)
       assert.deepEqual(await p.evaluate(()=>window.calls),calls)
       await p.evaluate(()=>{sessionStorage.removeItem('denied');document.dispatchEvent(new Event('visibilitychange'))})
       await p.locator('#transfer').waitFor()
     }
     await tap('wallet')
     await tap('disconnect')
     await closed()
     assert.equal(await p.evaluate(()=>localStorage.getItem('trace.devnet.provider')),null)
     assert.equal(await id('wallet').getAttribute('data-address'),guest)
     assert.equal(await p.locator('#transfer,#transferred,#ownership').count(),0)
   }
   assert.deepEqual(row.errors,[])
   row.pass=true
   log('PASS',row.switches.map(m=>m.ticker+' '+m.history),row.reconnects.length,'providers',row.shots.length,'captures')
 }catch(error){
   row.pass=false
   row.failure=error.stack?.slice(0,750)
   log('FAIL',row.failure,row.errors)
   await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
   process.exitCode=1
 }finally{
   writeFileSync(out+'/checks.json',JSON.stringify(reports,null,2)+'\n')
   await ctx.close()
 }
}
}finally{await browser.close()}
