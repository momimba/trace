import { PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY } from '@solana/web3.js'
import { DLP, FEED, REGIONS, rawData } from './rpc.mjs'
import { meta, instruction } from './tx.mjs'
import { strict as assert } from 'node:assert'

export function addresses(program,payer,nonce) {
  const pda=(id,...seeds)=>PublicKey.findProgramAddressSync(seeds.map(s=>Buffer.from(s)),id)[0]
  const state=pda(program,'draw',payer.toBuffer(),nonce)
  const buffer=pda(program,'buffer',state.toBuffer())
  const record=pda(DLP,'delegation',state.toBuffer())
  const metadata=pda(DLP,'delegation-metadata',state.toBuffer())
  return {state,buffer,record,metadata}
}

export function delegateIx(program, payer, nonce, region) {
  const {state,buffer,record,metadata}=addresses(program,payer,nonce)
  return instruction(program,[
    meta(payer,true,true),meta(state,true),meta(program),meta(buffer,true),
    meta(record,true),meta(metadata,true),meta(DLP),meta(SystemProgram.programId),meta(REGIONS[region])
  ],Buffer.concat([Buffer.of(0),nonce]))
}

export function gameIx(program,payer,state,data){
  return instruction(program,[meta(payer,false,true),meta(state,true),meta(FEED),meta(SYSVAR_CLOCK_PUBKEY)],data)
}
export function lockData(round,predicted) {
  assert.equal(predicted.length,5)
  const data=Buffer.alloc(42)
  data.set([1,round])
  predicted.forEach((value,i)=>data.writeBigUInt64LE(BigInt(value),2+8*i))
  return data
}
export const sampleData=(round,index)=>Buffer.of(2,round,index)
export const statusNames=['EMPTY','LOCKED','SCORED','VOID']
export const reasons=['OK','INVALID_FEED','NON_INCREASING_UPDATE','STALE','MISSED_WINDOW']

export function decode(info,program,payer,nonce) {
  assert.equal(info.owner,String(program))
  const b=rawData(info)
  assert.equal(b.length,1152)
  assert.equal(b.toString('ascii',0,8),'DRAWv001')
  assert(b.subarray(8,40).equals(payer.toBuffer()))
  assert(b.subarray(40,48).equals(nonce))
  let p=48
  const word=()=>{ const v=Number(b.readBigUInt64LE(p)); p+=8; return v }
  const array=n=>Array.from({length:n},word)
  return Array.from({length:3},()=>({
    status:statusNames[word()],accepted:word(),formula:word(),score:word(),reason:reasons[word()],
    lockedAt:word(),t0:word(),lockPrice:word(),lockPublish:word(),lockSlot:word(),lockPostedSlot:word(),
    predicted:array(5),actual:array(6),published:array(6),executed:array(6),slots:array(6),postedSlots:array(6)
  }))
}
