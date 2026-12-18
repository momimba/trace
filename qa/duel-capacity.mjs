// Read-only check against the same finalized ER accounts and the same
// reservation ledger as the lobby. Expiration here only affects this copy.
import assert from 'node:assert/strict'
import {devnetOnly} from '../scripts/rpc.mjs'
import {decodeSlot,fmt,rpc,POOL,pause} from '../shared/protocol.mjs'
import {previewPairs,publicPairs,qaPairs,publicLedger,qaLedger} from '../duel/inventory.mjs'
import inventory from '../duel/slots.json' with {type:'json'}
import {expire,freeSlots} from '../duel/rooms.mjs'
import {blobStore} from '../duel/store.mjs'

assert(process.env.BLOB_READ_WRITE_TOKEN,'The isolated duel store is required')
async function retry(query){
  for(let n=0;;n++){
    try{return await query()}catch(e){
      if(n===2)throw e
      await pause(1200*(n+1))
    }
  }
}
await retry(()=>devnetOnly('eu'))
const mode=process.argv[2]??'--preview'
assert(['--preview','--qa','--public'].includes(mode))
const production=mode==='--public',qa=mode==='--qa'
const pool=production?publicPairs:qa?qaPairs:previewPairs
const solo=production?[]:qa?inventory.solo.slice(0,1):inventory.solo.slice(1)
if(production||qa)assert.equal(pool.length,production?12:2)
const all=[...pool,...solo]
assert.equal(new Set(all.map(s=>s.id)).size,all.length)
assert.equal(new Set(all.map(s=>s.address)).size,all.length)
assert(!all.some(slot=>POOL.some(s=>s.address===slot.address||s.id===slot.id)))
const store=await blobStore(production?publicLedger:qa?qaLedger:undefined)
const [{data,version},{value}]=await Promise.all([
  retry(()=>store.read()),retry(()=>rpc('getMultipleAccounts',[all.map(s=>s.address),{...fmt,commitment:'finalized'}],6000))
])
if(!process.argv.includes('--initial'))assert(version,'No existing duel ledger. Check the selected store.')
const rooms=JSON.parse(data)
expire(rooms,Date.now())
for(const room of Object.values(rooms))for(const slot of room.slots??[])
  assert(pool.some(s=>s.id===slot.id&&s.address===slot.address),'Wrong partition')
const empty=new Set(all.filter((s,i)=>decodeSlot(value[i],s).status==='EMPTY'))
const available=freeSlots(rooms,pool.filter(s=>empty.has(s)))
const ids=list=>list.map(s=>s.id)
const pairs=Math.floor(available.length/2)
console.log(JSON.stringify({checked:new Date().toISOString(),mode,pairs,duel:ids(available),
  testSolo:ids(solo.filter(s=>empty.has(s))),existingLedger:!!version}))
if(!pairs)process.exitCode=2
