// Accept six already-signed, round-specific sample messages. Rebuild and
// compare every byte. No wallet access, fee funding, price or score inputs.
import {waitUntil} from '@vercel/functions'
import {verify,createPublicKey} from 'node:crypto'
import bs58 from 'bs58'
import {POOL,CLOCK,fmt,rpc,numberAt,decode,commitRelic,check,pubkey,from64,read,message,sampleData,sendWire,pause,equal} from '../shared/protocol.mjs'
import {ERClock} from '../shared/er-clock.mjs'
export function validate(state,slot,hash,wires){
  check(state.status==='LOCKED'&&state.id===slot.id&&Array.isArray(wires)&&wires.length===6)
  const key=createPublicKey({format:'der',type:'spki',key:Buffer.concat([
    Buffer.from('302a300506032b6570032100','hex'),pubkey(state.session)])})
  return wires.map((wire,i)=>{
    check(typeof wire==='string'&&wire.length<480)
    const b=from64(wire)
    const m=message(state.session,slot.address,hash,sampleData(i),undefined,state.assetId)
    check(b[0]===1&&equal(b.subarray(65),m)&&verify(null,m,key,b.subarray(1,65)))
    return {wire,signature:bs58.encode(b.subarray(1,65))}
  })
}
async function snapshot(slot,clock){
  const sent=Date.now()
  const {value}=await rpc('getMultipleAccounts',[[slot.address,CLOCK],fmt],1600)
  clock.observe(numberAt(from64(value[1].data[0]),32),sent)
  return decode(value[0],slot.id)
}
const backupOffsets=[760,1080,1360]
export async function schedule(slot,initial,txs,clock){
  let current=initial
  const refresh=async()=>{
    const r=await snapshot(slot,clock).catch(()=>null)
    if(r&&current.status==='LOCKED'&&r.accepted>=current.accepted)current=r
  }
  // Arm all deadlines up front. An RPC response for one tick must not
  // delay dispatch of the next. ER rejects skips and reorders atomically.
  await Promise.all(txs.map(async (tx,i)=>{
    if(i<initial.accepted)return
    const target=1000*(initial.t0+4*i)
    // Let the foreground browser measure its own submission first. Keep
    // the same signed fallback armed for a suspended or closed mobile tab.
    await pause(clock.until(target+340))
    await Promise.race([refresh(),pause(175)])
    for(const offset of backupOffsets){
      await pause(clock.until(target+offset))
      if(current.status!=='LOCKED'||current.accepted>i)return
      try{await sendWire(tx,650)}
      catch(e){if(offset===backupOffsets.at(-1))console.warn('Crank broadcast timeout',slot.id,i,String(e))}
      await pause(120)
      await Promise.race([refresh(),pause(330)])
    }
  }))
  // Give the session key time to attach measured latencies to its snapshot.
  // A background-only round can still commit with no timing annotations.
  await pause(2300)
  const final=await read(slot)
  if(final.status==='SCORED'&&final.committed===0&&final.transfers===0)await commitRelic(slot)
}
const running=new Set()
export default {
  async fetch(req){
    if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))
      return new Response(null,{status:405})
    if(Number(req.headers.get('content-length'))>4100)return new Response(null,{status:413})
    let stage='request'
    try{
      const body=await req.text()
      check(body.length<4100)
      const {id,hash,wires}=JSON.parse(body)
      const slot=POOL.find(s=>s.id===id)
      check(slot&&typeof hash==='string'&&Array.isArray(wires)&&wires.length===6)
      stage='read'
      const clock=new ERClock()
      const state=await snapshot(slot,clock)
      stage='validation'
      const txs=validate(state,slot,hash,wires)
      stage='deadline'
      check(clock.last&&state.t0*1000-clock.now()<6500 && clock.now()<(state.t0+24)*1000)
      if(!running.has(id)){
        running.add(id)
        waitUntil(schedule(slot,state,txs,clock)
          .catch(e=>console.warn('Crank interrupted',id,String(e))).finally(()=>running.delete(id)))
      }
      return Response.json({ok:true,id},{headers:{'Cache-Control':'no-store'}})
    } catch {
      return Response.json({ok:false,stage},{headers:{'Cache-Control':'no-store'}})
    }
  }
}
