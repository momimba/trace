import {Keypair,Transaction} from '@solana/web3.js'
import {strict as assert} from 'node:assert'
import {writeFileSync,readFileSync,existsSync} from 'node:fs'
import {key} from '../scripts/keys.mjs'
import {receipt,account} from '../scripts/tx.mjs'
import {L1,devnetOnly,snapshot,rpc as request} from '../scripts/rpc.mjs'
import {programFor,ER,POOL,decode,read,rpc,latest,sendWire,lockData,transferData,message,sampleData,
  signed,pause,from64,equal,explorer} from '../shared/protocol.mjs'
const slot=POOL[Number(process.argv[2]??1)-1], filename='phase1/evidence/probe-'+slot.id+'.json'
const player=key('judge-a'),receiver=key('judge-b'), session=key('session-'+slot.id)
const pk=k=>k.publicKey.toBase58()
const doc=existsSync(filename)?JSON.parse(readFileSync(filename)):{program:programFor(slot.address),slot,player:pk(player),receiver:pk(receiver),session:pk(session),events:[]}
const save=()=>writeFileSync(filename,JSON.stringify(doc,null,2)+'\n')
await devnetOnly('eu')
const balance=async(k)=> (await request(L1,'getBalance',[k.publicKey])).value
doc.balances=await Promise.all([player,session,receiver].map(balance))
assert.deepEqual(doc.balances,[0,0,0])
const tx=(k,hash,data,to)=>{
  const bytes=message(pk(k),slot.address,hash,data,to)
  const wire=new Uint8Array([1,...Array(64).fill(0),...bytes])
  const t=Transaction.from(wire)
  t.partialSign(k)
  assert.equal(t.verifySignatures(),true)
  const s=signed(t.signature,bytes)
  assert(equal(from64(s.wire),t.serialize()))
  return s
}
const expectedRejection=async(k,data,to,code)=>{
  const s=tx(k,await latest(),data,to)
  const res=await rpc('simulateTransaction',[s.wire,{encoding:'base64',sigVerify:true,commitment:'processed'}])
  console.log('rejected',res.value.err)
  assert.equal(res.value.err?.InstructionError[1].Custom,code)
  doc.events.push({rejected:code,signature:s.signature,response:res})
  save()
}
const tasks=[]
async function act(type,t,ok){
  const at=Date.now()
  console.log('sending',type,t.signature)
  await sendWire(t,2700).catch(async()=>{
    await sendWire(t,2700).catch(()=>{})
  })
  const e={type,at,...t}
  doc.events.push(e)
  tasks.push(receipt(ER,t.signature,10000).then(v=>{e.receipt=v;save()}).catch(error=>{e.problem=error.message}))
  for(let n=0;n<16;n++){
    const r=await read(slot).catch(()=>null)
    if(!r)continue
    if(ok(r)||r.status==='VOID'){
      e.observed=Date.now(); e.result=r;save()
      console.log(type,r.status,r.accepted,r.score,r.grade,r.reason,'lag',e.observed-at)
      return r
    }
    await pause(120)
  }
  await Promise.all(tasks)
  throw Error('ER state unchanged. '+(e.problem||''))
}
let state=await read(slot)
if(state.status==='EMPTY'){
  const [hash,q]=await Promise.all([latest(),snapshot(ER)])
  const stroke=Array.from({length:20},(_,i)=>Math.round(q.price*(1+(Math.sin(i*.29)*3+(i+1)*.26)/10000)))
  const data=lockData(pk(session),q.price,stroke)
  state=await act('lock',tx(player,hash,data),r=>r.status==='LOCKED')
  assert.deepEqual(state.stroke,stroke)
}
if(state.status==='LOCKED'){
  const hash=await latest()
  if(process.argv.includes('--miss'))await pause((state.t0+3)*1000-Date.now()+250)
  for(let i=state.accepted;i<=5;i++){
    const t=tx(session,hash,sampleData(i))
    await pause((state.t0+4*i)*1000+230-Date.now())
    state=await act('tick'+i,t,r=>r.accepted>i)
    if(state.status==='VOID')break
  }
}
if(state.status==='SCORED'&&state.transfers===0){
  console.log('grade',state.grade,'owner',state.owner,'zero SOL',doc.balances)
  await expectedRejection(session,transferData(0),pk(receiver),14)
  await expectedRejection(receiver,transferData(0),pk(player),14)
  const result=await act('transfer',tx(player,await latest(),transferData(0),pk(receiver)),r=>r.transfers===1)
  assert.equal(result.owner,pk(receiver))
  assert.deepEqual({...result,owner:state.owner,transfers:0},state)
  const outsider=Keypair.generate()
  await expectedRejection(player,transferData(1),pk(outsider),14)
  await expectedRejection(receiver,transferData(0),pk(player),14)
}
await Promise.all(tasks)
assert(doc.events.every(e=>e.response || e.receipt))
doc.final=(await account(ER,slot.address)).value
doc.balanceAfter=await Promise.all([player,session,receiver].map(balance))
assert.deepEqual(doc.balanceAfter,doc.balances)
console.log('end',decode(doc.final,slot.id).status,doc.balanceAfter)
save()
if(decode(doc.final,slot.id).status==='VOID')assert.equal(decode(doc.final,slot.id).score,65535)
