import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {localSign,makeKey,POOL} from '../shared/protocol.mjs'
import {trajectory} from '../shared/scoring.mjs'
import {accessBytes,checkView,matchPair,rankPair,predictionBytes,strokeFor,validateLock} from '../duel/contract.mjs'
import {guestInvite} from '../duel/invite.mjs'
import {localPairs,previewPairs} from '../duel/inventory.mjs'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {ledger,sqliteStore} from '../duel/store.mjs'
import {INVITE_MS,LOCK_MS,expire,roomService,playerView} from '../duel/rooms.mjs'
import {audit} from '../qa/duel-verify.mjs'
import gate from '../qa/duel-evidence/gate-receipt.json' with {type:'json'}
import inventory from '../duel/slots.json' with {type:'json'}
import missed from '../qa/duel-evidence/missing-receipt.json' with {type:'json'}
import comeback from '../qa/duel-evidence/guest-3-receipt.json' with {type:'json'}

const pool=inventory.duel.slice(2,6)
const id='abcde12345'.repeat(3)+'88'

test('the real +12s change of lead and exact margin follow the drawings in either seat',()=>{
  const {records,locks,ranking}=comeback
  const x=compareCheckpoints(comeback)
  assert.deepEqual(x.points.map(p=>p.leader),[0,0,1,1,1])
  assert.equal(x.decisive,3)
  assert.equal(x.points[4].margin,ranking.margin)
  const reversed=records.slice().reverse()
  const mirror=rankPair(reversed,locks.slice().reverse())
  assert.equal(mirror.winner,0)
  assert.equal(mirror.margin,ranking.margin)
  assert.deepEqual(mirror.players,ranking.players.slice().reverse())
  assert.equal(compareCheckpoints({records:reversed}).decisive,x.decisive)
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
  assert.equal(marginText(r.points[4].margin),'<0.0001')
  assert.equal(marginText(0),'0')
  assert.equal(marginText(0.309),'0.3')
})
async function fixture(t){
  const filename=join(mkdtempSync(join(tmpdir(),'trace-room-')),'db.sqlite')
  const keys=await Promise.all([makeKey(),makeKey(),makeKey()])
  const env={time:1_900_000_000_000,keys}
  const now=()=>env.time
  const service=async()=>{
    const store=await sqliteStore(filename)
    t.after(()=>store.close())
    const update=ledger(store)
    const request=roomService({update,pool,now})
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
  assert(localPairs.length===2&&previewPairs.length%2===0)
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
