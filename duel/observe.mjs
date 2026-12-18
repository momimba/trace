import {check,pause} from '../shared/protocol.mjs'
import {checkedPair,inspectPair,pairReadDelay} from './er.mjs'
import {playerView} from './rooms.mjs'

// At +20 the browser can ask for the result in parallel with the final
// price. Only a result already published by the normal verification worker
// can finish this read. Bound the wait and use ordinary retry on failure.
export async function followResult(state,read,now=Date.now,sleep=pause){
  if(state.view.phase!=='live'||state.view.actual.length!==5)return state
  const end=(state.view.t0+20)*1000
  if(Math.abs(now()-end)>1400)return state
  for(const ms of [220,160,140,130,140,180,240]){
    if(now()+ms>end+1650)break
    await sleep(ms)
    state=await read()
    if(state.view.phase!=='live')break
  }
  return state
}

// A signed state read can arrive just before a boundary. Wait here, close
// to the ER, for the pair rather than paying another device round trip and
// Blob read. This read-only path never submits, leases, ranks or persists.
// The durable room and its existing recovery worker remain authoritative.
export async function observeNext(room,{wallet,after,quote},read=inspectPair,now=Date.now,sleep=pause){
  const first=room.records?.[0]
  if(room.phase!=='live'||!room.packet||!room.scope.wallets.includes(wallet)||
     !Number.isInteger(after)||after<0||after>5||first?.status!=='LOCKED'||first.accepted!==after)return
  const target=(first.t0+4*after)*1000
  const delta=target-now()
  if(delta>950||delta< -1950)return
  // The worker arms all six sends together and checks each one after the
  // same delay. Aim the first read at the preceding send's observed phase
  // instead of spending several reads early and sleeping through the pair.
  // Ignore missing or late measurements (recovery or a retried send).
  const previous=room.verifiedAt-(target-4000)-pairReadDelay
  const firstRead=after&&previous>120&&previous<700?previous:120
  if(delta+firstRead>0)await sleep(delta+firstRead)
  // Strictly bounded, including for a stalled oracle. Time only schedules
  // a read. Both accounts must independently decode and match the packet.
  for(const wait of [0,75,95,120,165,240,350,460]){
    if(wait)await sleep(wait)
    if(now()>target+2050)return
    const pair=await read(room.slots,null,'finalized',650,quote===true)
    const {records}=pair
    const r=checkedPair(room,records)
    if(r.status==='VOID')return
    if(r.accepted<=after)continue
    check((r.status==='LOCKED'||r.status==='SCORED')&&r.accepted===after+1)
    for(const k of ['t0','lockedAt','lockSlot','lockPrice','lockPublish','lockPostedSlot'])
      check(r[k]===first[k],'Different paired lock')
    for(const k of ['actual','published','executed','slots','postedSlots'])
      check(r[k].slice(0,after).every((v,i)=>v===first[k][i]),'Different verified prefix')
    // Even the fifth observation is only a live price. The opponent's
    // line, account IDs and verdict must go through the full result path.
    const view=playerView({...room,records},wallet)
    if(quote===true&&pair.quote)view.quote=pair.quote
    return {view,verifiedAt:now()}
  }
}
