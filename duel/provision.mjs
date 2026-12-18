// Devnet setup only. Never generate, copy or deploy a sponsor key.
// Only public account addresses and transaction IDs enter the registry.
import assert from 'node:assert/strict'
import {existsSync, readFileSync, writeFileSync, renameSync} from 'node:fs'
import {Keypair,PublicKey,SystemProgram,Transaction} from '@solana/web3.js'
import {account, blockhash, instruction, meta, programHash, receipt, send, sign} from '../scripts/tx.mjs'
import {delay, devnetOnly, DLP, L1, rawData, REGIONS, rpc} from '../scripts/rpc.mjs'
import {ER, POOL, PROGRAM, u64} from '../shared/protocol.mjs'
import deploy from '../phase1/evidence/multi-deployment.json' with {type:'json'}

const file=new URL('slots.json',import.meta.url)
const registry=existsSync(file)?JSON.parse(readFileSync(file)):{duel:[],solo:[]}
const [kind,arg,mode]=process.argv.slice(2)
const target=Number(arg),slots=registry[kind]
const estimate=mode==='--estimate'
const capped=!!process.env.TRACE_DEVNET_SPONSOR||kind==='duel'&&target>28
const judging=kind==='duel'&&target===44
assert(['duel','solo'].includes(kind)&&Number.isSafeInteger(target)&&target>=slots.length&&(target<=42||judging))
assert(target-slots.length<=16&&(mode==='--devnet'||estimate))
if(judging){
  assert(slots.length>=42&&(estimate||process.env.TRACE_DEVNET_SPONSOR))
}else if(capped){
  assert(kind==='duel'&&slots.length>=28)
  assert(target===30||target===42&&(slots.length>=30||estimate))
}
const perSlot=5_700_000
const budget=judging?12_000_000:80_000_000
const startIndex=judging?42:28
assert((judging?2:14)*perSlot<=budget)
const first=kind==='duel'?11_000_001:11_100_001
const program=new PublicKey(PROGRAM)
// Retry only public reads on transport failures. No signature or send
// operation belongs inside this wrapper.
async function read(query){
  for(let n=0;;n++){
    try{return await query()}catch(e){
      if(n===2||!(/fetch failed|timeout|HTTP 429/i.test(e.message)))throw e
      await delay(2500*(n+1))
    }
  }
}
const {identity}=await read(()=>devnetOnly('eu'))
const code=await read(()=>programHash(program,'finalized'))
assert.equal(code.hash,deploy.upgrades.at(-1).sha256)
assert.equal(code.deployedSlot,deploy.upgrades.at(-1).onchain.deployedSlot)
const owner=new PublicKey(deploy.payer)
let payer
function sponsor(){
  if(payer)return payer
  const file=process.env.TRACE_DEVNET_SPONSOR||'.devnet/payer.keypair.json'
  try{
    payer=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file,'utf8'))))
  }catch{throw Error('Local devnet sponsor unavailable')}
  assert(payer.publicKey.equals(owner),'Unexpected devnet sponsor')
  return payer
}
const balance=async()=>(await read(()=>rpc(L1,'getBalance',[owner,{commitment:'confirmed'}]))).value
const before=await balance()
assert(before>perSlot*(target-slots.length))
const pda=(id,...seeds)=>PublicKey.findProgramAddressSync(seeds.map(s=>Buffer.from(s)),id)[0]
const stateFor=id=>pda(program,'relic',owner.toBuffer(),u64(id))
assert(slots.every((s,i)=>s.id===first+i&&s.address===String(stateFor(s.id))))
let spent=0
// Recover each authorization's own starting balance on a partial run.
const initial=capped&&slots.length>startIndex?
  (await receipt(L1,slots[startIndex].delegation)).meta.preBalances[0]:before
for(let index=slots.length;index<target;index++){
  const id=first+index,state=stateFor(id),address=String(state)
  assert(!POOL.some(s=>s.id===id||s.address===address))
  if(capped){
    assert(judging?id===11000043||id===11000044:id>=11000029&&id<=11000042)
    assert(!registry.solo.some(s=>s.id===id||s.address===address))
  }
  const buffer=pda(program,'buffer',state.toBuffer())
  const record=pda(DLP,'delegation',state.toBuffer())
  const metadata=pda(DLP,'delegation-metadata',state.toBuffer())
  const ix=instruction(program,[meta(owner,true,true),meta(state,true),meta(program),meta(buffer,true),
    meta(record,true),meta(metadata,true),meta(DLP),meta(SystemProgram.programId),meta(REGIONS.eu)
  ],Buffer.concat([Buffer.of(0),u64(id)]))
  let delegation
  if((await read(()=>account(L1,state))).value){
    if(estimate)throw Error('Expected a new devnet account')
    const history=await rpc(L1,'getSignaturesForAddress',[state,{limit:30}])
    delegation=history.filter(h=>!h.err).at(-1)?.signature
    assert(delegation)
  }else{
    const hash=await read(()=>blockhash(L1))
    const tx=new Transaction({feePayer:owner,recentBlockhash:hash}).add(ix)
    const wire=tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64')
    const {value}=await read(()=>rpc(L1,'simulateTransaction',[wire,{encoding:'base64',commitment:'confirmed',
      accounts:{encoding:'base64',addresses:[String(owner)]}}]))
    assert(!value.err&&value.logs?.some(x=>x.includes('DELEGATED')),'Devnet setup simulation failed')
    const current=await balance(),cost=current-value.accounts[0].lamports
    assert(cost>0&&cost<=perSlot,'Slot cost exceeds budget')
    assert(current===before-(estimate?0:spent),'Unexpected sponsor balance change')
    if(capped)assert(initial>=before&&initial-before+spent+cost<=budget,'Total budget exceeded')
    if(estimate){
      spent+=cost
      console.log(id,'simulated lamports',cost)
      await delay(700)
      continue
    }
    delegation=await send(L1,sign(sponsor(),[ix],hash))
    spent+=cost
  }
  const tx=await receipt(L1,delegation,45000)
  assert.equal(tx.transaction.message.accountKeys[0],String(owner))
  assert(tx.transaction.message.accountKeys.includes(address))
  assert(tx.meta.logMessages.some(x=>x.includes('DELEGATED')))
  assert(tx.meta.preBalances[0]-tx.meta.postBalances[0]<=perSlot)
  const {value}=await read(()=>rpc(L1,'getMultipleAccounts',[[state,record],{encoding:'base64',commitment:'confirmed'}]))
  assert(value.every(v=>v.owner===String(DLP)))
  assert.equal(String(new PublicKey(rawData(value[1]).subarray(8,40))),identity)
  for(let n=0;;n++){
    const live=(await read(()=>account(ER,state))).value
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
if(estimate)console.log('Estimated devnet lamports:',spent)
else{
  assert.equal(before-await balance(),spent)
  console.log('Devnet lamports used:',spent,'cumulative:',initial-before+spent)
}
