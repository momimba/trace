// Read-only check against the same finalized ER accounts and the same
// reservation ledger as the lobby. Expiration here only affects this copy.
import assert from 'node:assert/strict'
import {devnetOnly} from '../scripts/rpc.mjs'
import {decodeSlot,fmt,rpc,POOL} from '../shared/protocol.mjs'
import {previewPairs} from '../duel/inventory.mjs'
import inventory from '../duel/slots.json' with {type:'json'}
import {expire,freeSlots} from '../duel/rooms.mjs'
import {blobStore} from '../duel/store.mjs'

assert(process.env.BLOB_READ_WRITE_TOKEN,'Use the isolated duel store in the preview environment')
await devnetOnly('eu')
const solo=inventory.solo.slice(1)
const all=[...previewPairs,...solo]
assert.equal(new Set(all.map(s=>s.id)).size,all.length)
assert.equal(new Set(all.map(s=>s.address)).size,all.length)
assert(!all.some(slot=>POOL.some(s=>s.address===slot.address||s.id===slot.id)))
const store=await blobStore()
const [{data,version},{value}]=await Promise.all([
  store.read(),rpc('getMultipleAccounts',[all.map(s=>s.address),{...fmt,commitment:'finalized'}],6000)
])
assert(version,'No existing duel ledger. Check the selected store.')
const rooms=JSON.parse(data)
expire(rooms,Date.now())
const empty=new Set(all.filter((s,i)=>decodeSlot(value[i],s).status==='EMPTY'))
const available=freeSlots(rooms,previewPairs.filter(s=>empty.has(s)))
const ids=list=>list.map(s=>s.id)
const pairs=Math.floor(available.length/2)
console.log(JSON.stringify({checked:new Date().toISOString(),pairs,duel:ids(available),
  previewSolo:ids(solo.filter(s=>empty.has(s)))},null,2))
if(!pairs)process.exitCode=2
