import {ERClock} from '../shared/er-clock.mjs'
import {check,fmt,pause,rpc,sendWire,commitMessage,localSign,makeKey,latest} from '../shared/protocol.mjs'
import {L1,DLP,rpc as request} from '../scripts/rpc.mjs'
import {checkedPair,inspectPair,preparePair,samplePair,startPair} from './er.mjs'
import {completeReceipts,rankPair} from './contract.mjs'
import {receiptDeadline} from './rooms.mjs'

// Confirm that all seven successful signatures occur against BOTH PDAs.
// This excludes two individually valid records from separate transactions.
async function confirmHistory({slots,packet},records){
  const expected=[packet.lock,...packet.samples].map(tx=>tx.signature)
  const histories=await Promise.all(slots.map(s=>rpc('getSignaturesForAddress',
    [s.address,{limit:20,commitment:'finalized'}],3000)))
  for(const [i,r] of records.entries()){
    const accepted=histories[i].filter(h=>h.err===null&&h.slot>=r.lockSlot&&h.slot<=r.slots[5]).reverse()
    const targets=[r.lockSlot,...r.slots]
    check(accepted.length===7&&expected.every((sig,j)=>accepted[j].signature===sig&&accepted[j].slot===targets[j]),
      'Unconfirmed paired history')
  }
  return {lock:expected[0],samples:expected.slice(1)}
}

async function commitWires(slots){
  const hash=await latest()
  return Promise.all(slots.map(async s=>{
    const signer=await makeKey()
    return localSign(signer,commitMessage(signer.address,s.address,hash))
  }))
}

// One read-only pass against the two bound accounts. A late manual check
// must never send a wire, extend the worker lease, or repeat on its own.
export async function checkSnapshots(update,round){
  const {slots,packet,scope,receipts}=round
  const {records,accounts}=await inspectPair(slots,null,'finalized')
  checkedPair(round,records)
  if(!records.every(r=>r.status==='SCORED'&&r.committed===1))return round
  const history=await Promise.all(slots.map(s=>rpc('getSignaturesForAddress',[s.address,{limit:10,commitment:'finalized'}])))
  const commits=packet.commits.map(tx=>tx.signature)
  if(!history.every((rows,i)=>rows.some(v=>v.err===null&&v.slot>records[i].slots[5]&&v.signature===commits[i])))return round
  const config={...fmt,commitment:'finalized'}
  const base=await request(L1,'getMultipleAccounts',[slots.map(s=>s.address),config],3200).catch(()=>null)
  const matched=base&&accounts.every((a,i)=>base.value[i]?.owner===String(DLP)&&a.data[0]===base.value[i].data[0])
  const snapshots=matched?await Promise.all(slots.map(async s=>{
    const rows=await request(L1,'getSignaturesForAddress',[s.address,{limit:4,commitment:'finalized'}],3000)
    return rows.find(t=>t.err===null&&t.signature!==s.delegation)?.signature
  })):undefined
  const verified={...receipts,commits,snapshots,complete:true}
  return update(rooms=>{
    const r=rooms[scope.id]
    check(r?.phase==='result'&&r.scope.binding===scope.binding&&r.receipts.lock===receipts.lock)
    if(!r.receipts.complete){
      r.receipts.commits=commits
      const deadline=receiptDeadline(r)
      if(Date.now()<deadline)r.lease=Math.min(deadline,Date.now()+35_000)
      if(completeReceipts(verified)){
        r.receipts=verified
        delete r.packet
      }
    }
    return r
  })
}

async function snapshots(round,update){
  const {slots,packet}=round
  const deadline=receiptDeadline(round)
  if(!packet.commits||Date.now()>=deadline)return
  const final=await inspectPair(slots,null,'finalized')
  checkedPair(round,final.records)
  if(Date.now()>=deadline)return
  await Promise.all(packet.commits.map((tx,i)=>final.records[i].committed?null:sendWire(tx).catch(()=>null)))
  for(const delay of [550,1250,2200,4000,6000,7500]){
    if(Date.now()+delay>=deadline)return
    await pause(delay)
    if(Date.now()>=deadline||(await checkSnapshots(update,round)).receipts.complete)return
  }
}

// The persisted packet is a one-shot outbox. Sending a duplicate signature
// cannot create a fresh round. No device has to stay open to crank the ER.
export async function relay(update,id){
  const save=fn=>update(rooms=>{
    const r=rooms[id]
    if(r&&r.phase!=='void'&&!r.receipts?.complete)fn(r)
    return r
  })
  let round=await update(rooms=>rooms[id])
  if(!round||round.receipts?.complete)return
  try{
    if(round.phase==='result')return await snapshots(round,update)
    if(!['sealed','live'].includes(round.phase))return
    const clock=new ERClock()
    let records
    if(!round.packet){
      if(Date.now()>round.sealedAt+12_000)throw Error('Start expired')
      const packet=await preparePair(round,clock)
      round=await save(r=>{
        if(r.phase==='sealed'&&!r.packet){
          r.packet=packet
          r.lease=Date.now()+5400
        }
      })
      if(round.packet?.lock.signature!==packet.lock.signature)return
    }else{
      records=(await inspectPair(round.slots,clock)).records
      if(records.every(r=>r.status==='EMPTY')){
        if(Date.now()>round.sealedAt+12_000)throw Error('Start expired')
        records=null
      }
    }
    records??=await startPair(round,clock)
    checkedPair(round,records)
    const progress=rows=>{
      if(rows[0].status!=='LOCKED')return
      const verifiedAt=Date.now()
      return save(r=>{
        if(!['live','sealed'].includes(r.phase)||
          (r.records&&r.records[0].accepted>=rows[0].accepted))return
        r.phase='live'
        r.records=rows
        r.verifiedAt=verifiedAt
        r.lease=Date.now()+6400
      }).catch(()=>{}) // A slow store must not cost the next sample.
    }
    const initial=progress(records)
    const final=await samplePair(round,records,clock,progress)
    await initial
    const first=checkedPair(round,final.records)
    if(first.status==='VOID'){
      await save(r=>{
        if(r.phase==='result')return
        r.phase='void'
        r.why=first.accepted===0?'baseline':'checkpoint'
        r.records=final.records
        delete r.packet
      })
      return
    }
    const verifiedAt=Date.now()
    const ranking=rankPair(final.records,round.locks)
    const [receipts,commits]=await Promise.all([confirmHistory(round,final.records),commitWires(round.slots)])
    round=await save(r=>{
      if(r.phase==='result')return
      Object.assign(r,{phase:'result',records:final.records,ranking,receipts,verifiedAt,finishedAt:Date.now(),lease:Date.now()+35_000})
      r.packet.commits=commits
    })
    if(round.phase==='result'&&round.packet)await snapshots(round,update)
  }catch{
    // Never log a private drawing, wallet proof, wire or storage credential.
    // Retry transport failures with the existing packet only. A timeout is a
    // coordinator void, distinct from a confirmed program VOID.
    await save(r=>{
      if(r.phase==='result'){r.lease=Date.now()+9000;return}
      if(Date.now()-r.sealedAt>38_000){
        r.phase='void'
        r.why='verification'
        delete r.packet
      }else r.lease=Date.now()+800
    })
  }
}
