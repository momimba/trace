// Devnet only. Implements the v3 loader's InitializeBuffer, Write and DeployWithMaxDataLen.
// A restart checks the on-chain buffer and only sends missing chunks.
import { SystemProgram, SYSVAR_RENT_PUBKEY, SYSVAR_CLOCK_PUBKEY } from '@solana/web3.js'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { key } from './keys.mjs'
import { rpc, L1, DEVNET_GENESIS, rawData, delay } from './rpc.mjs'
import { meta, instruction, loader, programData, sha256, programHash, account,
         blockhash, sign, send, baseTransaction } from './tx.mjs'

if (await rpc(L1,'getGenesisHash') !== DEVNET_GENESIS) throw Error('Devnet only')
// The session preview has a fresh program ID. This script can only create
// programs, never extend or upgrade an existing program or its Relics.
const multi=process.argv.includes('--multi-preview')
const preview=multi||process.argv.includes('--session-preview'),relic=preview||process.argv.includes('--relic')
const prefix=multi?'multi-preview-':preview?'session-preview-':relic?'relic-commit-':''
const payer=key('payer'), program=key(prefix+'program'), buffer=key(prefix+'buffer')
const owner=payer.publicKey, id=program.publicKey, target=buffer.publicKey
const binary=readFileSync(relic?'build/chart_relic.so':'build/draw_tomorrow.so')
if (binary.readUInt32LE(48) !== 3) throw Error("Devnet requires sBPF v3")
const path=multi?'phase1/evidence/multi-deployment.json':preview?'phase1/evidence/session-deployment.json':relic?'phase1/evidence/deployment.json':'evidence/deployment.json'
if(multi){
  const session=JSON.parse(readFileSync('phase1/evidence/session-deployment.json'))
  const pool=JSON.parse(readFileSync('phase1/multi-pool.json'))
  if(String(id)!==pool.program||String(id)===session.program||String(target)===session.buffer||
     String(owner)!==pool.sponsor)throw Error('Use isolated multi-asset keys')
}
if(preview){
  const original=JSON.parse(readFileSync('phase1/evidence/deployment.json'))
  if(String(id)===original.program||String(target)===original.buffer||String(owner)!==original.payer||
    sha256(binary)!==process.argv[3])throw Error('Use fresh preview keys and pass the tested binary SHA-256')
}
const info=existsSync(path)?JSON.parse(readFileSync(path)):{
  cluster:L1,genesis:DEVNET_GENESIS,payer:owner,program:id,programData:programData(id),buffer:target,
  sha256:sha256(binary),bytes:binary.length,writes:[]
}
const save=()=>writeFileSync(path,JSON.stringify(info,null,2)+'\n')
if (info.sha256 !== sha256(binary) || String(info.program) !== String(id)) throw Error('Unexpected artifact or program ID')
if ((await account(L1,id)).value) {
  const live=await programHash(id)
  if (live.hash!==info.sha256) throw Error('Program ID already in use with different bytecode')
  console.log('Already deployed',live)
  process.exit(0)
}
const rent=space=>rpc(L1,'getMinimumBalanceForRentExemption',[space])
const space=binary.length+37
const [bufferRent, accountRent, programRent, bal]=await Promise.all([
  rent(space),rent(36),rent(binary.length+45),rpc(L1,'getBalance',[owner,{commitment:'confirmed'}])
])
console.log('program',String(id),'bytes',binary.length,'sha256',info.sha256)
console.log('test lamports',{balance:bal.value,bufferRent,accountRent,programRent})
if (programRent+accountRent>150000000 || bal.value<programRent+accountRent+15000000) throw Error('Unexpected rent or insufficient test funds')
const create=(newAccountPubkey,space,lamports)=>SystemProgram.createAccount({
  fromPubkey:owner,newAccountPubkey,lamports,space,programId:loader})
if (!(await account(L1,target)).value) {
  info.initialize=await baseTransaction(payer,[
    create(target,space,bufferRent),instruction(loader,[meta(target,true),meta(owner)],Buffer.alloc(4))
  ],[buffer])
  save()
}
const readBuffer=async()=>{
  const {value}=await account(L1,target)
  if (value?.owner !== String(loader)) throw Error('Unknown buffer owner')
  const data=rawData(value)
  if (data.length!==space || data.readUInt32LE()!==1 || data[4]!==1 ||
      !data.subarray(5,37).equals(owner.toBuffer())) throw Error('Invalid upload buffer')
  return data.subarray(37)
}
const chunk=960
for (let pass=0;pass<4;pass++) {
  const current=await readBuffer()
  if (current.equals(binary)) break
  let hash=await blockhash(L1)
  for(let offset=0;offset<binary.length;offset+=chunk){
    if(offset && offset % (10*chunk)===0) hash=await blockhash(L1)
    const part=binary.subarray(offset,offset+chunk)
    if (current.subarray(offset,offset+part.length).equals(part)) continue
    const header=Buffer.alloc(16)
    header.writeUInt32LE(1)
    header.writeUInt32LE(offset,4)
    header.writeBigUInt64LE(BigInt(part.length),8)
    const ix=instruction(loader,[meta(target,true),meta(owner,false,true)],Buffer.concat([header,part]))
    const signed=sign(payer,[ix],hash)
    let signature
    try { signature=await send(L1,signed) }
    catch (error) {
      if (/BlockhashNotFound|Blockhash not found/.test(error.message)) break
      if (!error.message.includes('HTTP 429')) throw error
      console.warn('Devnet rate limit. Resume from the verified upload buffer after cooldown.')
      await delay(12000)
      break
    }
    info.writes.push({offset,length:part.length,signature})
    save()
    console.log('uploaded',offset+part.length,'/',binary.length,signature)
    await delay(600)
  }
  await delay(2200)
}
if (!(await readBuffer()).equals(binary)) throw Error('Incomplete upload')
const deploy=Buffer.alloc(12)
deploy.writeUInt32LE(2)
deploy.writeBigUInt64LE(BigInt(binary.length),4)
info.deploy=await baseTransaction(payer,[
  create(id,36,accountRent),instruction(loader,[
    meta(owner,true,true),meta(programData(id),true),meta(id,true),meta(target,true),
    meta(SYSVAR_RENT_PUBKEY),meta(SYSVAR_CLOCK_PUBKEY),meta(SystemProgram.programId),meta(owner,false,true)
  ],deploy)
],[program])
save()
info.onchain=await programHash(id)
if (info.onchain.hash!==info.sha256 || !(await account(L1,id)).value?.executable) throw Error('Verification failed')
save()
console.log('Verified deployed program',String(id),info.onchain)
