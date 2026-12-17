import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Ed25519Program,PublicKey,Transaction} from '@solana/web3.js'
import {authorizedMessage,lockApproval,transferApproval,INSTRUCTIONS} from '../shared/authorization.mjs'
import {validate} from '../api/crank.mjs'
import {POOL,ACTIVE_POOL,PROGRAM,programFor,FEED,CLOCK,decode,from64,lockData,transferData,message,sampleData,commitMessage,
  makeKey,localSign,to64,u64,pubkey} from '../shared/protocol.mjs'
const json=name=>JSON.parse(readFileSync('phase1/evidence/'+name+'.json'))
const {events,slot,player,session,receiver}=json('probe-1')
const lock=events[0].result
const samples=events.filter(e=>e.type?.startsWith('tick'))
const hash=samples[0].receipt.transaction.message.recentBlockhash
const wires=samples.map(e=>e.wire)
const keys=await makeKey()
test('prepaid pool is unique and every address matches its devnet PDA',()=>{
  const pool=JSON.parse(readFileSync('phase1/pool.json'))
  assert.equal(pool.program,json('deployment').program)
  const sessions=JSON.parse(readFileSync('phase1/session-pool.json'))
  assert.equal(sessions.program,json('session-deployment').program)
  assert.equal(PROGRAM,json('multi-deployment').program)
  assert.notEqual(PROGRAM,sessions.program)
  assert.notEqual(PROGRAM,pool.program)
  assert.equal(new Set(POOL.map(s=>s.address)).size,POOL.length)
  assert.equal(new Set(POOL.map(s=>s.delegation)).size,POOL.length)
  for(const [i,s] of POOL.entries()){
    assert.equal(s.id,i+1)
    const program=programFor(s.address)
    assert.equal(program,i<pool.rounds.length?pool.program:i<pool.rounds.length+sessions.rounds.length?sessions.program:PROGRAM)
    const [expected]=PublicKey.findProgramAddressSync([Buffer.from('relic'),pubkey(pool.sponsor),u64(s.id)],new PublicKey(program))
    assert.equal(expected.toBase58(),s.address)
  }
})
test('real signed lock, samples and transfer match web3.js byte for byte',()=>{
  for(const e of events.filter(e=>e.type)){
    const tx=Transaction.from(from64(e.wire))
    assert(tx.verifySignatures())
    assert.equal(tx.instructions.length,1)
    assert.equal(tx.instructions[0].programId.toBase58(),programFor(slot.address))
    const rebuilt=e.type==='lock'?message(player,slot.address,tx.recentBlockhash,lockData(session,lock.center,lock.stroke)):
      e.type==='transfer'?message(player,slot.address,tx.recentBlockhash,transferData(0),receiver):
      message(session,slot.address,tx.recentBlockhash,sampleData(Number(e.type.at(-1))))
    assert.deepEqual(tx.serializeMessage(),Buffer.from(rebuilt))
  }
})
test('external approvals are readable, separate, and consumed by the correct devnet program',async()=>{
  const payer=await makeKey(), round=ACTIVE_POOL[0], expires=lock.lockedAt+120
  for(const send of [false,true]){
    const data=send?transferData(3):lockData(session,lock.center,lock.stroke)
    const text=send?transferApproval(keys.address,payer.address,expires,round,receiver,3):
      lockApproval(keys.address,payer.address,expires)
    const readable=new TextDecoder().decode(text)
    assert.match(readable,/^TRACE \| Solana devnet \| MagicBlock EU/)
    for(const field of [keys.address,payer.address,PROGRAM,String(expires),
      ...(send?[round.address,receiver,'Sequence: 3']:['No transfers.'])])assert(readable.includes(field))
    const signature=new Uint8Array(await crypto.subtle.sign('Ed25519',keys.key,text))
    const approval={owner:keys.address,signature,expires}
    const msg=authorizedMessage(payer.address,round,hash,data,approval,send?receiver:undefined)
    const wire=from64((await localSign(payer,msg)).wire)
    const tx=Transaction.from(wire)
    assert(wire.length<=1232&&tx.verifySignatures())
    assert.equal(tx.signatures.length,1)
    assert.equal(tx.feePayer.toBase58(),payer.address)
    assert.equal(tx.instructions.length,2)
    const [ed,ix]=tx.instructions
    const expected=Ed25519Program.createInstructionWithPublicKey({publicKey:pubkey(keys.address),signature,message:text})
    assert.deepEqual(ed.data,expected.data)
    assert(ed.programId.equals(expected.programId))
    assert.equal(ix.programId.toBase58(),PROGRAM)
    assert.deepEqual(ix.keys.map(k=>k.pubkey.toBase58()),[payer.address,round.address,send?receiver:FEED,CLOCK,INSTRUCTIONS])
    assert.deepEqual([...ix.data],[send?6:5,...data.slice(1),...u64(expires)])
    assert.throws(()=>authorizedMessage(payer.address,round,hash,data,approval,send?undefined:receiver))
  }
})
test('the relay accepts only six scoped, ordered, matching session signatures',async()=>{
  assert.deepEqual(validate(lock,slot,hash,wires).map(s=>s.signature),samples.map(e=>e.signature))
  const corrupt=from64(wires[0])
  corrupt[4]^=1
  const another=await localSign(keys,message(keys.address,slot.address,hash,sampleData(0)))
  for(const substitute of [to64(corrupt),another.wire,events[0].wire,events.find(e=>e.type==='transfer').wire,wires[1]]){
    assert.throws(()=>validate(lock,slot,hash,[substitute,...wires.slice(1)]))
  }
  assert.throws(()=>validate(lock,slot,hash,wires.slice(1)))
  assert.throws(()=>validate(lock,POOL[1],hash,wires))
  assert.throws(()=>validate(lock,slot,events[0].receipt.transaction.message.recentBlockhash,wires))
  assert.throws(()=>validate(samples[5].result,slot,hash,wires))
})
test('the nonextractable device key signs a single commit instruction',async()=>{
  assert.equal(keys.key.extractable,false)
  for(const s of [slot,ACTIVE_POOL[0]]){
    const tx=Transaction.from(from64((await localSign(keys,commitMessage(keys.address,s.address,hash))).wire))
    assert(tx.verifySignatures())
    assert.equal(tx.instructions.length,1)
    assert.equal(tx.instructions[0].programId.toBase58(),programFor(s.address))
    assert.deepEqual([...tx.instructions[0].data],[4])
  }
})
test('a real scored account and an explicit void decode, corrupt evidence fails closed',()=>{
  for(const n of [2,3]){
    const {er,state}=json('read-'+n)
    assert.deepEqual(decode(er.value,n),{...state,assetId:6,roundMs:[],transferMs:[],transferSigner:''})
    assert.throws(()=>decode(er.value,n+1))
    assert.throws(()=>decode({...er.value,owner:receiver},n))
    const b=from64(er.value.data[0])
    b[160]^=1 // score: invalid void sentinel or alter a valid score
    if(n===3)b[152]^=1 // incorrect threshold
    assert.throws(()=>decode({...er.value,data:[to64(b),'base64']},n))
  }
})
