// Server-only adapter. No sponsor, user or deployer key is loaded here.
// Two wallet proofs, two direct lock instructions, ONE transaction. Each
// subsequent transaction samples BOTH accounts under the same session.
import {Ed25519Program,Keypair,PublicKey} from '@solana/web3.js'
import bs58 from 'bs58'
import {instruction,meta,sign} from '../scripts/tx.mjs'
import {CLOCK,FEED,POOL,PROGRAM,check,commitRelic,decodeSlot,fmt,from64,latest,lockData,
  numberAt,pause,point,pubkey,rpc,sampleData,sendWire} from '../shared/protocol.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import {CENTER,bindingFor,matchPair,strokeFor,validateLock} from './contract.mjs'
import registry from './slots.json' with {type:'json'}

const program=new PublicKey(PROGRAM)
const play=(signer,slot,data)=>instruction(program,[
  meta(signer.publicKey,false,true),meta(slot.address,true),meta(FEED),meta(CLOCK)
],Buffer.from(data))

export function checkSlots(slots){
  check(slots.length===2&&slots[0].address!==slots[1].address&&slots.every(slot=>
    registry.duel.some(s=>s.id===slot.id&&s.address===slot.address)&&
    !POOL.some(s=>s.id===slot.id||s.address===slot.address)),'Expected two dedicated duel accounts')
}

export async function inspectPair(slots,clock,commitment='processed',timeout=2000,withQuote=false){
  checkSlots(slots)
  const sent=Date.now()
  const keys=[...slots.map(s=>s.address),CLOCK]
  if(withQuote)keys.push(FEED)
  const {value}=await rpc('getMultipleAccounts',[keys,{...fmt,commitment}],timeout)
  clock?.observe(numberAt(from64(value[2].data[0]),32),sent)
  const pair={accounts:value.slice(0,2),records:slots.map((s,i)=>decodeSlot(value[i],s))}
  // A phone without a direct feed can receive a display tick in the
  // same read. Failure of this optional field can't invalidate the pair.
  if(withQuote&&value[3]){
    try{
      point(value[3])
      pair.quote={owner:value[3].owner,data:value[3].data}
    }catch{ /* Ignore a malformed display quote. */ }
  }
  return pair
}

// Create the entire signed packet once. Persist only finished transactions.
// Any relayer can retransmit a packet. No relay can amend or rescale a line.
export async function preparePair({scope,locks,slots,salt},clock=new ERClock()){
  checkSlots(slots)
  check(locks.length===2&&scope.binding===await bindingFor(slots,salt),'Account binding mismatch')
  const proofs=await Promise.all(locks.map(async (lock,i)=>Ed25519Program.createInstructionWithPublicKey({
    publicKey:pubkey(scope.wallets[i]),message:await validateLock(scope,i,lock),signature:bs58.decode(lock.signature)
  })))
  const creators=[Keypair.generate(),Keypair.generate()],session=Keypair.generate()
  const crank=String(session.publicKey)
  const actions=slots.map((slot,i)=>play(creators[i],slot,lockData(crank,CENTER,strokeFor(locks[i].offsets))))
  const sent=Date.now()
  const [{value},hash]=await Promise.all([
    rpc('getMultipleAccounts',[[...slots.map(s=>s.address),FEED,CLOCK],fmt]),latest()
  ])
  const second=numberAt(from64(value[3].data[0]),32)
  clock.observe(second,sent)
  check(Math.abs(point(value[2]).publish-second)<=1,'Stale SOL oracle')
  check(slots.every((s,i)=>decodeSlot(value[i],s).status==='EMPTY'),'Account already in use')
  const lock=sign(creators[0],[...proofs,...actions],hash,[creators[1]])
  const samples=Array.from({length:6},(_,i)=>sign(session,slots.map(s=>play(session,s,sampleData(i))),hash))
  return {lock,samples,crank,creators:creators.map(k=>String(k.publicKey))}
}

export function checkedPair({locks,packet},records){
  const first=matchPair(records,locks)
  check(first.session===packet.crank&&records.every((r,i)=>r.creator===packet.creators[i]),'Different signed round')
  return first
}

export async function startPair(round,clock){
  const {slots,packet}=round
  const started=Date.now()
  for(let n=0;Date.now()-started<5200;n++){
    if(n===0||n===3||n===7)void sendWire(packet.lock).catch(()=>{})
    await pause(n?140:90)
    const result=await inspectPair(slots,clock,'processed',900).catch(()=>null)
    if(!result||result.records.every(r=>r.status==='EMPTY'))continue
    checkedPair(round,result.records)
    return result.records
  }
  throw Error('Paired lock not confirmed')
}

// All six deadlines share the lower bound measured at lock. A whole-second
// reading late in its second can leave nearly a second of avoidable slack
// on every send. Bracket the *intervening* second during the existing lead-in.
// Only an observed clock transition can tighten the bound. Never estimate an
// earlier send from a midpoint, a price, or either player's clock.
export async function refineClock(clock,t0,read=async()=>{
  const {value}=await rpc('getAccountInfo',[CLOCK,fmt],180)
  return numberAt(from64(value.data[0]),32)
},now=Date.now,sleep=pause){
  const width=clock.upper-clock.lower
  if(width<240||width>1200)return
  const boundary=(t0-1)*1000
  const earliest=boundary-clock.upper
  for(let i=1;i<=3;i++){
    const at=earliest+width*i/4
    if(at<now())continue
    await sleep(at-now())
    const sent=now()
    if(sent>=boundary-clock.lower)return
    try{
      const second=await read()
      const received=now()
      if(second!==t0-1)continue
      const lower=boundary-received
      if(lower>clock.lower&&lower<=clock.upper)clock.observe(second,sent,received)
      return
    }catch{return} // The original conservative deadlines remain usable.
  }
}

export const pairReadDelay=115

// Deadlines are armed independently. Neither a slow status read nor the
// coordinator's durable writes can move the next sample to a later second.
export async function samplePair(round,initial,clock,onUpdate=()=>{}){
  const {slots,packet}=round
  let current=initial
  const start=checkedPair(round,initial)
  check(clock.last,'ER clock unavailable')
  if(start.status==='LOCKED'&&!start.accepted)await refineClock(clock,start.t0)
  const refresh=async()=>{
    const result=await inspectPair(slots,clock,'processed',1150).catch(()=>null)
    if(!result)return
    const next=checkedPair(round,result.records)
    if(current[0].status!=='LOCKED'||(next.status==='LOCKED'&&next.accepted<=current[0].accepted))return
    current=result.records
    await onUpdate(current)
  }
  await Promise.all(packet.samples.map(async (tx,i)=>{
    if(i<start.accepted||start.status!=='LOCKED')return
    const target=(start.t0+i*4)*1000
    for(const offset of [180,570,1020,1500,3100]){
      if(current[0].status!=='LOCKED'||current[0].accepted>i)return
      await pause(clock.until(target+offset))
      if(current[0].status!=='LOCKED'||current[0].accepted>i)return
      if(offset===3100){
        // After the program's grace period, a fresh permissionless signer
        // may only record a missed observation. Never backfill a price.
        await refresh()
        if(current[0].status==='LOCKED'&&current[0].accepted===i)await expirePair(slots,i)
      }else if(current[0].accepted===i)void sendWire(tx,950).catch(()=>{})
      await pause(pairReadDelay)
      await Promise.race([refresh(),pause(250)])
    }
  }))
  const final=await inspectPair(slots,null,'finalized',5000)
  checkedPair(round,final.records)
  return final
}

export async function expirePair(slots,index){
  checkSlots(slots)
  const payer=Keypair.generate()
  await sendWire(sign(payer,slots.map(s=>play(payer,s,sampleData(index))),await latest()))
}

export async function snapshotPair(slots,records){
  checkSlots(slots)
  check(records.every(r=>r.status==='SCORED'&&r.accepted===6),'No score to commit')
  return Promise.all(slots.map((slot,i)=>records[i].committed?null:commitRelic(slot)))
}
