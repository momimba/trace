// Read-only proof export. No wallet access, signed wires or browser state.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {PublicKey} from '@solana/web3.js'
import {programHash} from '../scripts/tx.mjs'
import {devnetOnly,DLP,L1,rpc,delay} from '../scripts/rpc.mjs'
import {PROGRAM,ER,explorer} from '../shared/protocol.mjs'
import {inspectPair} from '../duel/er.mjs'
import {matchPair,rankPair} from '../duel/contract.mjs'
import {audit} from './duel-verify.mjs'

const label=process.argv[2]||'gate'
assert(/^[a-z0-9-]+$/.test(label))
const missing=label==='missing'
async function localVoid(){
  const {sqliteStore}=await import('../duel/store.mjs')
  const {id}=JSON.parse(readFileSync('build/qa-missing/void.json'))
  const store=await sqliteStore('build/duels.sqlite')
  const room=JSON.parse(store.read().data)[id]
  store.close()
  assert.equal(room.phase,'void')
  assert.equal(room.why,'checkpoint')
  return room
}
const input=missing?await localVoid():JSON.parse(readFileSync('build/duel-'+label+'.json'))
const {scope,locks,salt,slots}=input
const retry=async cb=>{
  for(let n=0;;n++){
    try{return await cb()}catch(err){
      if(n===6)throw err
      await delay(Math.min(6000,700*2**n))
    }
  }
}
const query=(url,method,params)=>retry(()=>rpc(url,method,params))
const fetchTx=(url,sig)=>retry(async()=>{
  const t=await rpc(url,'getTransaction',[sig,{encoding:'json',maxSupportedTransactionVersion:url===ER?0:1,commitment:'finalized'}])
  assert.equal(t?.meta?.err,null)
  assert.equal(t.transaction.signatures[0],sig)
  return t
})
const cluster=await retry(()=>devnetOnly('eu'))
const code=await retry(()=>programHash(new PublicKey(PROGRAM),'finalized'))
const {accounts,records}=await retry(()=>inspectPair(slots,null,'finalized',6500))
const first=matchPair(records,locks)
const ranking=missing?null:rankPair(records,locks)
assert(records.every(r=>r.committed===(missing?0:1)&&r.transfers===0))
const histories=await Promise.all(slots.map(s=>query(ER,'getSignaturesForAddress',[s.address,{limit:30,commitment:'finalized'}])))
const bySlot=(i,n)=>{
  const items=histories[i].filter(h=>h.slot===n&&!h.err)
  assert.equal(items.length,1)
  return items[0].signature
}
const ids=[first.lockSlot,...first.slots.filter(Boolean)].map(n=>{
  const id=bySlot(0,n)
  assert.equal(bySlot(1,n),id)
  return id
})
if(input.packet)assert.deepEqual(ids,[input.packet.lock,...input.packet.samples].map(t=>t.signature))
if(input.receipts)assert.deepEqual(ids,[input.receipts.lock,...input.receipts.samples])
const txs=[]
for(const signature of ids)txs.push(await fetchTx(ER,signature))
const base=missing?null:await retry(async()=>{
  const row=await rpc(L1,'getMultipleAccounts',[slots.flatMap(s=>[
    s.address,PublicKey.findProgramAddressSync([Buffer.from('delegation'),new PublicKey(s.address).toBuffer()],DLP)[0]
  ]),{encoding:'base64',commitment:'finalized'}])
  for(const [i,account] of accounts.entries())assert.deepEqual(row.value[i*2].data,account.data)
  return row
})
const receipts=[]
for(const [i,slot] of (missing?[]:slots).entries()){
  const commits=histories[i].filter(h=>!h.err&&h.slot>records[i].slots[5])
  assert.equal(commits.length,1)
  const commit=await fetchTx(ER,commits[0].signature)
  const history=await query(L1,'getSignaturesForAddress',[slot.address,{limit:15,commitment:'finalized'}])
  const latest=history.find(h=>!h.err&&h.signature!==slot.delegation)
  assert(latest,'No finalized devnet snapshot')
  const snapshot=await fetchTx(L1,latest.signature)
  const delegation=await fetchTx(L1,slot.delegation)
  receipts.push({commit,snapshot,delegation})
  console.log('Relic',slot.id,explorer(latest.signature,'tx',true))
  await delay(500)
}
const result={captured:new Date().toISOString(),cluster,code,program:PROGRAM,scope,locks,salt,slots,
  accounts,base,records,ranking,txs,receipts}
await audit(result)
if(missing)console.log('Paired program VOID',explorer(ids.at(-1)))
writeFileSync('qa/duel-evidence/'+label+'-receipt.json',JSON.stringify(result,null,2)+'\n')
console.table(txs.map((tx,i)=>({point:i===0?'lock':'+ '+4*(i-1),slot:tx.slot,
  raw:i===0?records[0].lockPrice:records[0].actual[i-1],
  published:i===0?records[0].lockPublish:records[0].published[i-1]})))
