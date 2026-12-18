// Reconstruct every instruction from the captured receipts. This command
// uses no network, wallet, coordinator or screenshots.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {Ed25519Program,Message,PublicKey,Transaction} from '@solana/web3.js'
import bs58 from 'bs58'
import {DLP,DEVNET_GENESIS,REGIONS,rawData} from '../scripts/rpc.mjs'
import {CLOCK,FEED,GRADES,PROGRAM,decodeSlot,lockData,pubkey,sampleData,u64} from '../shared/protocol.mjs'
import {trajectory} from '../shared/scoring.mjs'
import {bindingFor,matchPair,rankPair,validateLock} from '../duel/contract.mjs'
import {checkSlots} from '../duel/er.mjs'
import deployment from '../phase1/evidence/multi-deployment.json' with {type:'json'}

function signed(row,n){
  assert.equal(row.meta.err,null)
  assert.equal(row.version,'legacy')
  const tx=Transaction.populate(new Message(row.transaction.message),row.transaction.signatures)
  assert.equal(tx.signatures.length,n)
  assert(tx.verifySignatures())
  return tx
}
// web3.js 1.x only handles legacy and v0. Reconstruct the single-signer
// validator snapshot message following Solana SIMD-0385. No RPC needed.
async function signedSnapshot(row){
  assert.equal(row.version,1)
  const {message:m,signatures}=row.transaction
  const {header:h,accountKeys:keys,instructions,transactionConfig:c}=m
  assert.equal(h.numRequiredSignatures,1)
  assert.equal(signatures.length,1)
  assert.equal(keys[0],REGIONS.eu)
  const uint32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
  const config=[],headers=[],payloads=[]
  let mask=0
  for(const [field,bits] of [['priorityFee',3],['computeUnitLimit',4],['loadedAccountsDataSizeLimit',8],['heapSize',16]]){
    if(c[field]==null)continue
    mask|=bits
    config.push(bits===3?u64(c[field]):uint32(c[field]))
  }
  for(const ix of instructions){
    const data=bs58.decode(ix.data)
    const header=Buffer.of(ix.programIdIndex,ix.accounts.length,0,0)
    header.writeUInt16LE(data.length,2)
    headers.push(header)
    payloads.push(Buffer.from(ix.accounts),data)
  }
  const bytes=Buffer.concat([
    Buffer.of(0x81,1,h.numReadonlySignedAccounts,h.numReadonlyUnsignedAccounts),
    uint32(mask),pubkey(m.recentBlockhash),Buffer.of(instructions.length,keys.length),
    ...keys.map(pubkey),...config,...headers,...payloads
  ])
  const key=await crypto.subtle.importKey('raw',pubkey(REGIONS.eu),'Ed25519',false,['verify'])
  assert(await crypto.subtle.verify('Ed25519',key,bs58.decode(signatures[0]),bytes),'Invalid snapshot signature')
}
function logs(row,label){
  const lines=row.meta.logMessages
  return lines.flatMap((line,i)=>line.startsWith('Program log: '+label+' |')?
    [lines[i+1].slice('Program log: '.length).split(', ').map(Number)]:[])
}
export async function audit(c){
  assert.deepEqual(c.cluster,{genesis:DEVNET_GENESIS,identity:REGIONS.eu})
  assert.equal(c.program,PROGRAM)
  const release=deployment.upgrades.at(-1)
  assert.equal(c.code.hash,release.sha256)
  assert.equal(c.code.deployedSlot,release.onchain.deployedSlot)
  const {slots,scope,locks,txs,accounts,base,receipts}=c
  checkSlots(slots)
  assert.equal(locks.length,2)
  assert.equal(scope.binding,await bindingFor(slots,c.salt))
  const records=slots.map((slot,i)=>decodeSlot(accounts[i],slot))
  assert.deepEqual(records,c.records)
  const a=matchPair(records,locks)
  const missing=a.status==='VOID'
  assert.equal(txs.length,missing?5:7)
  if(missing){
    assert.equal(a.accepted,3)
    assert.equal(a.reason,'Missed ±1s window')
    assert(a.published[3]>a.t0+12+1)
    assert(a.executed[3]>a.t0+12+2)
    assert(records.every(r=>r.score===65535&&!r.committed&&!r.grade&&!r.transfers))
    assert.equal(c.ranking,null)
    assert.throws(()=>rankPair(records,locks),/Missing verified checkpoint/)
  }else assert.deepEqual(rankPair(records,locks),c.ranking)
  assert.equal(a.t0,a.lockedAt+2)
  assert(a.lockedAt<a.t0&&a.lockPublish>0&&a.lockSlot<a.slots[0])
  for(const [index,row] of txs.entries()){
    const k=index-1,lock=index===0
    const t=signed(row,lock?2:1)
    assert.equal(t.instructions.length,lock?4:2)
    assert.equal(row.slot,lock?a.lockSlot:a.slots[k])
    const oracle=lock?[a.lockedAt,a.lockSlot,a.lockPostedSlot,a.lockPublish,a.lockPrice]:
      [a.executed[k],a.slots[k],a.postedSlots[k],a.published[k],a.actual[k]]
    assert.deepEqual(logs(row,'ORACLE'),[oracle,oracle])
    assert.equal(row.meta.logMessages.filter(s=>s==='Program '+PROGRAM+' success').length,2)
    for(const [i,r] of records.entries()){
      const ix=t.instructions[(lock?2:0)+i]
      assert.equal(String(ix.programId),PROGRAM)
      const overdue=missing&&k===a.accepted
      const signer=lock?r.creator:overdue?String(t.feePayer):r.session
      if(overdue)assert.notEqual(signer,r.session)
      assert.deepEqual(ix.keys.map(x=>String(x.pubkey)),[signer,slots[i].address,FEED,CLOCK])
      assert(ix.keys[0].isSigner&&ix.keys[1].isWritable&&!ix.keys[2].isWritable&&!ix.keys[3].isWritable)
      if(lock){
        const msg=await validateLock(scope,i,locks[i])
        const proof=Ed25519Program.createInstructionWithPublicKey({
          publicKey:pubkey(scope.wallets[i]),signature:bs58.decode(locks[i].signature),message:msg})
        assert.deepEqual(t.instructions[i],proof)
        assert.deepEqual(ix.data,Buffer.from(lockData(r.session,r.center,r.stroke)))
        assert.deepEqual(logs(row,'LOCK')[i],[r.id,r.lockedAt,r.t0,r.lockPrice,r.threshold])
        assert.deepEqual(logs(row,'PREDICTION')[i],r.stroke.filter((_,k)=>k%4===3))
      }else{
        assert.deepEqual(ix.data,Buffer.from(sampleData(k)))
        assert.deepEqual(logs(row,'SAMPLE')[i],[r.id,k,r.t0+4*k,r.published[k],r.actual[k]])
        if(overdue){
          assert.deepEqual(logs(row,'SCORE'),[])
          assert.deepEqual(logs(row,'VOID')[i],[r.id,4,r.accepted,r.executed[k],r.published[k]])
        }else if(k===5)assert.deepEqual(logs(row,'SCORE')[i],[r.id,GRADES.indexOf(r.grade),5,r.score,r.t0])
        else if(k)assert.deepEqual(logs(row,'PROGRESS')[i],[r.id,3,k,trajectory({...r,accepted:k+1}).score,r.t0])
      }
    }
  }
  if(missing){
    assert.deepEqual(receipts,[])
    assert.equal(base,null)
    return null
  }
  for(const [i,slot] of slots.entries()){
    const {snapshot,commit,delegation}=receipts[i]
    const r=records[i]
    assert.equal(r.transfers,0)
    assert.equal(r.committed,1)
    assert.equal(r.creator,r.owner)
    const init=signed(delegation,1)
    assert.equal(delegation.transaction.signatures[0],slot.delegation)
    assert.equal(String(init.feePayer),deployment.payer)
    assert.equal(String(init.instructions[0].programId),PROGRAM)
    assert.equal(String(init.instructions[0].keys[1].pubkey),slot.address)
    assert.equal(String(init.instructions[0].keys.at(-1).pubkey),REGIONS.eu)
    assert.deepEqual(init.instructions[0].data,Buffer.concat([Buffer.of(0),u64(r.id)]))
    const tx=signed(commit,1)
    assert.equal(tx.instructions.length,1)
    assert.equal(String(tx.instructions[0].programId),PROGRAM)
    assert.equal(String(tx.instructions[0].keys[1].pubkey),slot.address)
    assert.deepEqual(tx.instructions[0].data,Buffer.of(4))
    assert.deepEqual(logs(commit,'COMMIT'),[[slot.id,1,GRADES.indexOf(r.grade),r.score,r.t0]])
    assert.equal(snapshot.meta.err,null)
    const saved=snapshot.transaction.message
    await signedSnapshot(snapshot)
    assert(saved.instructions.some(ix=>saved.accountKeys[ix.programIdIndex]===String(DLP)&&
      ix.accounts.some(index=>saved.accountKeys[index]===slot.address)))
    assert(snapshot.meta.logMessages.includes('Program '+DLP+' success'))
    assert.equal(base.value[2*i].owner,String(DLP))
    assert.equal(base.value[2*i+1].owner,String(DLP))
    assert.equal(String(new PublicKey(rawData(base.value[2*i+1]).subarray(8,40))),REGIONS.eu)
    assert.deepEqual(accounts[i].data,base.value[2*i].data)
  }
  return c.ranking
}
if(import.meta.main){
  const all=readdirSync('qa/duel-evidence').filter(f=>/^[a-z0-9-]+-receipt\.json$/.test(f))
  for(const name of process.argv.length>2?process.argv.slice(2):all.map(f=>f.replace('-receipt.json',''))){
    assert(/^[a-z0-9-]+$/.test(name))
    const c=JSON.parse(readFileSync('qa/duel-evidence/'+name+'-receipt.json'))
    const r=await audit(c)
    if(!r)console.log(name,c.scope.id,'OK: +12s missed, paired VOID, no scores or commits')
    else console.log(name,c.scope.id,'OK: 2 wallet proofs, 2 TRACE locks, 6 paired samples, 2 scores, 2 commits and byte-identical L1 snapshots. Winner',r.winner,'margin',r.margin)
  }
}
