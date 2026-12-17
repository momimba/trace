// Local, isolated sBPF regression. No RPC, wallet secrets or sponsor required.
// npm install --prefix build/session-pass --ignore-scripts litesvm@1.6.4
// npm run build:program && node qa/session-program.mjs
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {Transaction,Ed25519Program,PublicKey} from '@solana/web3.js'
import {ACTIVE_POOL,POOL,PROGRAM,FEED,ORACLE,decode,from64,to64,localSign,makeKey,lockData,transferData,
  pubkey,message,sampleData,u64} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'
import preview from '../phase1/multi-pool.json' with {type:'json'}
import probe from './finish-evidence/feeds.json' with {type:'json'}
import {authorizedMessage,lockApproval,transferApproval} from '../shared/authorization.mjs'
import tape from '../phase1/evidence/probe-1.json' with {type:'json'}
import readings from '../tests/eu-probe.json' with {type:'json'}

const require=createRequire(new URL('../build/session-pass/package.json',import.meta.url))
const {LiteSVM,FailedTransactionMetadata}=require('litesvm')
const decoder=require('@solana/kit').getTransactionDecoder()
const vm=new LiteSVM()
vm.addProgramFromFile(PROGRAM,'build/chart_relic.so')
const [owner,session,crank,relay,recipient,stranger]=await Promise.all(Array.from({length:6},makeKey))
for(const key of [owner,session,crank,relay,recipient,stranger])vm.airdrop(key.address,100000000n)
// Before provisioning, derive the same PDA set in this VM only.
const testSlots=[...ACTIVE_POOL]
while(testSlots.length<7){
  const id=POOL.length+1
  const [pda]=PublicKey.findProgramAddressSync([Buffer.from('relic'),pubkey(preview.sponsor),u64(id)],new PublicKey(PROGRAM))
  const slot={id,address:pda.toBase58()}
  POOL.push(slot)
  testSlots.push(slot)
}
const [slot,other,device]=testSlots
const put=(address,programAddress,data)=>vm.setAccount({address,programAddress,data,
  executable:false,lamports:vm.minimumBalanceForRentExemption(BigInt(data.length)),space:BigInt(data.length)})
for(const {address,id} of testSlots.slice(0,7)){
  const empty=Buffer.alloc(800)
  empty.write('RELIC003')
  empty.writeBigUInt64LE(BigInt(id),8)
  put(address,PROGRAM,empty)
}
const read=slot=>decode({owner:PROGRAM,data:[to64(vm.getAccount(slot.address).data)]},slot.id)
const round=tape.events.find(e=>e.type==='tick5').result
function observe(i){
  const c=vm.getClock(),feed=Buffer.from(readings[0].feed,'base64')
  c.unixTimestamp=BigInt(i<0?round.lockedAt:round.executed[i])
  c.slot=BigInt(i<0?round.lockSlot:round.slots[i])
  vm.setClock(c)
  feed.writeBigUInt64LE(BigInt(i<0?round.lockPrice:round.actual[i]),73)
  feed.writeBigUInt64LE(BigInt(i<0?round.lockPublish:round.published[i]),93)
  feed.writeBigUInt64LE(BigInt(i<0?round.lockPostedSlot:round.postedSlots[i]),125)
  put(FEED,ORACLE,feed)
}
let checks=0
async function execute(label,key,bytes,success=false){
  const wire=from64((await localSign(key,bytes)).wire)
  assert(wire.length<=1232)
  const tx=decoder.decode(wire)
  const result=success?vm.sendTransaction(tx):vm.simulateTransaction(tx)
  assert.equal(result instanceof FailedTransactionMetadata,!success,label+' '+result.toString())
  if(success)console.log(label,wire.length,'bytes',Number(result.computeUnitsConsumed()),'CU')
  else console.log('Rejected',label)
  checks++
}
async function approval(wallet,text,expires){
  const signature=new Uint8Array(await crypto.subtle.sign('Ed25519',wallet.key,text))
  return {owner:wallet.address,signature,expires}
}
const auth=expires=>approval(owner,lockApproval(owner.address,session.address,expires),expires)
const now=round.lockedAt
const grant=await auth(now+900)
const hash=()=>vm.latestBlockhash()
const data=lockData(crank.address,round.center,round.stroke)
const lock=(a=grant,which=slot,key=session)=>authorizedMessage(key.address,which,hash(),data,a)
const edit=async(bytes,key,change)=>{
  const tx=Transaction.from(from64((await localSign(key,bytes)).wire))
  change(tx.instructions,tx)
  tx.signatures=[]
  return tx.serializeMessage()
}
observe(-1)
const good=Transaction.from(from64((await localSign(session,lock())).wire))
assert(good.verifySignatures())
const expected=Ed25519Program.createInstructionWithPublicKey({publicKey:pubkey(owner.address),
  signature:grant.signature,message:lockApproval(owner.address,session.address,grant.expires)})
assert.deepEqual(good.instructions[0].data,expected.data)
await execute('wrong session key',stranger,await edit(lock(),session,([,ix],tx)=>{
  tx.feePayer=new PublicKey(stranger.address)
  ix.keys[0].pubkey=tx.feePayer
}))
await execute('expired session',session,lock(await auth(now)))
await execute('session lifetime too long',session,lock(await auth(now+901)))
await execute('invalid Ed25519 signature',session,await edit(lock(),session,([ed])=>{ed.data[48]^=1}))
await execute('mismatched unsigned expiry',session,await edit(lock(),session,([,ix])=>{ix.data[201]^=1}))
await execute('redirected precompile offsets',session,await edit(lock(),session,([ed])=>{ed.data.writeUInt16LE(0,14)}))
await execute('unsigned suffix',session,await edit(lock(),session,([ed])=>{ed.data=Buffer.concat([ed.data,Buffer.of(1)])}))
await execute('wrong Instructions sysvar',session,await edit(lock(),session,([,ix])=>{ix.keys[4].pubkey=new PublicKey(stranger.address)}))
await execute('no Ed25519 verification',session,await edit(lock(),session,ixs=>ixs.shift()))
const wrongDomain=lockApproval(owner.address,session.address,grant.expires)
wrongDomain[0]^=1
const otherGrant=await approval(owner,wrongDomain,grant.expires)
await execute('valid signature for different domain',session,await edit(lock(otherGrant),session,([ed])=>{ed.data[112]^=1}))
assert.equal(read(slot).status,'EMPTY')
await execute('authorized lock',session,lock(),true)
assert.equal(read(slot).creator,owner.address)
assert.equal(read(slot).owner,owner.address)
assert.equal(read(slot).session,crank.address)
await execute('reused session, another Relic',session,lock(grant,other),true)
await execute('unchanged device lock',owner,message(owner.address,device.address,hash(),data),true)
vm.expireBlockhash()
await execute('re-lock',session,lock())
for(let i=0;i<6;i++){
  observe(i)
  if(i===0)await execute('non-checkpoint signer',session,message(session.address,slot.address,hash(),sampleData(i)))
  await execute('sample '+i,crank,message(crank.address,slot.address,hash(),sampleData(i)),true)
}
assert.equal(read(slot).status,'SCORED')
assert.equal(read(slot).score,round.score)
const at=Number(vm.getClock().unixTimestamp)
const transferGrant=(wallet,until,which=slot,seq=0)=>approval(wallet,
  transferApproval(wallet.address,relay.address,until,which,recipient.address,seq),until)
const consent=await transferGrant(owner,at+120)
const transfer=(a=consent,seq=0)=>authorizedMessage(relay.address,slot,hash(),transferData(seq),a,recipient.address)
for(const signer of [session,crank])await execute('session cannot send',signer,
  message(signer.address,slot.address,hash(),transferData(0),recipient.address))
await execute('owner did not approve',relay,transfer(await transferGrant(stranger,at+120)))
await execute('approval expired',relay,transfer(await transferGrant(owner,at)))
await execute('transfer lifetime too long',relay,transfer(await transferGrant(owner,at+121)))
await execute('another Relic',relay,await edit(transfer(await transferGrant(owner,at+120,other)),relay,([ed])=>{
  ed.data=Buffer.concat([ed.data.subarray(0,112),transferApproval(owner.address,relay.address,at+120,other,recipient.address,0)])
  ed.data.writeUInt16LE(ed.data.length-112,12)
}))
await execute('substituted recipient',relay,await edit(transfer(),relay,([,ix])=>{ix.keys[2].pubkey=new PublicKey(stranger.address)}))
await execute('reused lock grant as transfer',session,await edit(lock(),session,([,ix])=>{
  const action=Transaction.from(Buffer.concat([Buffer.of(1),Buffer.alloc(64),transfer()])).instructions[1]
  ix.data=action.data
  ix.keys[2]=action.keys[2]
}))
assert.equal(read(slot).owner,owner.address)
await execute('owner-authorized transfer',relay,transfer(),true)
assert.equal(read(slot).owner,recipient.address)
assert.equal(read(slot).transfers,1)
await execute('unchanged device transfer',recipient,message(recipient.address,slot.address,hash(),transferData(1),owner.address),true)
vm.expireBlockhash()
assert.equal(read(slot).owner,owner.address)
await execute('sequence replay after round trip',relay,transfer())
await execute('altered sequence with old signature',relay,await edit(transfer(),relay,([,ix])=>{ix.data[1]=2}))
assert.equal(read(slot).transfers,2)
// Replay complete, unmodified oracle accounts from the pre-UI devnet probe.
for(const [j,asset] of MARKETS.entries()){
  const index=probe.feeds.findIndex(f=>f.id===asset.id)
  const {pda,exponent}=probe.feeds[index]
  assert.equal(pda,asset.feed)
  assert.equal(exponent,asset.exponent)
  const roundSlot=testSlots[3+j]
  const {lock,targets}=probe.summary[index].checks[0]
  const publish=row=>{
    const c=vm.getClock()
    c.unixTimestamp=BigInt(row.clock)
    c.slot=BigInt(row.slot)
    vm.setClock(c)
    for(const [k,f] of probe.feeds.entries())if(row.points[k]?.raw)put(f.pda,ORACLE,Buffer.from(row.points[k].raw,'base64'))
  }
  const start=probe.rows.find(r=>r.clock===lock)
  publish(start)
  const center=start.points[index].price
  const stroke=Array(20).fill(center)
  const data=lockData(crank.address,center,stroke)
  const approval=await auth(lock+890)
  const wire=authorizedMessage(session.address,roundSlot,hash(),data,approval,undefined,asset.id)
  if(j===0)await execute('unlisted feed PDA',session,await edit(wire,session,([,ix])=>{
    ix.keys[2].pubkey=new PublicKey(probe.feeds[4].pda)
  }))
  await execute(asset.ticker+' lock',session,wire,true)
  assert.equal(read(roundSlot).assetId,asset.id)
  for(const [i,[,clock,,posted]] of targets.entries()){
    publish(probe.rows.find(r=>r.clock===clock&&r.points[index].posted===posted))
    const sample=id=>message(crank.address,roundSlot.address,hash(),sampleData(i),undefined,id)
    if(!i)await execute(asset.ticker+' cross-market sample',crank,sample(MARKETS[(j+1)%4].id))
    await execute(asset.ticker+' '+4*i+'s',crank,sample(asset.id),true)
  }
  assert.equal(read(roundSlot).status,'SCORED')
}
console.log(checks,'compiled-program checks passed')
