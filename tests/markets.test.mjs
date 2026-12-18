import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PublicKey,Transaction} from '@solana/web3.js'
import {MARKETS,market,dollars} from '../shared/markets.mjs'
import {byScore,byRecent,summarize,median,rollingER,award} from '../shared/ranking.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import {POOL,ACTIVE_POOL,ORACLE,ER,point,from64,localSign,makeKey,message,sampleData,programFor} from '../shared/protocol.mjs'
import {validate,schedule} from '../api/crank.mjs'
import {transferApproval} from '../shared/authorization.mjs'
import history from '../api/history.mjs'

const tape=JSON.parse(readFileSync('qa/finish-evidence/feeds.json'))
test('four approved PDAs and their pinned scales match the original EU ER readings',()=>{
  assert.equal(ORACLE,tape.oracle)
  assert.equal(ER,tape.url)
  assert.deepEqual(MARKETS.map(a=>a.ticker),['SOL','BTC','ETH','HYPE'])
  for(const [i,m] of MARKETS.entries()){
    const f=tape.feeds[i],proof=tape.summary[i]
    const [feed]=PublicKey.findProgramAddressSync(['price_feed','pyth-lazer',String(f.id)].map(x=>Buffer.from(x)),new PublicKey(ORACLE))
    assert.deepEqual(m,{ticker:f.ticker,id:f.id,exponent:-8,feed:feed.toBase58()})
    assert.equal(f.exponent,m.exponent)
    assert.equal(proof.live,true)
    assert.equal(proof.maxPubGap,1)
    assert.equal(proof.passed,proof.tested)
    assert.equal(proof.first.to-proof.first.from,20)
    assert.equal(proof.first.bps,(proof.first.end-proof.first.start)*10000/proof.first.start)
    for(const row of tape.rows){
      const sample=row.points[i]
      const info={owner:ORACLE,data:[sample.raw,'base64']}
      const p=point(info,m.id)
      assert.deepEqual(p,{publish:sample.publish,price:sample.price,slot:sample.posted})
      assert.equal(dollars(p.price,m.id),sample.price/100_000_000)
      assert.throws(()=>point(info,MARKETS[(i+1)%4].id),/Bad oracle/)
    }
    for(const s of proof.checks){
      assert.equal(s.targets.length,6)
      const lock=tape.rows.find(row=>row.clock===s.lock).points[i]
      for(const [k,[target,clock,publish,posted]] of s.targets.entries()){
        assert.equal(target,s.lock+2+4*k)
        assert(clock>=target&&Math.abs(clock-publish)<=1&&Math.abs(publish-target)<=1)
        assert(publish>(s.targets[k-1]?.[2]??lock.publish))
        assert(posted>(s.targets[k-1]?.[3]??lock.posted))
      }
    }
  }
  assert.throws(()=>market(0))
  assert.throws(()=>market(999))
})

test('cross-asset and reordered checkpoint wires cannot arm the relay',async()=>{
  const slot=ACTIVE_POOL[0],session=await makeKey(),hash=POOL[0].address
  for(const [i,m] of MARKETS.entries()){
    const locked={session:session.address,id:slot.id,status:'LOCKED',assetId:m.id}
    const signed=await Promise.all(Array.from({length:6},(_,k)=>localSign(session,
      message(session.address,slot.address,hash,sampleData(k),undefined,m.id))))
    const wires=signed.map(x=>x.wire)
    const tx=Transaction.from(from64(wires[0]))
    assert.equal(tx.instructions[0].keys[2].pubkey.toBase58(),m.feed)
    assert.deepEqual(validate(locked,slot,hash,wires),signed)
    assert.throws(()=>validate({...locked,assetId:MARKETS[(i+1)%4].id},slot,hash,wires))
    assert.throws(()=>validate(locked,slot,hash,wires.toReversed()))
  }
  assert.throws(()=>message(session.address,POOL[0].address,hash,sampleData(0),undefined,1))
  const old=POOL[144]
  const text=new TextDecoder().decode(transferApproval(session.address,hash,1,old,slot.address,0))
  assert(text.includes('Program: '+programFor(old.address)))
  assert(!text.includes(programFor(slot.address)))
})

test('a relay outage reports the last failed broadcast once, without leaking a signed payload',async t=>{
  const slot=ACTIVE_POOL[0],session=await makeKey()
  const tx=await localSign(session,message(session.address,slot.address,POOL[0].address,sampleData(5),undefined,1))
  const attempts=[],warnings=[],offsets=[]
  const t0=tape.summary[1].checks[0].lock+2
  const clock={until:deadline=>{offsets.push(deadline-1000*(t0+20));return 0}}
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    const body=JSON.parse(options.body)
    if(body.method==='sendTransaction')attempts.push(body.params[0])
    throw Error('Offline test')
  })
  t.mock.method(console,'warn',(...args)=>warnings.push(args))
  // Only checkpoint 5 is due. Every read, including the final one, fails.
  await assert.rejects(schedule(slot,{t0,accepted:5,status:'LOCKED'},Array(6).fill(tx),clock),/Offline test/)
  assert.deepEqual(offsets,[340,760,1080,1360])
  assert.deepEqual(attempts,[tx.wire,tx.wire,tx.wire])
  assert.deepEqual(warnings,[['Crank broadcast timeout',slot.id,5,'Error: Offline test']])
})

test('history rejects arbitrary feeds without falling back to SOL',async()=>{
  const response=await history.fetch(new Request('https://example.test/api/history?asset=WIF'))
  assert.equal(response.status,400)
  assert(!('samples' in await response.json()))
})

test('clock bounds keep signed sample messages from arriving a second early',()=>{
  const clock=new ERClock()
  // Captured 60-90ms RPC responses straddling a change of ER second.
  clock.observe(31,30141,30237)
  assert.equal(clock.lower,763)
  assert.equal(clock.upper,1859)
  clock.observe(31,30805,30880)
  assert.equal(clock.upper,1195)
  clock.observe(32,31144,31202)
  assert.equal(clock.lower,798)
  const target=34000
  assert(target+210-1311+850<target,'the old midpoint sent the signature too early')
  assert(target+180-clock.lower+850>target)
  for(const row of tape.rows){
    clock.observe(row.clock,row.sent,row.received)
    assert(clock.lower<=clock.upper)
    assert(clock.lower<=row.clock*1000+1000-row.sent)
  }
  const last=clock.last
  clock.observe(200,100,3000)
  assert.equal(clock.last,last)
})

const entry=(id,score,change,t0=id,creator='a')=>({slot:{id},record:{
  id,status:'SCORED',t0,score,creator,owner:'recipient',actual:[10000,0,0,0,0,10000+change],
  roundMs:[],transferMs:[]
}})
test('only scored rounds rank, with absolute net move and timestamp tie breaks',()=>{
  const scores=[entry(1,9300,-7),entry(2,9300,4),entry(3,9500,-1),entry(4,9300,4,8)]
  assert.deepEqual(scores.toSorted(byScore).map(v=>v.slot.id),[3,1,4,2])
  assert.deepEqual(scores.toSorted(byRecent).map(v=>v.slot.id),[4,3,2,1])
  scores[0].record.roundMs=[128,62,0,151,72,89,85]
  scores[1].record.transferMs=[100,0,0,0,0,0,0,0]
  const result=summarize([...scores,...['VOID','EMPTY','LOCKED'].map(status=>({record:{status,score:65535,roundMs:[1]}}))])
  assert.equal(result.rate,80)
  assert.equal(result.top.length,4)
  assert.equal(result.complete,5)
  assert.equal(result.measurements,7)
  assert.equal(result.latency,89)
  assert.equal(median([0,44,55,0]),49.5)
  assert.equal(median([0]),undefined)
  assert.equal(summarize([]).rate,undefined)
})

test('ER pill counts only measured round confirmations, most recent first and once per slot',()=>{
  assert.deepEqual(rollingER([]),{ms:undefined,count:0})
  const rows=Array.from({length:4},(_,i)=>({record:{id:4-i,roundMs:Array.from({length:7},(_,k)=>22-7*i+k)}}))
  assert.deepEqual(rollingER(rows),{ms:18,count:21})
  assert.deepEqual(rollingER(rows,{id:5,ms:[90,91,92,0,0,0,0]}),{ms:21,count:21})
  assert.deepEqual(rollingER(rows,{id:4,ms:[50,51,0,0,0,0,0]}),{ms:13,count:21})
  assert.deepEqual(rollingER([],{id:5,ms:[0,118,121,0]}),{ms:119.5,count:2})
})

test('a personal best belongs to the forecaster even after a transfer',()=>{
  const leaders=Array.from({length:10},(_,i)=>entry(i,9000+i,1,i,'other'))
  const best=entry(20,7600,2)
  assert.equal(award(leaders,best.record),'')
  assert.equal(award([...leaders,entry(12,7600,1)],best.record),'')
  assert.equal(award([...leaders,entry(12,7500,1),best],best.record),'NEW BEST')
  assert.equal(award(leaders,entry(14,9600,1).record),'TOP 10 SNIPER')
})
