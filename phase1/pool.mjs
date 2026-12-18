// Devnet setup only. Run locally. Prepay rent for single-use accounts so
// the preview has no sponsor secret or general-purpose signing endpoint.
import { readFileSync,writeFileSync,existsSync,renameSync } from 'node:fs'
import { PublicKey,SystemProgram } from '@solana/web3.js'
import { strict as assert } from 'node:assert'
import { meta,instruction,account,sign,blockhash,send,receipt,programHash } from '../scripts/tx.mjs'
import { rpc,L1,DLP,erUrl,REGIONS,devnetOnly,delay,rawData } from '../scripts/rpc.mjs'
import { key } from '../scripts/keys.mjs'

const limit = Number(process.argv[2])
assert.ok(Number.isSafeInteger(limit) && limit>0,'Pass the desired total number of sponsored rounds.')
// A transient RPC timeout should not lose a long run. Retry reads only,
// never a failed cluster, program or sponsor assertion.
async function retryRead(action){
  for(let n=0;;n++){
    try{return await action()}
    catch(e){
      if(n>=5||!/fetch failed|HTTP (429|5\d\d)|timeout/i.test(e.message))throw e
      console.warn('retrying read',e.cause?.code||e.message.slice(0,100))
      await delay(Math.min(16000,(/429/.test(e.message)?5000:1000)*2**n))
    }
  }
}
const {identity}=await retryRead(()=>devnetOnly('eu')), er=erUrl('eu')
const payer=key('payer'), owner=payer.publicKey
const multi=process.argv.includes('--multi-preview')
const preview=multi||process.argv.includes('--session-preview')
const deployment=JSON.parse(readFileSync(multi?'phase1/evidence/multi-deployment.json':
  preview?'phase1/evidence/session-deployment.json':'phase1/evidence/deployment.json'))
const program=new PublicKey(deployment.program)
assert.equal((await retryRead(()=>programHash(program))).hash,(deployment.upgrades?.at(-1)??deployment).sha256)
const file=multi?'phase1/multi-pool.json':preview?'phase1/session-pool.json':'phase1/pool.json'
// Keep existing serials and ?relic= links unique across all devnet programs.
const legacy=existsSync('phase1/pool.json')?JSON.parse(readFileSync('phase1/pool.json')):null
if(preview||existsSync('phase1/session-pool.json'))assert(legacy,'Need the original pool to preserve serial numbers')
const sessions=existsSync('phase1/session-pool.json')?JSON.parse(readFileSync('phase1/session-pool.json')):null
if(multi)assert.notEqual(sessions.program,deployment.program)
else if(preview&&existsSync('phase1/multi-pool.json'))assert(limit<=sessions.rounds.length,'Expand the multi-asset pool instead')
const offset=multi?legacy.rounds.length+sessions.rounds.length:preview?legacy.rounds.length:0
if(preview)assert.notEqual(deployment.program,legacy.program)
else if(existsSync('phase1/session-pool.json'))assert(limit<=legacy.rounds.length,'Expand the session pool instead')
const pool=existsSync(file)?JSON.parse(readFileSync(file)):{
  program:String(program),sponsor:String(owner),identity,cluster:'devnet',rounds:[]}
assert.equal(pool.program,String(program))
assert.equal(pool.sponsor,String(owner))
assert.equal(pool.identity,identity)
assert.equal(pool.cluster,'devnet')
assert(pool.rounds.every((slot,i)=>slot.id===offset+i+1),'Unexpected serial in existing pool')
// The target is cumulative so an interrupted run can resume at the same
// number. Bound new spending per invocation, not the lifetime registry.
assert(limit-pool.rounds.length<=512,'Provision at most 512 additional rounds per run.')
const save=()=>{
  writeFileSync(file+'.tmp',JSON.stringify(pool,null,2)+'\n')
  renameSync(file+'.tmp',file)
}
const pda=(id,...seeds)=>PublicKey.findProgramAddressSync(seeds.map(s=>Buffer.from(s)),id)[0]
const entry=n=>{
  const nonce=Buffer.alloc(8)
  nonce.writeBigUInt64LE(BigInt(n))
  const state=pda(program,'relic',owner.toBuffer(),nonce)
  const buffer=pda(program,'buffer',state.toBuffer())
  const record=pda(DLP,'delegation',state.toBuffer())
  const metadata=pda(DLP,'delegation-metadata',state.toBuffer())
  const ix=instruction(program,[meta(owner,true,true),meta(state,true),meta(program),meta(buffer,true),
    meta(record,true),meta(metadata,true),meta(DLP),meta(SystemProgram.programId),meta(REGIONS.eu)
  ],Buffer.concat([Buffer.of(0),nonce]))
  return {state,record,ix}
}
async function provision(n) {
  const {state,record,ix}=entry(n)
  let signature
  const prior=await retryRead(()=>account(L1,state))
  if (prior.value) {
    const sigs=await retryRead(()=>rpc(L1,'getSignaturesForAddress',[state,{limit:100}]))
    signature=sigs.filter(s=>!s.err).at(-1)?.signature
  }else{
    const signed=sign(payer,[ix],await retryRead(()=>blockhash(L1)))
    signature=await send(L1,signed)
  }
  const tx=await receipt(L1,signature,30000)
  assert.equal(tx.transaction.message.accountKeys[0],String(owner))
  assert(tx.meta.logMessages.some(x=>x.includes('DELEGATED')))
  assert(tx.meta.preBalances[0]-tx.meta.postBalances[0]<10_000_000)
  const base=await retryRead(()=>rpc(L1,'getMultipleAccounts',[[state,record],{encoding:'base64',commitment:'confirmed'}]))
  assert(base.value.every(v=>v.owner===String(DLP)))
  assert(rawData(base.value[1]).subarray(8,40).equals(new PublicKey(identity).toBuffer()))
  const stop=Date.now()+65000
  while(Date.now()<stop){
    const live=await retryRead(()=>account(er,state))
    if(live.value?.owner===String(program)){
      const b=rawData(live.value)
      assert.equal(b.toString('ascii',0,8),multi?'RELIC003':'RELIC002')
      assert.equal(b.length,multi?800:640)
      assert.equal(Number(b.readBigUInt64LE(8)),n)
      console.log('ER ready',n,String(state),signature,'cost',tx.meta.preBalances[0]-tx.meta.postBalances[0])
      return {id:n,address:String(state),delegation:signature}
    }
    await delay(700)
  }
  throw Error('ER did not pick up delegation for '+n)
}
console.log('starting at',pool.rounds.length,'target',limit)
const balance=async()=>(await retryRead(()=>rpc(L1,'getBalance',[owner]))).value
const before=await balance()
assert((limit-pool.rounds.length)*10_000_000<before-100_000_000)
// Keep a single sponsor transaction in flight and checkpoint each verified
// serial. A lost response always goes back through the existing-PDA check.
while(pool.rounds.length<limit) {
  const n=offset+pool.rounds.length+1
  for(let i=0;;i++){
    try{
      pool.rounds.push(await provision(n))
      break
    }catch(e){
      if(i===3||e.code==='ERR_ASSERTION')throw e
      console.warn('checking previously submitted PDA before retry',n,e.message.slice(0,100))
      await delay([4000,9500,18000][i])
    }
  }
  save()
  if(pool.rounds.length<limit)await delay(1200)
}
console.log('sponsored',pool.rounds.length,'total, new test lamports used',before-await balance())
