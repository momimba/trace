import {waitUntil} from '@vercel/functions'
import {decodeSlot,FEED,fmt,point,rpc} from '../shared/protocol.mjs'
import {previewPairs,qaPairs,qaLedger,publicPairs,publicLedger} from '../duel/inventory.mjs'
import {blobStore,ledger} from '../duel/store.mjs'
import {RequestError,roomService} from '../duel/rooms.mjs'
import {relay} from '../duel/relay.mjs'
import {previewInvite} from '../duel/invite.mjs'
import {inspectPair} from '../duel/er.mjs'
import {followResult,observeNext} from '../duel/observe.mjs'

const reply=(status,data,verifiedAt)=>Response.json({...data,now:Date.now()},{status,headers:{
  ...(verifiedAt&&process.env.TRACE_DUEL_RELEASE==='isolated-check'?{'X-Trace-Verified-Ms':String(verifiedAt)}:{}),
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'
}})
export async function emptySlots(slots){
  if(slots.length<2)return []
  const {value}=await rpc('getMultipleAccounts',[slots.map(s=>s.address),{...fmt,commitment:'finalized'}],2800)
  return slots.filter((s,i)=>decodeSlot(value[i],s).status==='EMPTY')
}
// A browser may reach this origin while the direct ER connection stalls.
// Only service authenticated participants. Neither the account addresses
// nor the RPC method can be selected by the request.
export async function supplement(view,body){
  if(body.action!=='state')return
  if(body.witness===true&&view.phase==='result'){
    const {accounts}=await inspectPair(view.result.slots,null,'finalized',2200)
    view.witness=accounts
  }else if(body.quote===true&&['drawing','sealed','live'].includes(view.phase)){
    const {value}=await rpc('getAccountInfo',[FEED,fmt],650)
    point(value)
    view.quote={owner:value.owner,data:value.data}
  }
}
export function handler(store,pool,background=waitUntil){
  const update=ledger(store),request=roomService({update,pool,available:emptySlots,observe:observeNext})
  return {async fetch(req){
    if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply(405,{error:'method'})
    if(req.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'denied'})
    if(Number(req.headers.get('content-length'))>2400)return reply(413,{error:'size'})
    try{
      const data=await req.text()
      if(data.length>2400)return reply(413,{error:'size'})
      const body=JSON.parse(data)
      if(!body?.id)return reply(400,{error:'request'})
      const read=async()=>{
        const state=await request(body)
        if(state.run)background(relay(update,body.id).catch(()=>console.warn('Interrupted duel worker')))
        return state
      }
      const initial=await read()
      const {view,watch,verifiedAt}=initial.watch&&body.after===6?await followResult(initial,read):initial
      if(watch){
        if(view.actual.length>body.after)return reply(200,view,verifiedAt)
        const fresh=await watch().catch(()=>undefined)
        if(fresh)return reply(200,fresh.view,fresh.verifiedAt)
      }
      // Optional display data must never hold back the authoritative
      // room state on failure. A missing witness still fails closed.
      await supplement(view,body).catch(()=>{})
      if(view.phase==='waiting'&&view.seat===0&&body.invite===true){
        view.guest=await previewInvite(body.id,new URL(req.url).hostname).catch(()=>undefined)
      }
      return reply(200,view,verifiedAt)
    }catch(error){
      if(error instanceof RequestError)return reply(error.status,{error:error.message})
      if(error instanceof SyntaxError)return reply(400,{error:'request'})
      const hint=['Missing strong store version','Concurrent room update'].includes(error?.message)?error.message:error?.name
      console.warn('Room store unavailable',hint)
      return reply(503,{error:'offline'})
    }
  }}
}

// Ordinary solo releases omit this function. Outside Preview an explicitly
// approved package must opt in and supply its own isolated duel store.
export default {
  async fetch(req){
    if(process.env.VERCEL_ENV==='production'&&process.env.TRACE_DUEL_RELEASE==='approved-v11'){
      return handler(await blobStore(publicLedger),publicPairs).fetch(req)
    }
    if(process.env.VERCEL_ENV!=='preview')return reply(404,{error:'unavailable'})
    if(process.env.TRACE_DUEL_RELEASE==='isolated-check'){
      return handler(await blobStore(qaLedger),qaPairs).fetch(req)
    }
    return handler(await blobStore(),previewPairs).fetch(req)
  }
}
