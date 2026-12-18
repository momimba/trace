import {randomBytes} from 'node:crypto'
import {authentic,bindingFor,validateLock} from './contract.mjs'

export const INVITE_MS=300_000, LOCK_MS=45_000
export const receiptDeadline=room=>Number.isSafeInteger(room.finishedAt)?room.finishedAt+120_000:0
export class RequestError extends Error {
  constructor(status,reason){super(reason);this.status=status}
}
function requireThat(ok,status,reason){
  if(!ok)throw new RequestError(status,reason)
}
const timedOut=(room,now)=>room.phase==='waiting'&&now>=room.expires?'invite':
  room.phase==='drawing'&&now>=room.scope.deadline?'lock':undefined

// Expiration is computed on every read, including the first after a long
// sleep. An abandoned invite needs no timer, task or reserved slot.
export function expire(rooms,now){
  for(const [id,r] of Object.entries(rooms)){
    const why=timedOut(r,now)
    if(why)rooms[id]={phase:'expired',why,at:now}
    else if(r.phase==='expired'&&now-r.at>INVITE_MS)delete rooms[id]
  }
}

export function freeSlots(rooms,pool){
  const taken=new Set(Object.values(rooms).flatMap(r=>r.slots?.map(s=>s.id)??[]))
  return pool.filter(s=>!taken.has(s.id))
}

// Positive allowlist only. Even a locked participant cannot fetch receipt
// handles, partner signatures, signed wires, stats or a second line early.
export function playerView(room,wallet){
  if(!room||room.phase==='expired')return {phase:'expired',why:room?.why??'invite'}
  const {phase,scope,locks,records}=room
  const seat=scope.wallets.indexOf(wallet)
  if(seat<0)return phase==='waiting'?{phase:'invite',expires:room.expires}:{phase:'full'}
  const view={phase,seat,expires:room.expires,scope,locked:locks.map(Boolean),
    mine:locks[seat]?.offsets}
  if(phase==='void')return {...view,why:room.why}
  if(phase==='live'){
    const r=records[0]
    view.t0=r.t0
    view.actual=r.actual.slice(0,r.accepted)
    view.published=r.published.slice(0,r.accepted)
  }
  if(phase==='result'){
    const {slots,salt,ranking,receipts}=room
    view.receiptDeadline=receiptDeadline(room)
    view.result={slots,salt,locks,records,ranking,receipts}
  }
  return view
}

export function roomService({update,pool,now=Date.now,available=async slots=>slots,observe,recheck}){
  return async request=>{
    const {action,id,wallet,lock,at}=request
    requireThat(await authentic(request).catch(()=>false),401,'identity')
    requireThat(Math.abs(now()-at)<90_000,401,'clock')
    // This signed action only checks an existing pair. Never reserve slots,
    // restart the worker or run network reads inside a ledger retry.
    if(action==='receipts'){
      const room=await update(rooms=>rooms[id])
      requireThat(room?.phase==='result'&&room.scope.wallets.includes(wallet),403,'denied')
      const pending=!room.receipts.complete&&now()>=receiptDeadline(room)
      return {view:playerView(pending?await recheck(update,room):room,wallet)}
    }
    return update(async rooms=>{
      // Only lobby requests read inventory. Take the deadline timestamp
      // after that read. A concurrent reservation forces a fresh CAS pass.
      expire(rooms,now())
      const current=rooms[id]
      const opening=action==='create'&&!current||current?.phase==='waiting'
      const unreserved=opening?freeSlots(rooms,pool):[]
      const candidates=unreserved.length>=2?await available(unreserved):[]
      const time=now()
      expire(rooms,time)
      let r=rooms[id]
      const free=opening?freeSlots(rooms,candidates):[]
      if(opening&&r?.phase!=='expired'&&free.length<2)return {view:{phase:'capacity',pairsLeft:0}}
      if(action==='create'&&!r){
        // Completed proofs stay readable and still hold their slots.
        // Only outstanding invitations count against the invite limit.
        const waiting=Object.values(rooms).filter(r=>r.phase==='waiting')
        requireThat(waiting.length<96,429,'busy')
        requireThat(waiting.filter(r=>r.scope.wallets[0]===wallet).length<5,429,'busy')
        rooms[id]=r={phase:'waiting',scope:{id,wallets:[wallet]},expires:time+INVITE_MS,locks:[null,null]}
      }
      if(!r||r.phase==='expired')return {view:playerView(r,wallet)}
      let seat=r.scope.wallets.indexOf(wallet)
      if(action==='join'&&seat<0&&r.phase==='waiting'){
        r.slots=free.slice(0,2)
        r.salt=randomBytes(24).toString('hex')
        r.scope.binding=await bindingFor(r.slots,r.salt)
        r.scope.wallets.push(wallet)
        r.scope.deadline=time+LOCK_MS
        r.phase='drawing'
        seat=1
      }
      if(action==='lock'){
        requireThat(seat>=0,403,'denied')
        requireThat(!r.locks[seat],409,'locked')
        requireThat(r.phase==='drawing',409,'closed')
        requireThat(await validateLock(r.scope,seat,lock).then(()=>true,()=>false),400,'prediction')
        if(now()>=r.scope.deadline){
          expire(rooms,now())
          return {view:playerView(rooms[id],wallet)}
        }
        r.locks[seat]={signature:lock.signature,offsets:lock.offsets}
        if(r.locks.every(Boolean)){
          r.phase='sealed'
          r.sealedAt=now()
        }
      }
      // A stale worker can only retransmit the same persisted packet.
      // Polling either device also recovers a terminated background worker.
      const working=r.phase==='sealed'||r.phase==='live'||(r.phase==='result'&&!r.receipts.complete&&
        time<receiptDeadline(r))
      const run=seat>=0&&working&&!(r.lease>time)
      if(run)r.lease=time+4200
      const view=playerView(r,wallet)
      // Run the optional read only after the winning transaction, never
      // inside a CAS retry. The private round stays in this closure.
      if(seat>=0&&action==='state'&&r.phase==='live'&&observe)
        return {view,run,watch:()=>observe(r,request),verifiedAt:r.verifiedAt}
      return {view,run,...(r.phase==='result'&&seat>=0?{verifiedAt:r.verifiedAt}:{})}
    })
  }
}
