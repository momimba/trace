// The CLI signs a prediction and time-based crank calls. Only the ER program
// sees the execution-time oracle and writes an accuracy score.
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { PublicKey } from '@solana/web3.js'
import { strict as assert } from 'node:assert'
import { key } from './keys.mjs'
import { FEED, L1, DLP, devnetOnly, erUrl, snapshot, rawData, rpc, delay } from './rpc.mjs'
import { programHash, account, receipt, sign, send } from './tx.mjs'
import { addresses, gameIx, lockData, sampleData, decode } from './series.mjs'
import { observe } from './observe.mjs'

const config=JSON.parse(readFileSync('evidence/delegation.json'))
const program=new PublicKey(config.program), state=new PublicKey(config.state)
const payer=key('payer'), nonce=Buffer.from(config.nonce,'hex'), er=erUrl(config.region)
const expected=addresses(program,payer.publicKey,nonce)
assert(expected.state.equals(state))
assert.equal(config.payer,String(payer.publicKey))
assert.equal(config.feed,String(FEED))
assert.equal(config.er,er)
const {identity}=await devnetOnly(config.region)
assert.equal(config.identity,identity)
const base=await account(L1,state,'finalized')
const record=await account(L1,expected.record,'finalized')
assert.equal(base.value.owner,String(DLP))
assert.equal(record.value.owner,String(DLP))
assert(rawData(record.value).subarray(8,40).equals(new PublicKey(identity).toBuffer()))
assert(rawData(record.value).subarray(40,72).equals(program.toBuffer()))
const before=await programHash(program,'finalized')
assert.equal(before.hash,config.verified.hash)
const path='evidence/run.json'
const existing=existsSync(path)
const run=existing?JSON.parse(readFileSync(path)):{
  er,identity,state:String(state),program:String(program),feed:String(FEED),
  started:new Date().toISOString(),before,transactions:[],forecasts:[],events:[],warnings:[]
}
assert.equal(run.state,String(state))
assert.equal(run.program,String(program))
if(run.finished) throw Error('This series is complete. Refusing to replace it.')
const save=()=>{
  writeFileSync(path+'.tmp',JSON.stringify(run,null,2)+'\n')
  renameSync(path+'.tmp',path)
}
const until=when=>delay(Math.max(0,when-Date.now()))
const warn=e=>{
  const message=e?.message??JSON.stringify(e)
  run.warnings.push({at:Date.now(),message})
  console.warn(message)
}
const decodeState=info=>decode(info,program,payer.publicKey,nonce)
let latest=await account(er,state)
if(!existing) assert(rawData(latest.value).equals(rawData(config.initialER.value)))
const rounds=()=>decodeState(latest.value)
function updateState(info) {
  if(info.context.slot<latest.context.slot) return
  decodeState(info.value)
  latest=info
}
let reading=false
async function readState(){
  if (reading) return
  reading=true
  try { updateState(await account(er,state)) }
  catch(e) { warn(e) }
  finally { reading=false }
}

// A fixed set of separate, unscored observations compares two five-interval
// horizons from the same start. Never used to trigger or fill a scored point.
const comparison=[0,4,6,8,12,16,18,20,24,30]
const paired=run.paired??(run.paired=[])
const feedArrivals=[]
const listener=observe(config.region,state,(type,x)=>{
  const at=Date.now()
  if(type==='oracle') {
    const data=rawData(x.value)
    if(data.length!==134 || data[40]!==1 || !data.subarray(41,73).equals(FEED.toBuffer()))return
    const ts=Number(data.readBigInt64LE(93)), price=Number(data.readBigInt64LE(73))
    const postedSlot=Number(data.readBigUInt64LE(125))
    // The EU RPC notification context reports the last closed slot. The
    // posting slot can therefore be the next slot (verified against Clock).
    if(price<=0 || postedSlot>x.context.slot+1)return
    if(feedArrivals.at(-1)?.ts !== ts) {
      feedArrivals.push({ts,at})
      if(feedArrivals.length>30)feedArrivals.shift()
    }
    for (const pair of paired) {
      const elapsed=ts-pair.t0
      if(!comparison.includes(elapsed) || pair.points[elapsed] || Math.abs(at-ts*1000)>1000)continue
      pair.points[elapsed]={at,ts,price,postedSlot,rpc:x}
    }
  } else if(type==='state') {
    try {updateState(x)}catch(e){warn(e)}
  } else if(type==='logs'){
    run.events.push({at,rpc:x})
  } else if(type==='warning')warn(x)
})

// Refresh blockhash off the timing path and keep the HTTPS connection alive.
let active=true, hashInfo
async function freshHash(){
  const requested=Date.now()
  const b=await rpc(er,'getLatestBlockhash',[{commitment:'processed'}],3500)
  const arrived=Date.now()
  if(!hashInfo || b.context.slot>=hashInfo.slot){
    hashInfo={requested,arrived,slot:b.context.slot,...b.value}
  }
}
async function warm(){
  while(active){
    try {await freshHash()} catch(e){warn(e)}
    if(active)await delay(900)
  }
}
const warmer=warm()
const receipts=[]
async function collect(tx) {
  try {
    await delay(350)
    tx.receipt=await receipt(er,tx.signature,6000)
  } catch(e) {
    tx.receiptIssue=e.message
    try { tx.status=await rpc(er,'getSignatureStatuses',[[tx.signature]]) } catch(e2){warn(e2)}
  }
}
async function submit(round,checkpoint,data,target) {
  const ready=r=>checkpoint===null?r.status!=='EMPTY':r.status==='VOID'||r.accepted>checkpoint
  if(target!==null) {
    // The local timer only dispatches the instruction. It cannot change a
    // target, a publish timestamp, the oracle's value or the program's T0.
    await until(target*1000+run.dispatchMs)
  }
  if(ready(rounds()[round]))return
  const ix=gameIx(program,payer.publicKey,state,data)
  const started=Date.now()
  let dispatched=false
  for(let attempt=0;attempt<3;attempt++) {
    // EU blockhashes are valid for 6000 slots (~60 s). A slow refresh must
    // not cause a window miss while a recent blockhash is still available.
    if(!hashInfo || Date.now()-hashInfo.requested>20000) {
      try { await freshHash() } catch(e) {warn(e);continue}
    }
    if(ready(rounds()[round]))return
    const hash=hashInfo
    const signed=sign(payer,[ix],hash.blockhash)
    const tx={round,checkpoint,target,hash,...signed,sent:Date.now(),attempt}
    run.transactions.push(tx)
    save()
    console.log('sent',round+1,checkpoint??'LOCK',tx.signature,'local',tx.sent,'target',target)
    dispatched=true
    let acknowledged=false
    const broadcast=async()=>{
      try {
        await send(er,signed,true,3500)
        acknowledged=true
        tx.ack=Date.now()
      } catch(e){ tx.sendIssue=e.message }
    }
    const sending=broadcast()
    let lastRead=tx.sent, second=false
    while(Date.now()-tx.sent<4400){
      const r=rounds()[round]
      if(ready(r)) {
        tx.observed=Date.now()
        tx.account=latest
        receipts.push(sending,collect(tx))
        save()
        console.log('confirmed',round+1,checkpoint??'LOCK',r.status,r.reason,
          'T0',r.t0,'offset_ms',checkpoint===null?'n/a':(r.published[checkpoint]-target)*1000,
          'raw price',checkpoint===null?r.lockPrice:r.actual[checkpoint],
          'score',r.status==='SCORED'?r.score:null,'observed after',tx.observed-tx.sent)
        return
      }
      const now=Date.now()
      if(now-lastRead>=360){
        lastRead=now
        void readState()
      }
      // A transport timeout may still have landed. Replay only the identical
      // signed wire here, which cannot consume a second checkpoint.
      if(!second && !acknowledged && now-tx.sent>650){
        second=true
        tx.rebroadcast=now
        receipts.push(broadcast())
      }
      await delay(20)
    }
    await sending
    await readState()
    receipts.push(collect(tx))
    if(ready(rounds()[round])) { tx.account=latest; tx.observed=Date.now(); save();return }
    // A genuinely missing transaction gets a new blockhash. An overdue sample
    // will persist a VOID. No prior observation can be passed as an input.
    warn('No state change for '+tx.signature+' after '+(Date.now()-started)+'ms')
    save()
  }
  throw Error(dispatched?'No ER state change after submission':'Unable to acquire a fresh ER blockhash')
}

try {
  run.initial=run.initial??latest
  const start=Date.now()
  while(Date.now()-start<18000 && (feedArrivals.length<7 || !hashInfo)) await delay(100)
  if(!hashInfo) throw Error('No current ER blockhash')
  // Center the dispatch near the middle of the native publish second.
  // Estimate the clock difference using fast observations of second boundaries.
  const firsts=feedArrivals.slice(1).map(r=>r.at-r.ts*1000).sort((a,b)=>a-b)
  const preferred=firsts.length>2?firsts[Math.floor(firsts.length/3)]+360:100
  run.dispatchMs=Math.max(-500,Math.min(550,preferred))
  run.warmup={firsts,subscribed:[...listener.subs],blockhashRtt:hashInfo.arrived-hashInfo.requested}
  console.log('timing',run.warmup,'dispatch',run.dispatchMs)
  save()
  // Directions specified in tenths of a basis point relative to the most
  // recent real pre-lock ER quote. These are forecasts, never oracle inputs.
  const shapes=[[2,4,6,8,10],[-2,-4,-6,-8,-10],[4,9,2,-6,-2]]
  for(let j=0;j<3;j++){
    if(rounds()[j].status==='EMPTY') {
      const quote=await snapshot(er)
      assert(Math.abs(quote.clock-quote.publish)<=1,'Pre-lock quote stale')
      const predicted=shapes[j].map(d=>Math.round(quote.price*(100000+d)/100000))
      run.forecasts[j]={shapeTenthsBps:shapes[j],quote,predicted}
      save()
      await submit(j,null,lockData(j,predicted),null)
    }
    const locked=rounds()[j]
    assert.deepEqual(locked.predicted,run.forecasts[j].predicted)
    assert.equal(locked.t0,locked.lockedAt+3)
    if(!paired[j])paired[j]={t0:locked.t0,points:{}}
    for(let i=locked.accepted;i<=5 && rounds()[j].status==='LOCKED';i++) {
      await submit(j,i,sampleData(j,i),locked.t0+4*i)
    }
    const completed=rounds()[j]
    assert(['VOID','SCORED'].includes(completed.status))
    console.log('round complete',j+1,JSON.stringify(completed))
    save()
  }
  active=false
  await Promise.allSettled(receipts)
  run.final=await account(er,state)
  run.after=await programHash(program,'finalized')
  assert.equal(run.before.hash,run.after.hash)
  assert.equal(run.before.deployedSlot,run.after.deployedSlot)
  assert(rawData(latest.value).equals(rawData(run.final.value)))
  save()
  // Let the already-running read-only 30-second observations finish.
  if(listener.subs.has(3))await until((paired.at(-1).t0+31)*1000)
  run.finished=new Date().toISOString()
  save()
  console.log('final ER slot',run.final.context.slot,'receipts',run.transactions.filter(t=>t.receipt).length,
    'logs',run.events.length,'status',rounds().map(r=>r.status))
} finally {
  active=false
  listener.close()
  await warmer
  save()
}
