import {waitUntil} from '@vercel/functions'
import {decodeSlot,fmt,rpc} from '../shared/protocol.mjs'
import {previewPairs} from '../duel/inventory.mjs'
import {blobStore,ledger} from '../duel/store.mjs'
import {RequestError,roomService} from '../duel/rooms.mjs'
import {relay} from '../duel/relay.mjs'
import {previewInvite} from '../duel/invite.mjs'

const reply=(status,data)=>Response.json({...data,now:Date.now()},{status,headers:{
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'
}})
export async function emptySlots(slots){
  if(slots.length<2)return []
  const {value}=await rpc('getMultipleAccounts',[slots.map(s=>s.address),{...fmt,commitment:'finalized'}],2800)
  return slots.filter((s,i)=>decodeSlot(value[i],s).status==='EMPTY')
}
export function handler(store,pool,background=waitUntil){
  const update=ledger(store),request=roomService({update,pool,available:emptySlots})
  return {async fetch(req){
    if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply(405,{error:'method'})
    if(req.headers.get('sec-fetch-site')==='cross-site')return reply(403,{error:'denied'})
    if(Number(req.headers.get('content-length'))>2400)return reply(413,{error:'size'})
    try{
      const data=await req.text()
      if(data.length>2400)return reply(413,{error:'size'})
      const body=JSON.parse(data)
      if(!body?.id)return reply(400,{error:'request'})
      const {view,run}=await request(body)
      if(run)background(relay(update,body.id).catch(()=>console.warn('Interrupted duel worker')))
      if(view.phase==='waiting'&&view.seat===0&&body.invite===true){
        view.guest=await previewInvite(body.id,new URL(req.url).hostname).catch(()=>undefined)
      }
      return reply(200,view)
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
    const approved=process.env.VERCEL_ENV==='production'&&process.env.TRACE_DUEL_RELEASE==='approved-v11'
    if(process.env.VERCEL_ENV!=='preview'&&!approved)return reply(404,{error:'unavailable'})
    return handler(await blobStore(),previewPairs).fetch(req)
  }
}
