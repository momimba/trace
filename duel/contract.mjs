// The same contract runs in a Device wallet, the relay and the receipt audit.
// One tick is 0.0001 bps. A fixed center makes all 20 signed offsets exact.
import bs58 from 'bs58'
import {PROGRAM, FEED, check, pubkey} from '../shared/protocol.mjs'
import {T0_FORMULA, ZERO_BPS, trajectory} from '../shared/scoring.mjs'
import {SOL} from '../shared/markets.mjs'

export const CENTER=100_000_000, TICKS=CENTER/10_000, LIMIT=ZERO_BPS*TICKS
const encoder=new TextEncoder()
const digest=async items=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(items))))
const domain=['TRACE duel v1','Solana devnet','MagicBlock EU',PROGRAM,SOL.id,FEED,T0_FORMULA,CENTER,LIMIT,20,4,1]
export const bindingFor=async (slots,salt)=>bs58.encode(await digest(
  [...domain,'accounts',salt,...slots.map(s=>[s.id,s.address])]))

export function strokeFor(offsets){
  check(Array.isArray(offsets)&&offsets.length===20&&offsets.every(x=>Number.isSafeInteger(x)&&Math.abs(x)<=LIMIT),
    'Invalid fixed-scale drawing')
  return offsets.map(x=>CENTER+x)
}
export async function predictionBytes({id,binding,wallets,deadline},seat,offsets){
  check(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)&&Number.isSafeInteger(deadline)&&deadline>0)
  check(Array.isArray(wallets)&&wallets.length===2&&wallets[0]!==wallets[1]&&(seat===0||seat===1))
  wallets.forEach(pubkey)
  pubkey(binding)
  const hash=await digest([...domain,'lock',id,binding,wallets,deadline,seat,strokeFor(offsets)])
  return encoder.encode('TRACE duel v1 '+bs58.encode(hash))
}
export async function validateLock(scope,seat,{offsets,signature}){
  const message=await predictionBytes(scope,seat,offsets)
  const key=await crypto.subtle.importKey('raw',pubkey(scope.wallets[seat]),'Ed25519',false,['verify'])
  check(typeof signature==='string'&&signature.length<=88&&
    await crypto.subtle.verify('Ed25519',key,bs58.decode(signature),message),'Invalid Device wallet signature')
  return message
}

// decodeSlot validates each record independently, including target windows,
// freshness, monotonic slots/publications and each integer program score.
// Equality is stricter: even two valid prices in the same second can differ.
export function matchPair([a,b],locks){
  check(a.id!==b.id&&a.creator!==b.creator&&a.session===b.session,'Unpaired accounts')
  check(a.assetId===SOL.id&&a.formula===T0_FORMULA&&a.center===CENTER,'Wrong duel terms')
  for(const field of ['assetId','formula','threshold','center','lockedAt','lockSlot','lockPrice',
    'lockPublish','lockPostedSlot','t0','status','accepted','reason']){
    check(a[field]===b[field],'Mismatch: '+field)
  }
  for(const [i,r] of [a,b].entries()){
    check(strokeFor(locks[i].offsets).every((p,j)=>r.stroke[j]===p),'Signed curve mismatch')
  }
  for(const field of ['actual','published','postedSlots','executed','slots']){
    check(a[field].length===6&&b[field].length===6&&a[field].every((v,i)=>v===b[field][i]),'Mismatch: '+field)
  }
  return a
}
const abs=x=>x<0n?-x:x
// One common rational denominator for both seats. Share these numerators
// between final ranking and checkpoint-by-checkpoint lead changes.
export const errorAt=(r,i)=>abs(BigInt(r.actual[i])*BigInt(CENTER)-
  BigInt(r.stroke[4*i-1])*BigInt(r.actual[0]))
export const meanBps=(total,baseline,count)=>Number(abs(total)*10_000n)/
  Number(BigInt(count)*BigInt(CENTER)*BigInt(baseline))

export function rankPair(records,locks){
  const a=matchPair(records,locks)
  check(a.status==='SCORED'&&a.accepted===6,'Missing verified checkpoint')
  const basis=BigInt(CENTER)*BigInt(a.actual[0])
  const players=records.map(r=>{
    const {score,deltas}=trajectory(r)
    check(score===r.score,'Wrong program score')
    const errors=r.actual.slice(1).map((_,i)=>errorAt(r,i+1))
    const total=errors.reduce((sum,e)=>sum+e,0n)
    return {score,deltas,total}
  })
  // Both denominators are identical. Compare integer numerators BEFORE
  // converting any values to floating point for presentation.
  const diff=players[0].total-players[1].total
  const bps=n=>meanBps(n,a.actual[0],5)
  return {winner:diff===0n?null:diff<0n?0:1,margin:bps(diff),denominator:String(5n*basis),
    players:players.map(({score,deltas,total})=>({score,deltas,mean:bps(total),numerator:String(total*10_000n)}))}
}

// No shared login cookie. A URL permits the second seat to be claimed,
// never access to the first player's private view.
export function accessBytes({id,wallet,action,at}){
  check(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)&&Number.isSafeInteger(at))
  check(['create','join','state','lock','receipts'].includes(action))
  pubkey(wallet)
  return encoder.encode(JSON.stringify([...domain,'access',id,wallet,action,at]))
}
export async function authentic(request){
  const payload=accessBytes(request)
  const key=await crypto.subtle.importKey('raw',pubkey(request.wallet),'Ed25519',false,['verify'])
  const proof=request.proof
  return typeof proof==='string'&&proof.length<=88&&crypto.subtle.verify('Ed25519',key,bs58.decode(proof),payload)
}

const reference=id=>typeof id==='string'&&id.length<=88&&bs58.decodeUnsafe(id)?.length===64
export const receiptPair=ids=>Array.isArray(ids)&&ids.length===2&&ids[0]!==ids[1]&&ids.every(reference)

// Check the references separately from the account and signature checks.
export function completeReceipts(r){
  return r?.complete===true&&reference(r.lock)&&Array.isArray(r.samples)&&r.samples.length===6&&
    r.samples.every(reference)&&receiptPair(r.commits)&&receiptPair(r.snapshots)&&
    new Set([r.lock,...r.samples,...r.commits,...r.snapshots]).size===11
}

// A response must describe this exact invitation and the same Device
// Wallet throughout a refresh, a retry, and the final reveal.
export function checkView(view,id,wallet,previous){
  check(view.phase==='result'||view.result===undefined,'Early result')
  if(['expired','full','invite'].includes(view.phase))return
  const {scope,seat,mine}=view
  check([0,1].includes(seat)&&scope?.id===id&&scope.wallets[seat]===wallet,'Wrong room or seat')
  if(previous?.scope?.binding){
    const before=previous.scope
    check(seat===previous.seat&&scope.binding===before.binding&&scope.deadline===before.deadline&&
      scope.wallets[1-seat]===before.wallets[1-seat],'Room changed')
  }
  if(previous?.mine)check(JSON.stringify(previous.mine)===JSON.stringify(mine),'Prediction changed')
  if(view.phase==='live'){
    const {actual,published,t0}=view
    check(!!mine&&Number.isSafeInteger(t0)&&t0>0&&Array.isArray(actual)&&actual.length<=6&&
      Array.isArray(published)&&published.length===actual.length,'Invalid observation count')
    for(let i=0;i<actual.length;i++)
      check(Number.isSafeInteger(actual[i])&&actual[i]>0&&actual[i]<=100_000_000_000_000&&
        Number.isSafeInteger(published[i])&&published[i]>(published[i-1]??0)&&
        Math.abs(published[i]-t0-i*4)<=1,'Invalid live checkpoint')
  }
  if(view.phase==='result'){
    check(!!mine&&JSON.stringify(mine)===JSON.stringify(view.result.locks[seat].offsets),'My final line changed')
  }
  if(previous?.t0&&view.phase!=='void'){
    const final=view.result?.records[0]
    check((view.t0??final?.t0)===previous.t0,'T0 changed')
    for(const field of ['actual','published']){
      const current=view[field]??final?.[field]
      check(previous[field].every((v,i)=>v===current?.[i]),'Checkpoint changed')
    }
  }
}
