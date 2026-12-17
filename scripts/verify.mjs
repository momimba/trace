// Verify the signed wires and archived results without any access to a wallet.
// --live repeats the read-only devnet queries while the ER retains its history.
import { strict as assert } from 'node:assert'
import { readFileSync,writeFileSync } from 'node:fs'
import { Message,PublicKey,Transaction } from '@solana/web3.js'
import { L1, DLP, devnetOnly, erUrl, rawData, rpc, delay } from './rpc.mjs'
import { account, programHash, receipt, sha256 } from './tx.mjs'
import { addresses, decode, delegateIx, gameIx, lockData, sampleData } from './series.mjs'

const read=name=>JSON.parse(readFileSync('evidence/'+name+'.json'))
const d=read('delegation'), deploy=read('deployment'), run=read('run')
const payer=new PublicKey(d.payer), program=new PublicKey(d.program), state=new PublicKey(d.state)
const nonce=Buffer.from(d.nonce,'hex'), er=erUrl(d.region)
assert.equal(run.er,er)
assert.equal(run.identity,d.identity)
assert.equal(run.state,d.state)
assert.equal(run.program,d.program)
assert.equal(deploy.sha256,run.before.hash)
assert.equal(deploy.sha256,run.after.hash)
assert.equal(deploy.onchain.deployedSlot,run.after.deployedSlot)
assert.equal(deploy.deploy.receipt.slot,deploy.onchain.deployedSlot)
const derived=addresses(program,payer,nonce)
for(const name of Object.keys(derived)) assert.equal(String(derived[name]),d[name])
assert(d.base.value.every(v=>v.owner===String(DLP)))
const record=rawData(d.base.value[1])
assert(record.subarray(8,40).equals(new PublicKey(d.identity).toBuffer()))
assert(record.subarray(40,72).equals(program.toBuffer()))
assert(rawData(d.base.value[0]).equals(rawData(d.initialER.value)))
assert(rawData(d.initialER.value).equals(rawData(run.initial.value)))
const final=decode(run.final.value,program,payer,nonce)
const signatures=new Set()
function verify(tx,expected) {
  const {meta,transaction}=tx.receipt
  assert.equal(meta.err,null)
  assert.equal(transaction.signatures[0],tx.signature)
  assert(!signatures.has(tx.signature))
  signatures.add(tx.signature)
  const signed=Transaction.populate(new Message(transaction.message),transaction.signatures)
  assert(signed.verifySignatures())
  if (tx.wire)assert.equal(signed.serialize().toString('base64'),tx.wire)
  if(expected){
    assert.equal(signed.instructions.length,1)
    const ix=signed.instructions[0]
    assert(ix.programId.equals(expected.programId))
    assert(ix.data.equals(expected.data))
    assert.deepEqual(ix.keys.map(k=>String(k.pubkey)),expected.keys.map(k=>String(k.pubkey)))
    assert.equal(signed.signatures.length,1)
    assert(signed.signatures[0].publicKey.equals(payer))
  }
}
verify(deploy.deploy)
verify(d.transaction,delegateIx(program,payer,nonce,d.region))
assert(d.transaction.receipt.meta.logMessages.includes('Program '+DLP+' success'))
const init=read('er-initialization')
const initSignature=init.transaction.signatures[0]
assert.equal(init.meta.err,null)
assert.deepEqual(init.transaction.message.accountKeys,
  [d.identity,d.state,'MagicRootDRJ5atQjSJUxFjXzjeZXMADHUDznbk22gy'])
assert(init.meta.logMessages.includes('MagicRoot: patch lifecycle=Delegated@'+d.transaction.receipt.slot))
assert(init.meta.logMessages.includes('MagicRoot: patch owner='+d.program))
assert(init.slot <= d.initialER.context.slot && init.slot < run.transactions[0].receipt.slot)
for(const tx of run.transactions) {
  const r=final[tx.round], i=tx.checkpoint
  const payload=i===null?lockData(tx.round,r.predicted):sampleData(tx.round,i)
  verify(tx,gameIx(program,payer,state,payload))
  const event=run.events.find(e=>e.rpc.value.signature===tx.signature)
  assert.deepEqual(event.rpc.value.logs,tx.receipt.meta.logMessages)
  assert.equal(event.rpc.value.err,null)
  const at=decode(tx.account.value,program,payer,nonce)
  assert.deepEqual(at.slice(0,tx.round),final.slice(0,tx.round))
  assert(at.slice(tx.round+1).every(a=>a.status==='EMPTY'))
  assert.deepEqual(at[tx.round].predicted,r.predicted)
  assert.equal(at[tx.round].t0,r.t0)
  assert.equal(at[tx.round].formula,1)
  if(at[tx.round].status!=='VOID') {
    const n=i===null?0:i+1
    assert.equal(at[tx.round].accepted,n)
    for(const k of ['actual','published','executed','slots','postedSlots']){
      assert.deepEqual(at[tx.round][k].slice(0,n),r[k].slice(0,n))
      assert(at[tx.round][k].slice(n).every(x=>x===0))
    }
    assert.equal(at[tx.round].score,n===6?r.score:65535)
  }
}
const stateHash=sha256(rawData(run.final.value))
console.log('Verified deployment, delegation and',run.transactions.length,'unique signed ER transactions with matching logs and state transitions.')
console.log('Final state SHA-256',stateHash)
if (process.argv.includes('--live')) {
  const cluster=await devnetOnly(d.region)
  const live=await account(er,state)
  assert.equal(live.value.owner,d.program)
  assert.equal(sha256(rawData(live.value)),stateHash)
  const code=await programHash(program,'finalized')
  assert.equal(code.hash,deploy.sha256)
  assert.equal(code.deployedSlot,deploy.onchain.deployedSlot)
  const base=await account(L1,state,'finalized')
  assert.equal(base.value.owner,String(DLP))
  const archive={checked:new Date().toISOString(),cluster,live,stateHash,code,baseOwner:base.value.owner,transactions:[]}
  for (const tx of [deploy.deploy,d.transaction,...run.transactions]){
    const url=tx.wire?er:L1
    const result=await receipt(url,tx.signature,6000)
    assert.equal(result.slot,tx.receipt.slot)
    assert.deepEqual(result.meta.logMessages,tx.receipt.meta.logMessages)
    assert.deepEqual(result.transaction.signatures,tx.receipt.transaction.signatures)
    assert(new Message(result.transaction.message).serialize().equals(new Message(tx.receipt.transaction.message).serialize()))
    archive.transactions.push({signature:tx.signature,slot:result.slot,err:result.meta.err})
    await delay(120)
  }
  const history=await rpc(er,'getSignaturesForAddress',[state,{limit:50,commitment:'confirmed'}])
  archive.history=history
  assert.deepEqual(history.map(h=>h.signature).reverse(),[initSignature,...run.transactions.map(t=>t.signature)])
  assert(history.every(h=>h.err===null))
  console.log('ER account history contains the validator delegation entry followed by all 21 round transactions in order.')
  writeFileSync('evidence/reread.json',JSON.stringify(archive,null,2)+'\n')
  console.log('Re-read',archive.transactions.length,'receipts, final program bytes and ER state directly from devnet.')
}
