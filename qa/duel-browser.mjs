// The live flag is mandatory. Only the local preview or a validated,
// explicitly selected trace-duel-v11 preview URL can be exercised here.
import assert from 'node:assert/strict'
import {writeFileSync,existsSync} from 'node:fs'
import {build} from 'esbuild'
import {players,pause,hosted,root,visit,guest,isolated} from './duel-browser-helpers.mjs'
import {rankPair,validateLock} from '../duel/contract.mjs'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {bpsText} from '../shared/display.mjs'
import {ER,explorer,point} from '../shared/protocol.mjs'
import {watch,measure,checkReveal} from './duel-frames.mjs'
import {watchTiming,readTiming,checkTiming} from './duel-timing.mjs'
import {clipboard,checkShare} from './duel-share.mjs'

const label=process.argv[2]
assert(/^[a-z0-9-]+$/.test(label))
const miss=process.argv.includes('--void')
const count=process.argv.includes('--three')?3:1
const away=process.argv.includes('--away')
const swing=process.argv.includes('--swing')
const rc=process.argv.includes('--rc')
const blockER=isolated&&process.argv.includes('--blocked')
if(rc)assert((guest||isolated)&&hosted&&count===1&&!miss&&!away)
assert(process.argv.includes('--live')&&(!miss||!hosted&&count===1))
const dir='build/qa-'+label
assert(!existsSync(dir+'/started'),'Choose a new log directory for a fresh attempt')
const {a,b,create,errors,browser,invite}=await players(dir)
const consoleErrors=[]
if(rc)for(const [seat,{p}] of [a,b].entries()){
  await watch(p)
  await watchTiming(p)
  await clipboard(p)
  p.on('console',msg=>{
    if(msg.type()==='error'){
      const {url}=msg.location()
      // Avoid recording the URL query or any room credential.
      consoleErrors.push({seat,origin:url?.startsWith('https:')?new URL(url).origin:'page',
        type:msg.text().match(/\b(?:[45]\d\d|ERR_[A-Z_]+)\b/)?.[0]??'error'})
    }
  })
}
const write=(name,body)=>writeFileSync(name,JSON.stringify(body,null,2)+'\n')
write(dir+'/started',{at:new Date(),root})
const {outputFiles}=await build({stdin:{contents:`
  import {deviceWallet} from './web/wallet.ts'
  import {accessBytes,predictionBytes} from './duel/contract.mjs'
  window.tryEdit=async ({scope,seat,mine})=>{
    const wallet=await deviceWallet()
    const offsets=mine.slice()
    offsets[3]+=offsets[3]>=0?-1:1
    const signed=await wallet.sign(await predictionBytes(scope,seat,offsets))
    const b={id:scope.id,wallet:wallet.address,action:'lock',at:Date.now()}
    const {signature:proof}=await wallet.sign(accessBytes(b))
    const res=await fetch('/api/duel',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...b,proof,lock:{offsets,signature:signed.signature}})})
    return {status:res.status,error:(await res.json()).error}
  }
`,resolveDir:process.cwd()},bundle:true,format:'iife',platform:'browser',write:false})
let active
function observe(ctx,seat){
  const p=ctx.p
  p.on('response',async res=>{
    const row=active
    if(!row||res.url()!==root+'api/duel')return
    const data=await res.json().catch(()=>null)
    if(!data)return
    if(!res.ok()){
      if(data.error!=='locked')row.problems.push([seat,res.status(),data.error])
      return
    }
    const last=row.views[seat].at(-1)
    if(data.phase!==last?.phase||data.actual?.length!==last?.actual?.length)
      console.log(row.name,seat,data.phase,data.actual?.length??'',data.why??'')
    row.views[seat].push(data)
    if(data.mine&&!row.own[seat])row.own[seat]=data.mine
    if(data.phase==='result')row.final[seat]=data
  })
}
observe(a,0);observe(b,1)

async function attemptEdit(player,seat){
  const view=active.views[seat].findLast(x=>x.mine)
  assert(view?.mine)
  await player.p.addScriptTag({content:outputFiles[0].text})
  const outcome=await player.p.evaluate(state=>window.tryEdit(state),view)
  assert.deepEqual(outcome,{status:409,error:'locked'})
  active.edits[seat]=outcome
}
async function draw(player,seat,iteration){
  const p=player.p,el=p.locator('#duelChart')
  if(swing&&iteration===count-1&&seat===0){
    const box=await el.boundingBox()
    // A flat opening followed by a strong bullish prediction. No feed
    // values are used to pick the shape or changed during the test.
    const dot=f=>[box.x+38+f*(box.width-100),box.y+box.height*(.49-.3*Math.min(1,Math.max(0,(f-.4)*5)))]
    await p.mouse.move(...dot(0));await p.mouse.down()
    for(let i=1;i<=40;i++)await p.mouse.move(...dot(i/40))
    await p.mouse.up()
  }else if(seat===1&&(iteration===1||rc)){
    const box=await el.boundingBox()
    const ctx=await player.context.newCDPSession(p)
    const touch=async (type,x,y)=>ctx.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})
    const dot=f=>[box.x+20+f*(box.width-60),box.y+box.height*.50-41*Math.sin(f*7)+16*Math.sin(f*13)]
    await touch('touchStart',...dot(0))
    for(let i=1;i<=38;i++)await touch('touchMove',...dot(i/38))
    await touch('touchEnd',0,0)
    await ctx.detach()
  }else if(seat===0&&iteration!==2){
    const box=await el.boundingBox()
    const dot=f=>[box.x+38+f*(box.width-100),box.y+box.height*(.5+.15*Math.sin(f*6+iteration)+.075*Math.sin(f*10))]
    await p.mouse.move(...dot(0));await p.mouse.down()
    for(let i=1;i<=44;i++)await p.mouse.move(...dot(i/44))
    await p.mouse.up()
  }else{
    const paths=swing&&iteration===count-1?['Up','Right','Down','Right','Right']:
      seat===0?['Up','Up','Down','Down','Right']:iteration===2?
      ['Right','Down','Down','Up','Up']:['Down','Up','Right','Down','Up']
    for(const key of paths)await el.press('Arrow'+key)
  }
  await p.locator('#seal:enabled').waitFor({timeout:4000})
  await pause(225)
  await player.shot(active.name+'-ready')
}
function privacy(row){
  for(const [seat,views] of row.views.entries()){
    const pre=views.filter(x=>x.phase!=='result')
    assert(pre.length>=4)
    for(const x of pre){
      if(x.quote)point(x.quote)
      for(const field of Object.keys(x))assert(['phase','seat','expires','scope','locked','mine','t0','published','actual','now','why','pairsLeft','quote'].includes(field)||
        (field==='guest'&&seat===0&&x.phase==='waiting'),'Early field '+field)
      if(x.scope)for(const field of Object.keys(x.scope))assert(['id','wallets','deadline','binding'].includes(field))
      if(x.mine)assert.deepEqual(x.mine,row.own[seat])
      if(x.actual)assert.equal(x.published.length,x.actual.length)
      if(row.own[1-seat])assert(!JSON.stringify(x).includes(JSON.stringify(row.own[1-seat])),'Leaked opposing curve')
      if(row.final[seat])for(const field of [row.final[seat].result.locks[1-seat].signature,row.final[seat].result.receipts.lock,...row.final[seat].result.slots.map(s=>s.address)])assert(!JSON.stringify(x).includes(field))
    }
  }
}

async function play(i){
  const name=count===1?label:label+'-'+(i+1)
  active={name,views:[[],[]],own:[],final:[],edits:[],problems:[]}
  const row=active
  const url=await invite(name)
  row.id=url.split('#')[1]
  assert.deepEqual(row.views[0].at(-1).scope,row.views[1].at(-1).scope)
  const {wallets}=row.views[0].at(-1).scope
  assert.notEqual(wallets[0],wallets[1])
  console.log('Wallets',...wallets)
  if(i===0&&!isolated){
    const extra=await create(360,780)
    await visit(extra.p,url)
    await extra.p.getByRole('heading',{name:'This duel is full'}).waitFor()
    await extra.shot(name+'-full')
    await extra.context.close()
  }
  await Promise.all([draw(a,0,i),draw(b,1,i)])
  await a.p.locator('#seal').click()
  await a.p.getByRole('heading',{name:'Waiting for rival…'}).waitFor()
  await a.shot(name+'-locked')
  if(isolated){
    const locked=row.views[0].at(-1)
    if(blockER){
      await a.context.routeWebSocket(ER.replace('https:','wss:')+'/**',()=>{})
      await a.context.route(ER+'/**',()=>{})
    }
    await a.p.reload({waitUntil:'domcontentloaded'})
    await a.p.getByRole('heading',{name:'Waiting for rival…'}).waitFor()
    assert.deepEqual(row.views[0].at(-1).mine,locked.mine)
    assert.deepEqual(row.views[0].at(-1).scope,locked.scope)
    await a.shot(name+'-locked-again')
  }
  // The rejection path is covered in the adversarial series. Exercise
  // a normal interaction here without intentionally producing HTTP 409s.
  if(!rc)await attemptEdit(a,0)
  await b.p.getByText('Opponent locked').waitFor()
  assert(!row.views[1].at(-1).mine)
  await b.p.locator('#seal').tap()
  await Promise.all([a.at('live'),b.at('live')])
  if(!rc)await attemptEdit(b,1)
  const first=row.views[1].find(v=>v.phase==='live')
  if(rc){
    await Promise.all([a,b].map(async ctx=>{
      await ctx.p.waitForSelector('#duelChart[data-checkpoint="1"]',{timeout:12000})
      await pause(105)
      await ctx.shot(name+'-impact')
    }))
    await pause(480)
  }else await pause(4950)
  await Promise.all([a.shot(name+'-live'),b.shot(name+'-live')])
  const before=rc?await measure(b.p):undefined
  const beforeTiming=rc?await readTiming(b.p):undefined
  if(rc)write(dir+'/phone-before.json',beforeTiming)
  if(away){
    await Promise.all([a.p.goto('about:blank'),b.p.goto('about:blank')])
    await pause(8200)
    await visit(b.p,url)
  }else await b.p.reload({waitUntil:'domcontentloaded'})
  await b.at('live')
  assert.equal(await b.p.locator('#seal').isVisible(),false)
  const restored=row.views[1].at(-1)
  assert.deepEqual(restored.mine,row.own[1])
  assert.equal(restored.t0,first.t0)
  assert.equal(restored.seat,first.seat)
  await b.shot(name+'-reconnect')
  if(away){
    await b.p.waitForSelector('body:is([data-phase="result"],[data-phase="void"])',{timeout:44000})
    await visit(a.p,url)
  }
  for(const ctx of [a,b])await ctx.p.waitForSelector('body:is([data-phase="result"],[data-phase="void"])',{timeout:44000})
  const phases=await Promise.all([a,b].map(ctx=>ctx.p.getAttribute('body','data-phase')))
  privacy(row)
  if(miss){
    assert.deepEqual(phases,['void','void'])
    for(const ctx of [a,b]){
      await ctx.shot(name+'-void')
      assert.match(await ctx.p.locator('#inviteBody').innerText(),/checkpoint/)
      assert(await ctx.p.locator('#newRoom').isVisible())
      assert(await ctx.p.locator('#showProof').isHidden())
    }
    write(dir+'/void.json',{id:row.id,wallets,preRevealResponses:row.views.map(a=>a.length)})
    await b.p.locator('#newRoom').tap()
    // Both local pairs are single-use. An exhausted local test partition
    // is also a clear recovery state.
    await b.p.locator('body:is([data-phase=waiting],[data-phase=stopped])').waitFor()
    console.log('Both players saw void',row.id)
    return
  }
  assert.deepEqual(phases,['result','result'])
  if(rc)await Promise.all([a,b].map(ctx=>ctx.p.waitForSelector('body[data-winner]')))
  await pause(rc?420:1100)
  const [av,bv]=row.final
  assert.equal(av.seat,0);assert.equal(bv.seat,1)
  assert.equal(av.scope.id,row.id)
  assert.deepEqual(av.scope,bv.scope)
  const {locks,records,ranking,receipts,slots,salt}=av.result
  if(isolated)assert.deepEqual(slots.map(s=>s.id),[11000043,11000044])
  const exportPath='build/duel-'+name+'.json'
  write(exportPath,{scope:av.scope,locks,records,ranking,slots,salt,receipts})
  const frames=rc?[await measure(a.p),before,await measure(b.p)]:undefined
  let timings
  if(rc){
    const laptop=await readTiming(a.p),phone=await readTiming(b.p)
    // Reload restores earlier checks without playing them a second time.
    // Preserve each first observation on its own page's performance clock.
    phone.points=[...beforeTiming.points,...phone.points.filter(p=>!beforeTiming.points.some(b=>b.i===p.i))]
    timings={room:row.id,laptop,phone}
    write(dir+'/timing.json',timings)
    for(const device of [laptop,phone])
      console.log('Confirmation ms',device.points.map(p=>p.paint),'after acceptance',device.points.map(p=>p.acceptToPaint),'cyan',device.cyan)
    write(dir+'/performance.json',{frames,consoleErrors})
    await Promise.all([a,b].map(ctx=>ctx.shot(name+'-reveal')))
    await Promise.all([a,b].map(ctx=>ctx.p.waitForSelector('#shareDuel:enabled',{timeout:79000})))
    assert(row.final.every(v=>v.result.receipts.complete))
    Object.assign(receipts,row.final[0].result.receipts)
    assert.deepEqual(receipts,row.final[1].result.receipts)
    write(exportPath,{scope:av.scope,locks,records,ranking,slots,salt,receipts})
  }
  assert.deepEqual(records,bv.result.records)
  assert.deepEqual(ranking,bv.result.ranking)
  assert.equal(receipts.lock,bv.result.receipts.lock)
  assert.deepEqual(receipts.samples,bv.result.receipts.samples)
  assert.deepEqual(rankPair(records,locks),ranking)
  for(const [seat,lock] of locks.entries()){
    assert.deepEqual(lock.offsets,row.own[seat])
    await validateLock(av.scope,seat,lock)
    for(const v of row.views[seat].filter(x=>x.phase==='live')){
      assert.equal(v.t0,records[0].t0)
      assert.deepEqual(v.actual,records[0].actual.slice(0,v.actual.length))
      assert.deepEqual(v.published,records[0].published.slice(0,v.published.length))
    }
  }
  const {focus:decisive,points}=compareCheckpoints(av.result)
  const cards=[],proofLinks=[]
  for(const [seat,ctx] of [a,b].entries()){
    const p=ctx.p
    await ctx.check('result')
    await ctx.shot(name+'-result')
    const title=await p.locator('#matchTitle').innerText()
    assert(title.startsWith(ranking.winner===null?'Draw':ranking.winner===seat?'You won':'You lost'))
    assert.equal(await p.locator('#checks button[aria-pressed=true] span').innerText(),'+'+decisive*4+'s')
    for(let k=1;k<=5;k++){
      await p.locator('#checks button').nth(k-1).click()
      const s=await p.locator('#pointSummary').innerText()
      const {leader,margin}=points[k-1]
      const lead=await p.textContent('.checkpoint-lead')
      assert(lead.includes('Lead through +'+k*4+'s'))
      assert.equal(s.includes('Error at +'+k*4+'s'),p.viewportSize().width>720)
      assert(lead.includes(leader===null?'Level':(leader===seat?'You':'Opponent')+' by '+marginText(margin)))
      assert(s.includes(bpsText(ranking.players[seat].deltas[k-1])))
      assert(s.includes(bpsText(ranking.players[1-seat].deltas[k-1])))
    }
    await p.locator('#showProof').click()
    await pause(210)
    await ctx.shot(name+'-proof')
    assert.equal(await p.locator('#proofBody details[open]').count(),0)
    await p.locator('#proofBody summary').click()
    assert((await p.locator('#proofBody').innerText()).includes(row.id))
    if(blockER&&seat===0){
      assert((await p.innerText('#proofBody')).includes('via room relay'))
      assert(row.views[0].some(v=>v.witness?.length===2))
      const observed=row.views[0].filter(v=>v.phase==='live'&&v.quote).map(v=>point(v.quote).slot)
      assert(new Set(observed).size>5,'Missing live SOL updates through the fallback')
      console.log('Relayed SOL observations',new Set(observed).size)
    }
    assert(await p.locator('#duelProof').evaluate(x=>x.scrollWidth<=x.clientWidth+1))
    const links=await p.locator('#proofBody a').evaluateAll(as=>as.map(a=>a.href))
    for(const sig of [receipts.lock,...receipts.samples])assert(links.some(link=>link.includes(sig)))
    if(rc){
      for(const [i,s] of slots.entries()){
        for(const target of [explorer(s.address,'address'),explorer(s.delegation,'tx',true),
          explorer(receipts.commits[i]),explorer(receipts.snapshots[i],'tx',true)])assert(links.includes(target))
      }
      assert(links.every(link=>new URL(link).origin==='https://explorer.solana.com'))
      proofLinks.push([...links].sort())
      const key=p.locator('.proof-player [data-copy]').first()
      await key.click()
      await key.filter({hasText:'Copied'}).waitFor()
      assert.equal(await p.evaluate(()=>window.textCopied),wallets[seat])
      await ctx.shot(name+'-wallet')
    }
    await p.locator('#hideProof').click()
    if(rc){
      await p.locator('#checks button').nth(decisive-1).click()
      await pause(300)
      cards.push(await checkShare(p,dir,name+(seat?'-phone':'-desktop'),slots[seat]))
      write(dir+'/results.json',cards)
      if(seat){
        await p.setViewportSize({width:360,height:780})
        await pause(330)
        await ctx.check('narrow result')
        await ctx.shot(name+'-result')
        await p.locator('#showProof').tap()
        await pause(220)
        assert(await p.locator('#duelProof').evaluate(x=>x.scrollWidth<=x.clientWidth+1))
        await ctx.shot(name+'-proof')
        await p.locator('#hideProof').tap()
        await p.setViewportSize({width:390,height:844})
      }
    }
  }
  await b.p.reload({waitUntil:'domcontentloaded'})
  await b.at('result')
  assert.deepEqual(row.final[1].result.ranking,ranking)
  assert.equal(row.final[1].result.receipts.lock,receipts.lock)
  await pause(300)
  if(rc){
    assert.deepEqual(proofLinks[0],proofLinks[1])
    assert.equal((await measure(b.p)).runs,undefined)
    await b.shot(name+'-restored')
    write(dir+'/performance.json',{frames,consoleErrors,proofLinks})
    if(isolated){
      const extra=await create(360,780)
      await visit(extra.p,url)
      await extra.p.getByRole('heading',{name:'This duel is full'}).waitFor()
      await extra.shot(name+'-full')
      await visit(extra.p,root+'duel.html#new')
      await extra.at('capacity')
      await extra.shot(name+'-capacity')
      await extra.context.close()
    }
  }
  privacy(row)
  assert.deepEqual(row.problems,[])
  const summary={id:row.id,url:root,guest,away,engine:browser.browserType().name(),slots:slots.map(s=>s.id),wallets,edits:row.edits,
    preRevealResponses:row.views.map(a=>a.filter(v=>v.phase!=='result').length),
    progress:row.views.map(a=>[...new Set(a.filter(v=>v.phase==='live').map(v=>v.actual.length))]),
    reconnect:{seat:1,t0:restored.t0,accepted:restored.actual.length,restoredResult:true},
    verifiedPoints:5,errors:row.problems,ranking,lock:receipts.lock}
  write(dir+'/'+name+'-measurements.json',summary)
  if(rc){
    console.log('Runner',frames.map(f=>({fps:f.avgFps,reveal:f.revealMs,markers:f.markers,head:f.turns,rings:f.rings})),consoleErrors)
    checkReveal(frames[0]);checkReveal(frames[2])
    assert.deepEqual(frames[0].markers,[1,2,3,4,5])
    assert.deepEqual([...before.markers,...frames[2].markers],[1,2,3,4,5])
    assert.deepEqual(frames[0].pills.map(v=>v.point),[1,2,3,4,5])
    assert.deepEqual([...before.pills,...frames[2].pills].map(v=>v.point),[1,2,3,4,5])
    assert(frames.every(f=>f.turns>30&&f.rings===0&&!f.cyanEarly))
    assert.deepEqual(consoleErrors,[])
    if(isolated&&!blockER){
      checkTiming(timings.laptop)
      checkTiming(timings.phone)
    }
  }
  console.log('PASS',name,row.id,'winner',ranking.winner,'margin',ranking.margin,'slots',summary.slots,'pre-reveal responses',summary.preRevealResponses,'errors',row.problems)
  await Promise.all([a.p.goto('about:blank'),b.p.goto('about:blank')])
}
try{
  for(let i=0;i<count;i++)await play(i)
  assert.deepEqual(errors,[])
}catch(e){
  console.log('UI errors',errors,'HTTP errors',active?.problems)
  await Promise.allSettled([a.shot('issue'),b.shot('issue')])
  throw e
}finally{await browser.close()}
