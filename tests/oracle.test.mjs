import test from 'node:test'
import assert from 'node:assert/strict'
import {Message,Transaction,SYSVAR_RENT_PUBKEY} from '@solana/web3.js'
import {CLOCK,ER,ORACLE,PROGRAM,point} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'
import {extract} from '../api/history.mjs'
import capture from './eu-v3.json' with {type:'json'}
import deployment from '../phase1/evidence/multi-deployment.json' with {type:'json'}

test('signed upgrade keeps the original program, ProgramData and authority',()=>{
  assert.equal(PROGRAM,deployment.program)
  let prior=deployment
  for(const release of deployment.upgrades){
    const {transaction,meta,slot}=release.receipt
    const tx=Transaction.populate(new Message(transaction.message),transaction.signatures)
    assert(tx.verifySignatures())
    assert.equal(transaction.signatures[0],release.signature)
    assert.equal(meta.err,null)
    assert.equal(release.previous,prior.sha256)
    assert.equal(release.onchain.hash,release.sha256)
    assert.equal(release.onchain.deployedSlot,slot)
    assert(slot>prior.onchain.deployedSlot)
    assert.equal(release.onchain.authority,deployment.payer)
    assert.equal(tx.instructions.length,1)
    const [ix]=tx.instructions
    assert.equal(ix.programId.toBase58(),'BPFLoaderUpgradeab1e11111111111111111111111')
    assert.deepEqual([...ix.data],[3,0,0,0])
    assert.deepEqual(ix.keys.map(k=>k.pubkey.toBase58()),[
      deployment.programData,PROGRAM,release.buffer,deployment.payer,
      SYSVAR_RENT_PUBKEY.toBase58(),CLOCK,deployment.payer])
    prior=release
  }
})

// Unmodified getMultipleAccounts data and two signed UpdatePythFeeds transactions.
const info=raw=>({owner:capture.owner,data:[raw,'base64']})
test('real 144-byte EU accounts keep the verified price, publication second and posting slot',()=>{
  assert.equal(capture.url,ER)
  assert.equal(capture.owner,ORACLE)
  assert.deepEqual(capture.keys,MARKETS.map(m=>m.feed))
  for(const row of capture.rows){
    const clock=Buffer.from(row.clock,'base64')
    for(const [i,m] of MARKETS.entries()){
      const account=info(row.feeds[i])
      const bytes=Buffer.from(account.data[0],'base64')
      assert.equal(bytes.length,144)
      const value=point(account,m.id)
      assert.equal(value.price,Number(bytes.readBigInt64LE(73)))
      assert.equal(value.publish,Number(bytes.readBigInt64LE(93)))
      assert.equal(value.slot,Number(bytes.readBigUInt64LE(125)))
      assert.equal(Math.floor(Number(bytes.readBigInt64LE(133))/1000),value.publish)
      assert.ok(Math.abs(value.publish-Number(clock.readBigInt64LE(32)))<=1)
      assert.ok(value.slot<=Number(clock.readBigUInt64LE(0)))
      assert.throws(()=>point(account,MARKETS[(i+1)%4].id))
    }
  }
})
test('reject unrecognized lengths, owners, tags, partial verification, swapped PDAs and scale drift',()=>{
  const raw=capture.rows[0].feeds[0]
  assert.throws(()=>point({...info(raw),owner:capture.keys[0]}))
  const bytes=Buffer.from(raw,'base64')
  for(const size of [0,132,133,135,140,143,145,288]){
    const malformed=Buffer.concat([bytes,bytes]).subarray(0,size)
    assert.throws(()=>point(info(malformed.toString('base64'))))
  }
  for(const offset of [0,40,41,89]){
    const malformed=Buffer.from(bytes)
    malformed[offset]^=1
    assert.throws(()=>point(info(malformed.toString('base64'))))
  }
})
test('history follows the signed per-feed timestamp and correct PDA in a multi-feed transaction',()=>{
  const [main,hype]=capture.transactions
  for(const tx of capture.transactions){
    const {message,signatures}=tx.transaction
    assert.ok(Transaction.populate(new Message(message),signatures).verifySignatures())
    assert.equal(extract(tx,'mismatched signature'),undefined)
    assert.equal(extract({...tx,meta:{err:'failed'}},signatures[0]),undefined)
  }
  const prices=[5742792363,4562222035861,146996000000,6558613380]
  for(const [i,m] of MARKETS.entries()){
    const tx=i===3?hype:main,signature=tx.transaction.signatures[0]
    assert.deepEqual(extract(tx,signature,m),{slot:tx.slot,price:prices[i],time:i===3?1797525929800:1797525929300})
    const other=i===3?main:hype
    assert.equal(extract(other,other.transaction.signatures[0],m),undefined)
    const swapped=structuredClone(tx),ix=swapped.transaction.message.instructions.at(-1)
    ix.accounts.push(ix.accounts.splice(3,1)[0])
    assert.equal(extract(swapped,signature,m),undefined)
  }
})
