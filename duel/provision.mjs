// Devnet setup only. Run from the checkout containing the existing sponsor.
// Keys stay local. The preview receives only the resulting public account list.
import assert from 'node:assert/strict'
import {existsSync, readFileSync, writeFileSync, renameSync} from 'node:fs'
import {PublicKey, SystemProgram} from '@solana/web3.js'
import {key} from '../scripts/keys.mjs'
import {account, blockhash, instruction, meta, programHash, receipt, send, sign} from '../scripts/tx.mjs'
import {delay, devnetOnly, DLP, L1, rawData, REGIONS, rpc} from '../scripts/rpc.mjs'
import {ER, POOL, PROGRAM, u64} from '../shared/protocol.mjs'
import deploy from '../phase1/evidence/multi-deployment.json' with {type:'json'}

const file=new URL('slots.json',import.meta.url)
const registry=existsSync(file)?JSON.parse(readFileSync(file)):{duel:[],solo:[]}
const [kind,arg,mode]=process.argv.slice(2)
const target=Number(arg),slots=registry[kind]
assert(['duel','solo'].includes(kind)&&Number.isSafeInteger(target)&&target>=slots.length&&target<=40)
assert(target-slots.length<=16&&mode==='--devnet')
const first=kind==='duel'?11_000_001:11_100_001
const program=new PublicKey(PROGRAM)
const {identity}=await devnetOnly('eu')
const code=await programHash(program,'finalized')
assert.equal(code.hash,deploy.upgrades.at(-1).sha256)
assert.equal(code.deployedSlot,deploy.upgrades.at(-1).onchain.deployedSlot)
assert(existsSync('.devnet/payer.keypair.json'),'Existing local devnet payer required')
const payer=key('payer'),owner=payer.publicKey
assert.equal(String(owner),deploy.payer)
const balance=async()=>(await rpc(L1,'getBalance',[owner])).value
const before=await balance()
assert(before>100_000_000+10_000_000*(target-slots.length))
const pda=(id,...seeds)=>PublicKey.findProgramAddressSync(seeds.map(s=>Buffer.from(s)),id)[0]
const stateFor=id=>pda(program,'relic',owner.toBuffer(),u64(id))
assert(slots.every((s,i)=>s.id===first+i&&s.address===String(stateFor(s.id))))
for(let index=slots.length;index<target;index++){
  const id=first+index,state=stateFor(id),address=String(state)
  assert(!POOL.some(s=>s.id===id||s.address===address))
  const buffer=pda(program,'buffer',state.toBuffer())
  const record=pda(DLP,'delegation',state.toBuffer())
  const metadata=pda(DLP,'delegation-metadata',state.toBuffer())
  const ix=instruction(program,[meta(owner,true,true),meta(state,true),meta(program),meta(buffer,true),
    meta(record,true),meta(metadata,true),meta(DLP),meta(SystemProgram.programId),meta(REGIONS.eu)
  ],Buffer.concat([Buffer.of(0),u64(id)]))
  let delegation
  if((await account(L1,state)).value){
    const history=await rpc(L1,'getSignaturesForAddress',[state,{limit:30}])
    delegation=history.filter(h=>!h.err).at(-1)?.signature
    assert(delegation)
  }else{
    delegation=await send(L1,sign(payer,[ix],await blockhash(L1)))
  }
  const tx=await receipt(L1,delegation,45000)
  assert.equal(tx.transaction.message.accountKeys[0],String(owner))
  assert(tx.transaction.message.accountKeys.includes(address))
  assert(tx.meta.logMessages.some(x=>x.includes('DELEGATED')))
  assert(tx.meta.preBalances[0]-tx.meta.postBalances[0]<10_000_000)
  const {value}=await rpc(L1,'getMultipleAccounts',[[state,record],{encoding:'base64',commitment:'confirmed'}])
  assert(value.every(v=>v.owner===String(DLP)))
  assert.equal(String(new PublicKey(rawData(value[1]).subarray(8,40))),identity)
  for(let n=0;;n++){
    const live=(await account(ER,state)).value
    if(live?.owner===PROGRAM){
      const b=rawData(live)
      assert.equal(b.length,800)
      assert.equal(b.toString('ascii',0,8),'RELIC003')
      assert.equal(b.readBigUInt64LE(8),BigInt(id))
      assert.equal(b.readBigUInt64LE(128),0n)
      break
    }
    assert(n<70,'Delegation not ready')
    await delay(800)
  }
  slots.push({id,address,delegation})
  const tmp=new URL('slots.json.tmp',file)
  writeFileSync(tmp,JSON.stringify(registry,null,2)+'\n')
  renameSync(tmp,file)
  console.log(kind,id,address,delegation,'sponsored test lamports',tx.meta.preBalances[0]-tx.meta.postBalances[0])
  await delay(1100)
}
console.log('Added devnet-only inventory. Net lamports used:',before-await balance())
