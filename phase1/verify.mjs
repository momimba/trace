// Offline signature and log audit using Solana web3.js. No environment keys.
import {Ed25519Program,Message,Transaction,PublicKey} from '@solana/web3.js'
import {createPublicKey,verify} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {DLP,REGIONS,DEVNET_GENESIS,rawData} from '../scripts/rpc.mjs'
import {sha256} from '../scripts/tx.mjs'
import {PROGRAM,POOL,CLOCK,GRADES,decode,lockData,transferData,sampleData,explorer,programFor,pubkey,numberAt} from '../shared/protocol.mjs'
import {market} from '../shared/markets.mjs'
import {trajectory,T0_FORMULA} from '../shared/scoring.mjs'
import {lockApproval,transferApproval,INSTRUCTIONS,SESSION_SECONDS} from '../shared/authorization.mjs'
const json=path=>JSON.parse(readFileSync(path))
const capture=json(process.argv[2]||'phase1/evidence/verified.json')
const old=json('phase1/evidence/deployment.json')
const session=json('phase1/evidence/session-deployment.json')
const current=json('phase1/evidence/multi-deployment.json')
const deploy=[old,session,current].find(p=>p.program===capture.program)
const multi=deploy===current
assert.equal(capture.cluster.genesis,DEVNET_GENESIS)
assert.equal(capture.cluster.identity,REGIONS.eu)
assert.equal(capture.program,deploy.program)
assert.equal(current.program,PROGRAM)
// A program upgrade keeps the address and all previous Relics. Bind each
// capture to the code actually deployed then, and local builds to the latest.
const releases=[deploy,...(deploy.upgrades??[])]
const version=releases.findLast(r=>r.onchain.deployedSlot<=capture.hash.slot)
assert.equal(capture.hash.deployedSlot,version.onchain.deployedSlot)
assert.equal(capture.hash.hash,version.sha256)
const active=current.upgrades?.at(-1)??current
if(existsSync('build/chart_relic.so'))assert.equal(sha256(readFileSync('build/chart_relic.so')),active.sha256)
const checkTx=(tx,program=deploy.program)=>{
  assert.equal(tx.meta.err,null)
  assert.equal(tx.version,'legacy')
  const t=Transaction.populate(new Message(tx.transaction.message),tx.transaction.signatures)
  assert(t.verifySignatures())
  const action=t.instructions.at(-1)
  assert.equal(t.instructions.length,[5,6].includes(action.data[0])?2:1)
  assert.equal(action.programId.toBase58(),program)
  assert.equal(t.signatures.length,1)
  return t
}
// Independently verify the embedded owner signature in addition to the fee
// payer's transaction signature. Reject alternate offsets, keys and text.
function checkApproval(t,owner,text){
  const [proof]=t.instructions
  const publicKey=pubkey(owner),signature=proof.data.subarray(48,112)
  const expected=Ed25519Program.createInstructionWithPublicKey({publicKey,signature,message:text})
  assert(proof.programId.equals(expected.programId))
  assert.deepEqual(proof.keys,[])
  assert.deepEqual(proof.data,expected.data)
  const key=createPublicKey({format:'der',type:'spki',key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),publicKey])})
  assert(verify(null,text,key,signature))
  assert.notEqual(owner,t.feePayer.toBase58())
}
const logs=(tx,tag)=>{
  const lines=tx.meta.logMessages
  const i=lines.findIndex(x=>x.startsWith('Program log: '+tag+' |'))
  assert(i>0,tag+' log missing')
  const numbers=lines[i+1].slice('Program log: '.length).split(', ').map(Number)
  assert(numbers.every(Number.isSafeInteger))
  return numbers
}
for(const {label,slot,primary,er,base,state:r,balances,txs,delegation,snapshot} of capture.entries){
  const n=slot.id,grade=GRADES.indexOf(r.grade)
  assert.deepEqual(POOL[n-1],slot)
  assert.equal(programFor(slot.address),capture.program)
  assert.equal(r.id,n)
  assert.deepEqual(decode(er.value,n),multi?r:{assetId:6,roundMs:[],transferMs:[],transferSigner:'',...r})
  const FEED=market(r.assetId??6).feed
  assert.equal(r.status,'SCORED')
  assert.equal(r.committed,r.transfers+1)
  assert.equal(base.value[0].owner,DLP.toBase58())
  assert.equal(base.value[1].owner,DLP.toBase58())
  assert.equal(new PublicKey(rawData(base.value[1]).subarray(8,40)).toBase58(),REGIONS.eu)
  assert.equal(base.value[0].data[0],er.value.data[0])
  assert.deepEqual(balances,[0,0,0])
  assert(base.value.slice(2).every(a=>a===null||a.lamports===0))
  assert.equal(delegation.transaction.signatures[0],slot.delegation)
  const init=checkTx(delegation)
  assert.equal(init.feePayer.toBase58(),deploy.payer)
  assert.equal(init.instructions[0].keys[1].pubkey.toBase58(),slot.address)
  assert.equal(init.instructions[0].keys.at(-1).pubkey.toBase58(),REGIONS.eu)
  // A v2-delegated slot can be locked under v3 after the in-place upgrade.
  const delegated=logs(delegation,'DELEGATED')
  assert(delegated[1]===2||multi&&delegated[1]===T0_FORMULA)
  assert.deepEqual(delegated,[multi?800:640,delegated[1],2,4,1])
  assert.equal(snapshot.meta.err,null)
  assert(snapshot.transaction.message.accountKeys.includes(slot.address))
  assert(snapshot.meta.logMessages.includes('Program '+DLP+' success'))
  assert.equal(primary.snapshot,explorer(snapshot.transaction.signatures[0],'tx',true))
  const seen=new Set()
  const transfer=[]
  const relays=[]
  let version=0
  for(const tx of txs){
    const t=checkTx(tx),ix=t.instructions.at(-1),keys=ix.keys.map(k=>k.pubkey.toBase58())
    assert.equal(keys[1],slot.address)
    assert.equal(keys[0],t.feePayer.toBase58())
    assert(ix.keys[0].isSigner&&ix.keys[1].isWritable)
    const type=ix.data[0],link=explorer(tx.transaction.signatures[0])
    if(type===1||type===2)assert.deepEqual(keys.slice(2),[FEED,CLOCK])
    switch(type){
      case 1:
      case 5:{
        const data=lockData(r.session,r.center,r.stroke)
        if(type===5){
          assert.deepEqual(keys.slice(2),[FEED,CLOCK,INSTRUCTIONS])
          const expires=numberAt(ix.data,201)
          assert(expires>r.lockedAt&&expires<=r.lockedAt+SESSION_SECONDS)
          checkApproval(t,r.creator,lockApproval(r.creator,keys[0],expires,capture.program))
          assert.equal(ix.data.length,209)
          assert.deepEqual(ix.data.subarray(1,201),Buffer.from(data.subarray(1)))
        }else{
          assert.equal(keys[0],r.creator)
          assert.deepEqual(ix.data,Buffer.from(data))
        }
        assert.equal(link,primary.lock)
        assert.equal(tx.slot,r.lockSlot)
        assert.deepEqual(logs(tx,'LOCK'),[n,r.lockedAt,r.t0,r.lockPrice,12])
        assert.deepEqual(logs(tx,'PREDICTION'),r.stroke.filter((_,i)=>i%4===3))
        assert.deepEqual(logs(tx,'ORACLE'),[r.lockedAt,r.lockSlot,r.lockPostedSlot,r.lockPublish,r.lockPrice])
        assert(!seen.has('lock'))
        seen.add('lock')
        break
      }
      case 2:{
        const i=ix.data[1]
        assert.equal(keys[0],r.session)
        assert.deepEqual(ix.data,Buffer.from(sampleData(i)))
        assert.equal(tx.slot,r.slots[i])
        assert.deepEqual(logs(tx,'SAMPLE'),[n,i,r.t0+i*4,r.published[i],r.actual[i]])
        assert.deepEqual(logs(tx,'ORACLE'),[r.executed[i],r.slots[i],r.postedSlots[i],r.published[i],r.actual[i]])
        assert(!seen.has(i))
        assert.equal(seen.size,i+1)
        seen.add(i)
        if(i===5){
          assert.equal(link,primary.score)
          assert.deepEqual(logs(tx,'SCORE'),[n,grade,5,r.score,r.t0])
        }else if(i>0&&r.formula===T0_FORMULA){
          const progress=trajectory({...r,accepted:i+1}).score
          assert.deepEqual(logs(tx,'PROGRESS'),[n,r.formula,i,progress,r.t0])
        }
        break
      }
      case 3:
      case 6:{
        const seq=transfer.length
        const owner=transfer.at(-1)||r.creator
        assert.notEqual(owner,r.session)
        if(type===6){
          assert.deepEqual(keys.slice(3),[CLOCK,INSTRUCTIONS])
          assert.equal(ix.data.length,17)
          assert.equal(numberAt(ix.data,1),seq)
          checkApproval(t,owner,transferApproval(owner,keys[0],numberAt(ix.data,9),slot,keys[2],seq))
        }else{
          assert.equal(keys[0],owner)
          assert.deepEqual(ix.data,Buffer.from(transferData(seq)))
        }
        assert.deepEqual(logs(tx,'TRANSFER'),[n,seq+1,grade,r.score,r.t0])
        transfer.push(keys[2])
        relays.push(keys[0])
        if(transfer.length===r.transfers)assert.equal(link,primary.transfer)
        break
      }
      case 4:
        version=logs(tx,'COMMIT')[1]
        assert.equal(version,transfer.length+1)
        if(multi&&ix.data.length>1){
          assert.equal(keys[0],version===1?r.session:relays.at(-1))
          assert.equal(numberAt(ix.data,1),version)
          assert.equal(ix.data.length,version===1?65:17)
          if(version===1)assert.deepEqual(r.roundMs,Array.from({length:7},(_,i)=>numberAt(ix.data,9+8*i)))
          else if(version+8>r.committed)assert.equal(r.transferMs[(version-2)%8],numberAt(ix.data,9))
        }else assert.deepEqual(ix.data,Buffer.of(4))
        break
      default:assert.fail('Unexpected instruction')
    }
  }
  assert.equal(seen.size,7)
  assert.equal(version,r.committed)
  assert.equal(transfer.length,r.transfers)
  assert.equal(transfer.at(-1)||r.creator,r.owner)
  console.log('Verified',label,'#'+n,txs.length,'ER signatures, delegation, raw oracle logs, owner, L1 bytes')
}
assert(capture.entries.length)
const v=json('phase1/evidence/read-2.json')
const state=decode(v.er.value,2)
assert.equal(state.status,'VOID')
assert.equal(state.reason,'Missed ±1s window')
assert.equal(state.published[0]-state.t0,3)
assert.equal(state.accepted,0)
checkTx(v.receipt,old.program)
assert.deepEqual(logs(v.receipt,'VOID'),[2,4,0,state.executed[0],state.published[0]])
console.log('Verified explicit missed checkpoint at +3000 ms, no score or grade')
