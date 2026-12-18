import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {ER,FEED,CLOCK,fmt,localSign,makeKey,POOL,PROGRAM} from '../shared/protocol.mjs'
import {emptySlots} from '../duel/availability.mjs'
import {trajectory} from '../shared/scoring.mjs'
import {accessBytes,checkView,matchPair,rankPair,predictionBytes,strokeFor,validateLock} from '../duel/contract.mjs'
import {guestInvite} from '../duel/invite.mjs'
import {localPairs,previewPairs,qaPairs,publicPairs,qaLedger,publicLedger,testSoloPool} from '../duel/inventory.mjs'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import {pairReadDelay,refineClock} from '../duel/er.mjs'
import {followResult,observeNext} from '../duel/observe.mjs'
import {ledger,sqliteStore} from '../duel/store.mjs'
import {INVITE_MS,LOCK_MS,expire,roomService,playerView} from '../duel/rooms.mjs'
import {audit} from '../qa/duel-verify.mjs'
import {withDuelEntry} from '../duel/landing.mjs'
import api,{handler,supplement} from '../api/duel.mjs'
import {L1} from '../scripts/rpc.mjs'
import oracle from './eu-v3.json' with {type:'json'}
import gate from '../qa/duel-evidence/gate-receipt.json' with {type:'json'}
import inventory from '../duel/slots.json' with {type:'json'}
import missed from '../qa/duel-evidence/missing-receipt.json' with {type:'json'}
import comeback from '../qa/duel-evidence/guest-3-receipt.json' with {type:'json'}
import recorded from '../qa/duel-evidence/public-90631d-receipt.json' with {type:'json'}

const pool=inventory.duel.slice(2,6)
const id='abcde12345'.repeat(3)+'88'

test('solo landing adds a single unguarded entry after the draw prompt and limits overrides to the preview',()=>{
  const solo='<head></head><section id="dock" aria-label="Round controls"></section><footer></footer>'
  for(const preview of [true,false]){
    const page=withDuelEntry(solo,preview)
    assert.match(page,/<\/section>\s*<a id="createDuel"(?: data-preview)? href="\/duel.html#new">Create duel<\/a><footer>/)
    assert.equal(page.includes(' data-preview'),preview)
    assert.throws(()=>withDuelEntry(page,preview))
  }
})

test('duel function is off outside Preview without explicit release approval',async t=>{
  const old={...process.env}
  t.after(()=>{for(const key of ['VERCEL_ENV','TRACE_DUEL_RELEASE']){
    if(key in old)process.env[key]=old[key]
    else delete process.env[key]
  }})
  const status=async()=> (await api.fetch(new Request('http://localhost/api/duel'))).status
  process.env.VERCEL_ENV='production'
  delete process.env.TRACE_DUEL_RELEASE
  assert.equal(await status(),404)
  process.env.TRACE_DUEL_RELEASE='approved-v11'
  assert.equal(await status(),405)
  process.env.VERCEL_ENV='development'
  assert.equal(await status(),404)
  delete process.env.TRACE_DUEL_RELEASE
  process.env.VERCEL_ENV='preview'
  assert.equal(await status(),405)
})

test('fallback reads only SOL in play and only the finalized bound accounts at result',async t=>{
  const quote={owner:oracle.owner,data:[oracle.rows[0].feeds[0],'base64']}
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    assert.equal(url,ER)
    const {id,method,params}=JSON.parse(body)
    calls.push([method,params])
    return Response.json({id,result:{value:method==='getAccountInfo'?quote:gate.accounts}})
  })
  const body={action:'state',quote:true,witness:true,slots:POOL.slice(0,2)}
  for(const phase of ['waiting','invite','full','expired','capacity','void']){
    const v={phase}
    await supplement(v,body)
    assert.deepEqual(v,{phase})
  }
  await supplement({phase:'live'},{...body,action:'lock'})
  assert.equal(calls.length,0)
  const v={phase:'live'}
  await supplement(v,body)
  assert.deepEqual(v,{phase:'live',quote})
  const final={phase:'result',result:{slots:gate.slots}}
  await supplement(final,body)
  assert.deepEqual(final.witness,gate.accounts)
  assert.deepEqual(calls,[
    ['getAccountInfo',[FEED,fmt]],
    ['getMultipleAccounts',[[...gate.slots.map(s=>s.address),CLOCK],{...fmt,commitment:'finalized'}]]
  ])
})

test('the real +12s change of lead and exact margin follow the drawings in either seat',()=>{
  const {records,locks,ranking}=comeback
  const x=compareCheckpoints(comeback)
  assert.deepEqual(x.points.map(p=>p.leader),[0,0,1,1,1])
  assert.equal(x.decisive,3)
  assert.equal(x.focus,3)
  assert.equal(x.changed,true)
  assert.equal(x.points[4].margin,ranking.margin)
  const reversed=records.slice().reverse()
  const mirror=rankPair(reversed,locks.slice().reverse())
  assert.equal(mirror.winner,0)
  assert.equal(mirror.margin,ranking.margin)
  assert.deepEqual(mirror.players,ranking.players.slice().reverse())
  assert.equal(compareCheckpoints({records:reversed}).decisive,x.decisive)
})

test('a wire-to-wire lead lands on the final margin and ties never create a reversal',()=>{
  const {focus,changed,points}=compareCheckpoints(recorded)
  assert.equal(focus,5)
  assert(!changed)
  assert(points.every(p=>p.leader===1))
  const [a,b]=structuredClone(recorded.records)
  for(const r of [a,b]){r.actual.fill(r.center);r.stroke.fill(r.center)}
  const run=()=>compareCheckpoints({records:[a,b]})
  assert(!run().changed)
  a.stroke[3]+=1
  b.stroke[7]+=2
  a.stroke[11]+=1
  b.stroke[15]+=1
  assert.deepEqual(run().points.map(p=>p.leader),[1,0,null,0,0])
  assert.equal(run().focus,2)
  a.stroke[19]+=1
  assert(!run().changed)
  assert.equal(run().focus,5)
})

test('a measured ER second transition tightens only the conservative dispatch bound',async()=>{
  for(const mode of ['ok','timeout','missed']){
    const clock=new ERClock()
    let ms=30480,calls=0
    clock.observe(30,30350,ms)
    const read=async()=>{
      calls++
      const stamp=Math.floor(ms/1000)
      ms+=8
      if(mode==='timeout')throw Error('offline')
      return mode==='missed'?30:stamp
    }
    await refineClock(clock,32,read,()=>ms,async dt=>{ms+=dt})
    assert(calls>0&&calls<=3)
    assert.equal(clock.upper,650)
    if(mode==='ok')assert(clock.lower> -240&&clock.lower<=0)
    else assert.equal(clock.lower,-480)
    assert(ms<32000)
  }
})

test('an authenticated early read exposes only one new matched prefix, even at +20',async()=>{
  const {records,scope,locks,slots}=recorded
  const packet={creators:records.map(r=>r.creator),crank:records[0].session}
  const prefix=n=>records.map(r=>({...r,status:n===6?'SCORED':'LOCKED',accepted:n}))
  for(const wallet of scope.wallets)for(let after=0;after<=5;after++){
    const room={phase:'live',scope,locks,slots,packet,records:prefix(after)}
    const target=(records[0].t0+after*4)*1000
    let ms=target-630,calls=0
    const read=async (pair,clock,commitment)=>{
      assert.equal(commitment,'finalized')
      assert.equal(pair,slots)
      assert(ms>=target)
      calls++
      return {records:prefix(ms>=target+400?after+1:after)}
    }
    const next=await observeNext(room,{wallet,after},read,()=>ms,async dt=>{ms+=dt})
    assert(calls>1&&calls<=8)
    assert.equal(next.verifiedAt,ms)
    checkView(next.view,scope.id,wallet,playerView(room,wallet))
    assert.deepEqual(next.view.actual,records[0].actual.slice(0,after+1))
    assert.deepEqual(next.view.published,records[0].published.slice(0,after+1))
    assert.equal(next.view.phase,'live')
    assert.equal(room.records[0].accepted,after)
    for(const k of ['result','records','packet','locks','ranking','slots','receipts'])assert(!(k in next.view))
    if(after){
      // Reuse the last worker's measured phase to schedule one finalized
      // read. It must still match both accounts before returning.
      ms=target-630;calls=0
      room.verifiedAt=target-4000+400+pairReadDelay
      const timed=await observeNext(room,{wallet,after},read,()=>ms,async dt=>{ms+=dt})
      assert.equal(calls,1)
      assert.equal(timed.verifiedAt,target+400)
      assert.deepEqual(timed.view,next.view)
    }
  }
})

test('one paired RPC also carries a valid fallback quote without making it a checkpoint',async t=>{
  const {records,slots,locks,scope,accounts}=recorded
  const packet={creators:records.map(r=>r.creator),crank:records[0].session}
  const room={phase:'live',scope,locks,slots,packet,
    records:records.map(r=>({...r,status:'LOCKED',accepted:5}))}
  const good={owner:oracle.owner,data:[oracle.rows[0].feeds[0],'base64']}
  let current=good,calls=0
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    assert.equal(url,ER)
    const {id,method,params}=JSON.parse(body)
    assert.equal(method,'getMultipleAccounts')
    assert.deepEqual(params,[[...slots.map(s=>s.address),CLOCK,FEED],{...fmt,commitment:'finalized'}])
    calls++
    return Response.json({id,result:{value:[...accounts,null,current]}})
  })
  for(current of [good,{owner:'wrong',data:good.data},null]){
    const {view}=await observeNext(room,{wallet:scope.wallets[0],after:5,quote:true},undefined,
      ()=>(records[0].t0+20)*1000+300)
    assert.deepEqual(view.quote,current===good?good:undefined)
    assert.deepEqual(view.actual,records[0].actual)
    assert.equal(view.result,undefined)
  }
  assert.equal(calls,3)
})

test('no effect for an outsider, timeout, skipped update, void, changed lock or changed prefix',async()=>{
  const {records,scope,locks,slots}=recorded
  const packet={creators:records.map(r=>r.creator),crank:records[0].session}
  const room={phase:'live',scope,locks,slots,packet,
    records:records.map(r=>({...r,status:'LOCKED',accepted:4}))}
  const wallet=scope.wallets[0],target=(records[0].t0+16)*1000
  let ms=target,calls=0
  const watch=(rows,opts={})=>observeNext(room,{wallet,after:4,...opts},
    async()=>{calls++;return {records:rows}},()=>ms,async dt=>{ms+=dt})
  for(const override of [{wallet:'other'},{after:3},{after:4.5},{after:6}]){
    assert.equal(await watch(records,override),undefined)
  }
  ms=target-960
  assert.equal(await watch(records),undefined)
  assert.equal(calls,0)
  ms=target
  assert.equal(await watch(room.records),undefined)
  assert.equal(calls,8)
  assert(ms<=target+2050)
  ms=target
  assert.equal(await watch(records.map(r=>({...r,status:'VOID'}))),undefined)
  await assert.rejects(watch(records))
  for(const change of [
    rows=>rows[1].actual[4]++,rows=>rows[0].published[4]++,rows=>rows[0].creator='other',
    rows=>rows.forEach(r=>r.lockPublish++),rows=>rows.forEach(r=>r.lockPrice++),
    rows=>rows.forEach(r=>r.actual[0]++),rows=>rows.forEach(r=>r.published[3]++)
  ]){
    const rows=structuredClone(room.records)
    rows.forEach(r=>r.accepted++)
    change(rows)
    await assert.rejects(watch(rows))
  }
})

test('a held final read follows durable state only and stops at terminal states or timeout',async()=>{
  const live={view:{phase:'live',actual:recorded.records[0].actual.slice(0,5),t0:recorded.records[0].t0}}
  const end=(live.view.t0+20)*1000
  for(const phase of ['void','result','live']){
    let ms=end,calls=0
    const state=await followResult(live,async()=>++calls<3||phase==='live'?live:{view:{phase}},
      ()=>ms,async dt=>{ms+=dt})
    assert.equal(state.view.phase,phase)
    assert.equal(calls,phase==='live'?7:3)
    assert(ms<=end+1650)
  }
  assert.equal(await followResult(live,assert.fail,()=>end-3000),live)
})

test('malformed first live state cannot trigger a check, proof or opponent trace',()=>{
  const {scope,locks,records}=recorded
  const wallet=scope.wallets[0],v=playerView({phase:'live',scope,locks,records},wallet)
  checkView(v,scope.id,wallet)
  for(const bad of [{result:{}},{published:v.published.slice(1)},{actual:[...v.actual,1]},
    {actual:v.actual.map((n,i)=>i===1?n+.2:n)},{actual:v.actual.map((n,i)=>i===3?0:n)},
    {published:v.published.map((n,i)=>i===4?n+4:n)}])
    assert.throws(()=>checkView({...v,...bad},scope.id,wallet))
})

test('the real withheld +12s instruction produced two unscored program voids',async()=>{
  assert.equal(await audit(missed),null)
  const changed=structuredClone(missed)
  changed.txs.pop()
  await assert.rejects(audit(changed))
})

test('guest invite is short lived and restricted to the configured immutable host and room',()=>{
  const host='preview.example.com',now=1_900_000_000_000
  const url='https://'+host+'/?_vercel_share=fixture'
  const ok={url,expiresAt:now+23*3600000}
  const scoped={url,expiresAt:null,purpose:'judging'}
  assert.equal(guestInvite(scoped,host,id,now).expiresAt,null)
  assert.equal(guestInvite({...scoped,purpose:'other'},host,id,now),undefined)
  assert.equal(guestInvite(scoped,'other.example.com',id,now),undefined)
  const expected='https://'+host+'/duel.html?_vercel_share=fixture#'+id
  assert.equal(guestInvite(ok,host,id,now).url,expected)
  assert.equal(guestInvite(ok,host,id,ok.expiresAt),undefined)
  assert.equal(guestInvite(ok,host,id,now-1),undefined)
  assert.equal(guestInvite(ok,'other.example.com',id,now),undefined)
  for(const invalid of [url+'&next=elsewhere',url.replace('https','http'),url+'#different',url.replace('/?','/bad?')])
    assert.equal(guestInvite({...ok,url:invalid},host,id,now),undefined)
})

test('reconnect rejects a substituted seat, drawing, clock or oracle prefix and accepts a proper void',()=>{
  const {scope,locks,records}=gate
  const viewer=scope.wallets[1]
  const room={locks,scope,records,phase:'live'}
  const live=playerView(room,viewer)
  const done=playerView({...room,phase:'result'},viewer)
  const verify=v=>checkView(v,scope.id,viewer,live)
  verify(done)
  verify(playerView({...room,phase:'void'},viewer))
  for(const change of [{seat:0},{mine:locks[0].offsets},{scope:{...scope,id}},{t0:live.t0+1},
    {actual:[0]},{published:[0]}])assert.throws(()=>verify({...live,...change}))
  const changed=structuredClone(done)
  changed.result.locks[1].offsets[3]++
  assert.throws(()=>verify(changed))
})

test('lead uses unrounded running mean and selects the last lead change, including recovery from a tie',()=>{
  const [a,b]=structuredClone(gate.records)
  for(const r of [a,b]){
    r.actual.fill(r.center)
    r.stroke.fill(r.center)
  }
  const run=()=>compareCheckpoints({records:[a,b]})
  assert(run().points.every(p=>p.leader===null&&p.margin===0))
  b.stroke[3]+=3
  a.stroke[7]+=5
  b.stroke[11]+=2
  b.stroke[15]+=3
  a.stroke[19]+=2
  const r=run()
  assert.deepEqual(r.points.map(p=>p.leader),[0,1,null,0,0])
  assert.deepEqual(r.points.map(p=>p.closest),[0,1,0,0,1])
  assert.equal(r.decisive,4)
  assert.equal(r.points[4].margin,0.00002)
  assert.equal(marginText(r.points[4].margin),'<0.01')
  assert.equal(marginText(0),'0.00')
  assert.equal(marginText(0.309),'0.31')
})
async function fixture(t,available,inventory=pool){
  const filename=join(mkdtempSync(join(tmpdir(),'trace-room-')),'db.sqlite')
  const keys=await Promise.all([makeKey(),makeKey(),makeKey()])
  const env={time:1_900_000_000_000,keys}
  const now=()=>env.time
  const service=async()=>{
    const store=await sqliteStore(filename)
    t.after(()=>store.close())
    const update=ledger(store)
    const request=roomService({update,pool:inventory,now,available})
    async function ask(index,action,lock,room=id){
      const wallet=keys[index].address
      const req={wallet,action,id:room,at:now()}
      const {signature:proof}=await localSign(keys[index],accessBytes(req))
      return request({...req,proof,lock})
    }
    return {ask,request,update}
  }
  env.restart=service
  Object.assign(env,await service())
  env.sign=async (scope,seat,offsets=gate.locks[seat].offsets)=>{
    const {signature}=await localSign(keys[seat],await predictionBytes(scope,seat,offsets))
    return {offsets,signature}
  }
  env.open=async()=>{
    await env.ask(0,'create')
    return (await env.ask(1,'join')).view.scope
  }
  return env
}

test('automatic receipt recovery stops exactly 120 seconds after scoring',async t=>{
  const f=await fixture(t)
  await f.open()
  await f.update(rows=>Object.assign(rows[id],{phase:'result',finishedAt:f.time,receipts:{}}))
  f.time+=119_999
  assert.equal((await f.ask(0,'state')).run,true)
  await f.update(rows=>{delete rows[id].lease})
  f.time++
  assert.equal((await f.ask(1,'state')).run,false)
})

test('after 120s only an explicit participant check can recover both existing snapshots',async t=>{
  const store=await sqliteStore(':memory:')
  t.after(()=>store.close())
  const key=await makeKey(),outsider=await makeKey(),{scope,records,txs,slots,receipts}=gate
  const sig=tx=>tx.transaction.signatures[0]
  const commits=receipts.map(p=>sig(p.commit)),snapshots=receipts.map(p=>sig(p.snapshot))
  const finishedAt=Date.now()-121_000
  const round={...gate,phase:'result',finishedAt,scope:{...scope,wallets:[key.address,scope.wallets[1]]},
    receipts:{lock:sig(txs[0]),samples:txs.slice(1).map(sig)},
    packet:{crank:records[0].session,creators:records.map(r=>r.creator),commits:commits.map(signature=>({signature}))}}
  await ledger(store)(rooms=>{rooms[scope.id]=round})
  const calls=[]
  let arrived=false,wrongCommit=false
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    const {id,method,params}=JSON.parse(body)
    calls.push(method)
    assert([ER,L1].includes(url))
    assert.equal(params[1].commitment,'finalized')
    if(method==='getMultipleAccounts'){
      const base=gate.base.value.filter((_,i)=>i%2===0)
      const value=url===ER?gate.accounts:arrived?base:[base[0],null]
      return Response.json({id,result:{value}})
    }
    assert.equal(method,'getSignaturesForAddress')
    const seat=slots.findIndex(s=>s.address===params[0])
    const tx=url===ER?receipts[seat].commit:receipts[seat].snapshot
    const signature=url===ER&&wrongCommit?commits[1-seat]:sig(tx)
    return Response.json({id,result:[{signature,slot:tx.slot,err:null}]})
  })
  const app=handler(store,[],()=>assert.fail('The automatic worker must stay stopped'))
  async function ask(action,signer=key){
    const body={action,id:scope.id,wallet:signer.address,at:Date.now()}
    const {signature:proof}=await localSign(signer,accessBytes(body))
    const res=await app.fetch(new Request('https://trace.test/api/duel',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,proof})}))
    return res.json()
  }
  const reopened=await ask('state')
  assert.equal(reopened.receiptDeadline,finishedAt+120_000)
  assert(!(await ask('receipts',outsider)).result)
  assert.deepEqual(calls,[])
  assert(!(await ask('receipts')).result.receipts.complete)
  arrived=true
  wrongCommit=true
  assert(!(await ask('receipts')).result.receipts.complete)
  wrongCommit=false
  const recovered=await ask('receipts')
  assert.deepEqual(recovered.result.receipts,{...round.receipts,commits,snapshots,complete:true})
  assert(!('packet' in recovered))
  const count=calls.length
  assert.deepEqual((await ask('state')).result,recovered.result)
  assert.equal(calls.length,count)
  assert(!calls.includes('sendTransaction'))
})

test('the real gate passes independent signature, log and devnet account checks',async()=>{
  await audit(gate)
  const altered=structuredClone(gate)
  altered.locks[0].offsets[3]++
  await assert.rejects(audit(altered))
  const edit=structuredClone(gate)
  edit.txs[2].meta.logMessages[4]='Program log: 0x1, 0x2, 0x3, 0x4, 0x5'
  await assert.rejects(audit(edit))
  const snapshot=structuredClone(gate)
  snapshot.receipts[0].snapshot.transaction.message.transactionConfig.priorityFee++
  await assert.rejects(audit(snapshot),/Invalid snapshot signature/)
  const slots=[...inventory.solo,...inventory.duel]
  assert.deepEqual(previewPairs.map(s=>s.id),[11000019,11000020,11000023,11000024,11000027,11000028])
  assert.equal(localPairs.length,0)
  assert.deepEqual(qaPairs.map(s=>s.id),[11000043,11000044])
  assert.deepEqual(testSoloPool({qa:true}).map(s=>s.id),[11100006])
  assert(!testSoloPool({preview:true}).some(s=>s.id===11100006))
  assert.notEqual(qaLedger,publicLedger)
  assert([qaLedger,publicLedger].every(path=>path!=='v1/duels.json'))
  assert.deepEqual(publicPairs.map(s=>s.id),[...Array.from({length:12},(_,i)=>11000031+i),
    ...Array.from({length:490},(_,i)=>11000047+i)])
  assert.equal(new Set([...qaPairs,...publicPairs,...previewPairs]).size,qaPairs.length+publicPairs.length+previewPairs.length)
  assert(!localPairs.some(s=>previewPairs.includes(s)))
  assert(!previewPairs.some(s=>inventory.duel.slice(0,6).includes(s)))
  assert.equal(new Set(slots.map(s=>s.address)).size,slots.length)
  assert(!slots.some(slot=>POOL.some(s=>s.id===slot.id||s.address===slot.address)))
})

test('one raw tick, one second, or a single posted/ER slot discrepancy fails the gate',()=>{
  const {records,locks}=gate
  for(const field of ['lockPublish','lockPrice','lockPostedSlot','lockSlot','lockedAt','t0','assetId','formula','center','accepted']){
    const pair=structuredClone(records)
    pair[1][field]++
    assert.throws(()=>matchPair(pair,locks),/Mismatch/)
  }
  for(const field of ['actual','published','executed','slots','postedSlots']){
    for(let i=0;i<6;i++){
      const pair=structuredClone(records)
      pair[1][field][i]++
      assert.throws(()=>matchPair(pair,locks),/Mismatch/)
    }
  }
  assert.throws(()=>rankPair(records.map(r=>({...r,accepted:5,status:'LOCKED'})),locks),/Missing/)
})

test('unrounded rational comparison distinguishes two identical accuracy displays',()=>{
  const locked=structuredClone(gate.locks[0])
  const other=structuredClone(locked)
  const pair=structuredClone(gate.records)
  const refresh=()=>{
    pair[1].stroke=strokeFor(other.offsets)
    pair[1].score=trajectory(pair[1]).score
    return rankPair(pair,[locked,other])
  }
  assert.equal(refresh().winner,null)
  other.offsets[3]++
  const r=refresh()
  assert.equal(r.players[0].score,r.players[1].score)
  assert.equal(r.winner,0)
  const difference=BigInt(r.players[1].numerator)-BigInt(r.players[0].numerator)
  assert.equal(difference*50000n,BigInt(r.denominator))
  assert.equal(r.margin.toFixed(5),'0.00002')
})

test('Device wallet approval binds actor, scale, seats, deadline, accounts and every vertex',async()=>{
  const {locks,scope}=gate
  for(const change of [{deadline:scope.deadline+1},{wallets:[...scope.wallets].reverse()},
    {binding:scope.wallets[1]},{id}])await assert.rejects(validateLock({...scope,...change},0,locks[0]))
  for(const i of [0,3,7,11,15,19]){
    const lock=structuredClone(locks[0])
    lock.offsets[i]++
    await assert.rejects(validateLock(scope,0,lock))
  }
  for(const n of [120001,-120001,0.7,null,'0'])assert.throws(()=>strokeFor([...locks[0].offsets.slice(1),n]))
})

test('invites end at 5 minutes, the lock window at 45s and no expired pair holds inventory',async t=>{
  const f=await fixture(t)
  const host=await f.ask(0,'create')
  assert.equal(host.view.expires,f.time+300000)
  assert.equal((await f.ask(0,'join')).view.phase,'waiting')
  f.time+=INVITE_MS-1
  assert.equal((await f.ask(1,'state')).view.phase,'invite')
  f.time++
  assert.deepEqual((await f.ask(1,'join')).view,{phase:'expired',why:'invite'})
  const next='7'.repeat(32)
  await f.ask(0,'create',null,next)
  const {view:{scope}}=await f.ask(1,'join',null,next)
  assert.equal(scope.deadline,f.time+45000)
  f.time+=LOCK_MS-1
  assert.equal((await f.ask(0,'lock',await f.sign(scope,0),next)).view.locked[0],true)
  f.time++
  const missed=await f.ask(1,'lock',await f.sign(scope,1),next)
  assert.deepEqual(missed.view,{phase:'expired',why:'lock'})
  assert(!missed.run)
  await f.update(rows=>assert(!rows[next].slots&&!rows[next].locks))
})

test('public inventory fits bounded reads, including a last pair spanning two pages',async t=>{
  const slots=Array.from({length:502},(_,i)=>({address:'fixture-'+i,id:i+1}))
  const lookup=new Map(slots.map(s=>[s.address,s.id]))
  const pages=[]
  let free=new Set([1,2]),partial=false
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    const {id,method,params:[keys,config]}=JSON.parse(body)
    assert.equal(url,ER)
    assert.equal(method,'getMultipleAccounts')
    assert.equal(config.commitment,'finalized')
    assert(keys.length<=64)
    pages.push(keys.length)
    const value=keys.map(key=>{
      const n=lookup.get(key)
      const b=free.has(n)?Buffer.alloc(800):Buffer.from(gate.accounts[0].data[0],'base64')
      b.write('RELIC003')
      b.writeBigUInt64LE(BigInt(n),8)
      return {owner:PROGRAM,data:[b.toString('base64'),'base64']}
    })
    if(partial)value.pop()
    return Response.json({id,result:{value}})
  })
  assert.deepEqual(await emptySlots(slots,2),slots.slice(0,2))
  assert.deepEqual(pages,[16])
  free=new Set([496,502])
  const last=[slots[495],slots[501]]
  assert.deepEqual(await emptySlots(slots,2),last)
  assert.deepEqual(await emptySlots(slots),last)
  partial=true
  await assert.rejects(emptySlots(slots,2),/Incomplete inventory/)
})

test('250 successive reservations, including retained results, reach the true capacity boundary',async t=>{
  const slots=Array.from({length:500},(_,id)=>({id,address:'slot-'+id}))
  const f=await fixture(t,async list=>list.slice(0,2),slots)
  const taken=new Set()
  for(let i=0;i<250;i++){
    const room=i.toString(16).padStart(32,'0')
    const waiting=await f.ask(0,'create',null,room)
    assert.equal(waiting.view.phase,'waiting')
    assert.equal((await f.ask(1,'join',null,room)).view.phase,'drawing')
    // Only the reservation lifecycle is under test. Never lock a slot.
    await f.update(rows=>{
      const r=rows[room]
      assert.equal(r.slots.length,2)
      for(const s of r.slots){
        assert(!taken.has(s.id))
        taken.add(s.id)
      }
      r.phase='result'
      r.receipts={complete:true}
    })
  }
  assert.equal(taken.size,500)
  assert.equal((await f.ask(0,'create')).view.phase,'capacity')
  assert.equal((await f.ask(0,'state',null,'0'.repeat(32))).view.phase,'result')
})

test('finalized available pairs are reserved once, even when two invites race for the last pair',async t=>{
  let spare=pool.slice(2)
  const f=await fixture(t,async()=>spare)
  const other='9'.repeat(32)
  assert.equal((await f.ask(0,'create')).view.phase,'waiting')
  assert.equal((await f.ask(0,'create',null,other)).view.phase,'waiting')
  const outcomes=await Promise.all([f.ask(1,'join'),f.ask(2,'join',null,other)])
  assert.deepEqual(outcomes.map(x=>x.view.phase).sort(),['capacity','drawing'])
  const empty=await f.ask(2,'create',null,'8'.repeat(32))
  assert.deepEqual(empty,{view:{phase:'capacity',pairsLeft:0}})
  await f.update(rows=>{
    assert.equal(Object.keys(rows).length,2)
    assert.deepEqual(Object.values(rows).find(r=>r.phase==='drawing').slots,spare)
  })
  f.time+=LOCK_MS
  assert.equal((await f.ask(2,'create',null,'8'.repeat(32))).view.phase,'waiting')
  spare=spare.slice(1)
  assert.equal((await f.ask(2,'state',null,'8'.repeat(32))).view.phase,'capacity')
})

test('only two seats, one lock per wallet even across simultaneous workers and restarts',async t=>{
  const f=await fixture(t)
  const scope=await f.open()
  const second=await f.restart()
  const a=await f.sign(scope,0),b=await f.sign(scope,1)
  assert.equal((await second.ask(2,'join')).view.phase,'full')
  await assert.rejects(second.ask(2,'lock',b),{status:403})
  await assert.rejects(f.ask(0,'lock',b),{status:400})
  const different=await f.sign(scope,0,b.offsets)
  const tries=await Promise.allSettled([f.ask(0,'lock',a),second.ask(0,'lock',different)])
  assert.equal(tries.filter(v=>v.status==='fulfilled').length,1)
  assert.equal(tries.find(v=>v.status==='rejected').reason.status,409)
  const winner=tries.findIndex(x=>x.status==='fulfilled')
  const mine=[a,different][winner].offsets
  assert.deepEqual((await second.ask(0,'state')).view.mine,mine)
  const guest=(await f.ask(1,'state')).view
  assert(!guest.mine&&!JSON.stringify(guest).includes(a.signature))
  assert.equal((await f.ask(1,'lock',b)).run,true)
  const restarted=await f.restart()
  assert.equal((await restarted.ask(0,'state')).run,false)
  f.time+=5000
  assert.equal((await restarted.ask(0,'state')).run,true)
  await assert.rejects(restarted.ask(0,'lock',different),{status:409})
  await f.update(rooms=>assert.deepEqual(rooms[id].locks[0].offsets,mine))
})

test('concurrent valid locks schedule one relay, simultaneous rooms reserve disjoint PDAs',async t=>{
  const f=await fixture(t)
  const scope=await f.open()
  const second=await f.restart()
  const locks=await Promise.all([f.sign(scope,0),f.sign(scope,1)])
  const result=await Promise.all([f.ask(0,'lock',locks[0]),second.ask(1,'lock',locks[1])])
  assert.equal(result.filter(r=>r.run).length,1)
  const next='8'.repeat(32)
  await f.ask(0,'create',null,next)
  await second.ask(2,'join',null,next)
  await f.update(rooms=>{
    assert.equal(new Set([...rooms[next].slots,...rooms[id].slots].map(s=>s.id)).size,4)
    expire(rooms,f.time+LOCK_MS)
    assert.equal(rooms[id].phase,'sealed')
    assert.equal(rooms[next].phase,'expired')
  })
})

test('live view is an explicit allowlist, including final confirmation latency',()=>{
  const {locks,records,scope,slots}=gate
  const room={locks,scope,slots,records,phase:'live',receipts:gate.receipts,packet:{lock:'private'}}
  for(const [seat,wallet] of scope.wallets.entries()){
    const v=playerView(room,wallet)
    assert.deepEqual(v.mine,locks[seat].offsets)
    const text=JSON.stringify(v)
    for(const secret of [JSON.stringify(locks[1-seat].offsets),locks[1-seat].signature,slots[0].address,records[0].creator,'ranking','packet','receipts'])
      assert(!text.includes(secret))
    assert.deepEqual(v.actual,records[0].actual)
    assert.equal(v.t0,records[0].t0)
  }
  assert.deepEqual(playerView(room,'outsider'),{phase:'full'})
})
