// Opt-in CAS regression. Only this test's random, short-lived path receives
// writes. No real ledger or player data is used.
import assert from 'node:assert/strict'
import {del,head} from '@vercel/blob'
import {blobStore,ledger} from '../duel/store.mjs'

assert(process.argv.includes('--preview-store'))
const path='qa/duel-cas-'+crypto.randomUUID()+'.json'
const db=await blobStore(path)
assert.equal((await db.read()).version,null)
const payload=JSON.stringify({name:'TRACE CAS test',data:'X'.repeat(16000),count:0})
assert(await db.save(null,payload))
try{
  const {version,data}=await db.read()
  assert.equal(data,payload)
  assert.equal(version,(await head(path)).etag)
  const update=ledger(db)
  await Promise.all([update(r=>r.count++),update(r=>r.count++)])
  assert.equal(await db.save(version,payload),false)
  const after=await db.read()
  assert.equal(JSON.parse(after.data).count,2)
  assert.equal(after.version,(await head(path)).etag)
  console.log('Private store passed: strong ETag at 16 KiB, concurrent writers, stale version rejected')
}finally{
  await del(path,{ifMatch:(await db.read()).version})
}
