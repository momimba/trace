// Reconstruct every instruction from the captured receipts. This command
// uses no network, wallet, coordinator or screenshots.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Ed25519Program,Message,PublicKey,Transaction} from '@solana/web3.js'
import bs58 from 'bs58'
import {DLP,DEVNET_GENESIS,REGIONS,rawData} from '../scripts/rpc.mjs'
import {CLOCK,FEED,GRADES,PROGRAM,decodeSlot,lockData,pubkey,sampleData,u64} from '../shared/protocol.mjs'
import {trajectory} from '../shared/scoring.mjs'
import {bindingFor,rankPair,validateLock} from '../duel/contract.mjs'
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
  assert.equal(txs.length,7)
  const records=slots.map((slot,i)=>decodeSlot(accounts[i],slot))
  assert.deepEqual(records,c.records)
  assert.deepEqual(rankPair(records,locks),c.ranking)
  const a=records[0]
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
      assert.deepEqual(ix.keys.map(x=>String(x.pubkey)),[lock?r.creator:r.session,slots[i].address,FEED,CLOCK])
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
        if(k===5)assert.deepEqual(logs(row,'SCORE')[i],[r.id,GRADES.indexOf(r.grade),5,r.score,r.t0])
        else if(k)assert.deepEqual(logs(row,'PROGRESS')[i],[r.id,3,k,trajectory({...r,accepted:k+1}).score,r.t0])
      }
    }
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
    assert(snapshot.transaction.message.accountKeys.includes(slot.address))
    assert(snapshot.meta.logMessages.includes('Program '+DLP+' success'))
    assert.equal(base.value[2*i].owner,String(DLP))
    assert.equal(base.value[2*i+1].owner,String(DLP))
    assert.equal(String(new PublicKey(rawData(base.value[2*i+1]).subarray(8,40))),REGIONS.eu)
    assert.deepEqual(accounts[i].data,base.value[2*i].data)
  }
  return c.ranking
}
if(import.meta.main){
  for(const name of process.argv.length>2?process.argv.slice(2):['gate']){
    const c=JSON.parse(readFileSync('qa/duel-evidence/'+name+'-receipt.json'))
    const r=await audit(c)
    console.log(name,c.scope.id,'OK: 2 wallet proofs, 2 TRACE locks, 6 paired samples, 2 scores, 2 commits and byte-identical L1 snapshots. Winner',r.winner,'margin',r.margin)
  }
}
