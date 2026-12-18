import bs58 from 'bs58'
import legacy from '../phase1/pool.json' with {type:'json'}
import sessions from '../phase1/session-pool.json' with {type:'json'}
import pool from '../phase1/multi-pool.json' with {type:'json'}
import {market,SOL} from './markets.mjs'
import {T0_FORMULA,ZERO_BPS,gradeFor,trajectory} from './scoring.mjs'
import {ER,CLOCK,fmt,rpc} from './er-rpc.mjs'

export {ER,CLOCK,fmt,rpc}
export const FEED = SOL.feed
export const ORACLE = 'PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd'
export const PROGRAM = pool.program
// Each generation keeps its own program, serials and signature domain.
export const ACTIVE_POOL = pool.rounds
export const POOL = [...legacy.rounds,...sessions.rounds,...ACTIVE_POOL]
const previous = new Map([legacy,sessions].flatMap(p=>p.rounds.map(s=>[s.address,p.program])))
export const programFor = address => previous.get(address)??PROGRAM
export const supportsMessages = address => programFor(address)!==legacy.program
export const GRADES = ['', 'REKT', 'SHAKY', 'CLEAN', 'SNIPER']
export const REASONS = ['', 'Invalid oracle data', 'Repeated oracle update', 'Stale oracle price', 'Missed ±1s window']
export const STAGES = ['EMPTY', 'LOCKED', 'SCORED', 'VOID']
export const to64 = b => btoa(String.fromCharCode(...b))
export const from64 = s => Uint8Array.from(atob(s),x=>x.charCodeAt(0))
export const equal = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i])
export const concat = (...args) => {
  const b=new Uint8Array(args.reduce((n,a)=>n+a.length,0))
  let p=0
  for(const a of args) { b.set(a,p); p+=a.length }
  return b
}
export function check(ok,why='Invalid ER record') { if(!ok)throw Error(why) }
export const pubkey = address => {
  check(typeof address==='string' && address.length>=32 && address.length<=44,'Invalid address')
  const bytes=bs58.decode(address)
  check(bytes.length===32,'Invalid address')
  return bytes
}
export const numberAt = (b,i) => {
  const n=Number(new DataView(b.buffer,b.byteOffset,b.byteLength).getBigUint64(i,true))
  check(Number.isSafeInteger(n))
  return n
}
export function u64(n) {
  check(Number.isSafeInteger(n)&&n>=0)
  const b=new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0,BigInt(n),true)
  return b
}
// MagicBlock PriceUpdateV3 (144 bytes) appends a millisecond watermark to
// the same verified prefix as the 134-byte accounts in older receipts.
// The signed USD scale is pinned by market. The account stores decimal count.
export const isPriceAccount = (b,feed,exponent) =>
  (b.length===134||b.length===144) && b[40]===1 &&
  equal(b.subarray(0,8),[234,161,14,36,172,239,15,232]) &&
  equal(b.subarray(41,73),pubkey(feed)) &&
  new DataView(b.buffer,b.byteOffset,b.byteLength).getInt32(89,true)===-exponent
export const point = (info,assetId=SOL.id) => {
  const asset=market(assetId)
  check(info?.owner===ORACLE,'Wrong '+asset.ticker+'/USD oracle')
  const b=from64(info.data[0])
  check(isPriceAccount(b,asset.feed,asset.exponent),'Bad oracle account')
  const price=numberAt(b,73),publish=numberAt(b,93),slot=numberAt(b,125)
  check(price>0&&price<=100_000_000_000_000,'Invalid '+asset.ticker+' price')
  check(publish>0&&slot>0,'Missing oracle publication')
  return {price,publish,slot}
}
export function decode(info, expectedId) {
  const slot=POOL[expectedId-1]??POOL.find(s=>s.id===expectedId)
  check(slot?.id===expectedId,'Relic unavailable on ER')
  return decodeSlot(info,slot)
}
// Preview-only PDAs have their own serial range, outside the solo registry.
// The caller passes a pinned slot, never a serial from the network payload.
export function decodeSlot(info,slot) {
  const expectedId=slot.id
  check(info?.owner===programFor(slot.address),'Relic unavailable on ER')
  const b=from64(info.data[0])
  const multi=info.owner===PROGRAM
  check(b.length===(multi?800:640) && new TextDecoder().decode(b.slice(0,8))===(multi?'RELIC003':'RELIC002'))
  const id=numberAt(b,8)
  check(id===expectedId,'Wrong Relic')
  let pos=112
  const word=()=>{const v=numberAt(b,pos);pos+=8;return v}
  const array=n=>Array.from({length:n},word)
  const value={
    id,creator:bs58.encode(b.slice(16,48)),owner:bs58.encode(b.slice(48,80)),session:bs58.encode(b.slice(80,112)),
    transfers:word(),center:word(),status:STAGES[word()],accepted:word(),formula:word(),threshold:word(),
    score:word(),grade:GRADES[word()],reason:REASONS[word()],lockedAt:word(),t0:word(),lockPrice:word(),
    lockPublish:word(),lockSlot:word(),lockPostedSlot:word(),stroke:array(20),actual:array(6),
    published:array(6),executed:array(6),slots:array(6),postedSlots:array(6),committed:word(),
    assetId:multi?word():SOL.id,roundMs:multi?array(7):[],
    transferSigner:multi?bs58.encode(b.slice(704,736)):'',transferMs:[]
  }
  if(multi){
    pos=736
    value.transferMs=array(8)
    check([...value.roundMs,...value.transferMs].every(ms=>ms<=60000))
  }
  check(value.status && value.accepted<=6)
  if(value.status!=='EMPTY'){
    market(value.assetId)
    check(value.threshold===ZERO_BPS && (value.formula===2||multi&&value.formula===T0_FORMULA) && value.t0===value.lockedAt+2)
    const cap=100_000_000_000_000
    check(value.center>0&&value.center<=cap&&value.stroke.every(p=>p>0&&p<=cap&&
      Math.abs(p-value.center)<=Math.floor((value.center*ZERO_BPS+5000)/10000)),'Invalid drawing')
    for(let i=0;i<value.accepted;i++){
      check(value.actual[i]>0&&value.actual[i]<=cap && value.published[i]>(value.published[i-1]??value.lockPublish)
        && value.postedSlots[i]>(value.postedSlots[i-1]??value.lockPostedSlot)
        && Math.abs(value.published[i]-value.t0-4*i)<=1
        && value.executed[i]>=value.t0+4*i && value.postedSlots[i]<=value.slots[i]
        && Math.abs(value.published[i]-value.executed[i])<=1,'Invalid checkpoint')
    }
    if(value.status==='SCORED'||value.status==='LOCKED'){
      const final=value.status==='SCORED'
      check(final===(value.accepted===6)&&value.lockPrice>0&&value.lockPrice<=cap&&
        Math.abs(value.lockPublish-value.lockedAt)<=1&&value.lockPostedSlot<=value.lockSlot&&!value.reason)
      const {score}=trajectory(value)
      check(value.score===score&&value.grade===(final?gradeFor(score):''),'Invalid ER score')
    }
    if(value.status==='VOID')check(value.score===65535&&value.reason)
  }
  return value
}
export const lockData=(session,center,stroke)=>{
  check(stroke.length===20)
  return concat([1],pubkey(session),u64(center),...stroke.map(u64))
}
export const sampleData=i=>Uint8Array.of(2,i)
export const transferData=sequence=>concat([3],u64(sequence))

// Fixed Solana legacy message with one signer and one instruction. No fee
// transfers, other signers, arbitrary program selection or extra instructions.
// Checked against web3.js in the wire tests. The program treats account #0
// as owner on lock/transfer and as the scoped ephemeral crank when sampling.
export function message(signer,address,hash,data,receiver,assetId=SOL.id) {
  const program=programFor(address)
  check(program===PROGRAM||assetId===SOL.id)
  const keys=receiver ? [signer,address,receiver,program] : [signer,address,market(assetId).feed,CLOCK,program]
  check(new Set(keys).size===keys.length)
  const ix=receiver?[0,1,2]:[0,1,2,3]
  const len=data.length<128?[data.length]:[128|(data.length&127),data.length>>7]
  return concat([1,0,keys.length-2,keys.length],...keys.map(pubkey),pubkey(hash),
    [1,keys.length-1,ix.length],ix,len,data)
}
export function signed(signature,bytes) {
  check(signature.length===64)
  return {signature:bs58.encode(signature),wire:to64(concat([1],signature,bytes))}
}
export const read=async (slot,commitment=fmt.commitment)=>
  decode((await rpc('getAccountInfo',[slot.address,{...fmt,commitment}])).value,slot.id)
export const latest=async()=> (await rpc('getLatestBlockhash',[{commitment:'processed'}])).value.blockhash
export async function sendWire(tx,timeout=1700) {
  const id=await rpc('sendTransaction',[tx.wire,{encoding:'base64',skipPreflight:true,
    preflightCommitment:'processed'}],timeout)
  check(id===tx.signature,'ER transaction signature mismatch')
  return id
}
export const pause=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)))
export const explorer=(id,type='tx',base=false)=>
  'https://explorer.solana.com/'+type+'/'+id+(base?'?cluster=devnet':'?cluster=custom&customUrl='+encodeURIComponent(ER))

export const MAGIC='Magic11111111111111111111111111111111111111'
export const CONTEXT='MagicContext1111111111111111111111111111111'
export function commitMessage(signer,address,hash,observation){
  const program=programFor(address)
  let data=Uint8Array.of(4)
  if(observation){
    const {version,ms}=observation
    check(program===PROGRAM&&version>0&&ms.length===(version===1?7:1))
    data=concat(data,u64(version),...ms.map(u64))
  }
  return concat([1,0,2,5],...[signer,address,CONTEXT,MAGIC,program,hash].map(pubkey),[1,4,4,0,1,2,3,data.length],data)
}
export async function makeKey(){
  const pair=await crypto.subtle.generateKey({name:'Ed25519'},false,['sign','verify'])
  const address=bs58.encode(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)))
  return {address,key:pair.privateKey}
}
export const localSign=async (signer,bytes)=>signed(new Uint8Array(
  await crypto.subtle.sign({name:'Ed25519'},signer.key,bytes)),bytes)
export async function commitRelic(slot,observation) {
  const payer=observation?.signer??await makeKey()
  const bytes=commitMessage(payer.address,slot.address,await latest(),observation)
  const tx=payer.sign?await payer.sign(bytes):await localSign(payer,bytes)
  await sendWire(tx)
  return tx.signature
}
