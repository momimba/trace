// No game UI or room server. Blank secure origins exercise TRACE's actual
// non-extractable IndexedDB wallet in two independent Chromium contexts.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {build} from 'esbuild'
import {PublicKey} from '@solana/web3.js'
import {devnetOnly} from '../scripts/rpc.mjs'
import {programHash} from '../scripts/tx.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import {PROGRAM,explorer,pause} from '../shared/protocol.mjs'
import {bindingFor,rankPair,validateLock} from '../duel/contract.mjs'
import {preparePair,startPair,samplePair,inspectPair,snapshotPair} from '../duel/er.mjs'
import deploy from '../phase1/evidence/multi-deployment.json' with {type:'json'}
import registry from '../duel/slots.json' with {type:'json'}

const file='build/duel-gate.json'
mkdirSync('build',{recursive:true})
const live=process.argv.includes('--live'),resume=process.argv.includes('--resume')
const slots=registry.duel.slice(0,2)
const cluster=await devnetOnly('eu')
const code=await programHash(new PublicKey(PROGRAM),'finalized')
assert.equal(code.hash,deploy.upgrades.at(-1).sha256)
assert.equal(code.deployedSlot,deploy.upgrades.at(-1).onchain.deployedSlot)
const clock=new ERClock()

async function devices(){
  const {outputFiles}=await build({stdin:{contents:`
    import {deviceWallet} from './web/wallet.ts'
    import {predictionBytes} from './duel/contract.mjs'
    window.ready=deviceWallet().then(w=>{
      if(!w.device||w.temporary)throw Error('Persistent Device wallet required')
      window.bind=async({scope,seat,offsets})=>{
        if(w.address!==scope.wallets[seat])throw Error('Wrong device')
        const {signature}=await w.sign(await predictionBytes(scope,seat,offsets))
        return {offsets,signature}
      }
      return w.address
    })
  `,resolveDir:process.cwd()},platform:'browser',format:'iife',write:false,bundle:true})
  const browser=await chromium.launch()
  const contexts=await Promise.all([{width:1280,height:800},{width:390,height:844}]
    .map((viewport,i)=>browser.newContext({viewport,isMobile:!!i,hasTouch:!!i})))
  try{
    const pages=await Promise.all(contexts.map(async ctx=>{
      const page=await ctx.newPage()
      await page.route('http://127.0.0.1/',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html>'}))
      await page.addInitScript({content:outputFiles[0].text})
      await page.goto('http://127.0.0.1/')
      const wallet=await page.evaluate(()=>window.ready)
      await page.reload()
      assert.equal(await page.evaluate(()=>window.ready),wallet)
      return page
    }))
    const wallets=await Promise.all(pages.map(p=>p.evaluate(()=>window.ready)))
    assert.notEqual(wallets[0],wallets[1])
    const salt=randomBytes(24).toString('hex')
    const scope={id:randomBytes(16).toString('hex'),binding:await bindingFor(slots,salt),wallets,deadline:Date.now()+45_000}
    // Deliberately different relative lines, with all 20 vertices signed.
    const drawings=[[1,3,5,7,9,10,9,6,2,-3,-5,-9,-8,-7,-4,-1,0,1,2,4],
      [-1,-2,-4,-6,-5,-3,1,2,4,5,4,3,2,0,-1,-3,-3,-1,1,2]]
    const locks=await Promise.all(pages.map((page,seat)=>page.evaluate(input=>window.bind(input),
      {scope,seat,offsets:drawings[seat].map(v=>v*2300)})))
    for(const [seat,lock] of locks.entries()){
      await validateLock(scope,seat,lock)
      const changed=structuredClone(lock)
      changed.offsets[19]++
      await assert.rejects(validateLock(scope,seat,changed),/signature/)
      await assert.rejects(validateLock(scope,1-seat,lock),/signature/)
    }
    return {scope,locks,salt,slots,cluster,code,signedAt:Date.now()}
  }finally{await browser.close()}
}

if(!resume)assert(!existsSync(file),'Use --resume to read the existing attempt')
const round=resume?JSON.parse(readFileSync(file)):await devices()
const persist=()=>writeFileSync(file,JSON.stringify(round,null,2)+'\n')
if(!resume){
  round.packet=await preparePair(round,clock)
  console.log('2 persistent Device wallets',round.scope.wallets,'packet bytes',Buffer.from(round.packet.lock.wire,'base64').length)
  if(!live){console.log('Read-only checks passed. No lock broadcast.');process.exit(0)}
  assert(Date.now()<round.scope.deadline)
  persist()
}
let records
if(resume){
  records=(await inspectPair(slots,clock)).records
  assert(records.every(r=>r.status!=='EMPTY'),'No confirmed lock. No retry automatically.')
}else records=await startPair(round,clock)
console.log('Lock',explorer(round.packet.lock.signature),records.map(r=>[
  r.status,r.assetId,r.lockedAt,r.lockSlot,r.lockPrice,r.lockPublish,r.lockPostedSlot,r.t0]))
const final=await samplePair(round,records,clock,rows=>console.log('Paired progress',rows[0].status,rows[0].accepted,
  rows[0].published[rows[0].accepted-1],rows[0].actual[rows[0].accepted-1],rows.map(r=>r.score)))
round.records=final.records
persist()
round.ranking=rankPair(final.records,round.locks)
console.log('Scores and exact off-chain ranks',round.ranking)
round.commits??=await snapshotPair(round.slots,final.records)
persist()
for(let n=0;n<12;n++){
  await pause(500)
  const {records}=await inspectPair(slots,null,'finalized')
  if(records.every(r=>r.committed===1)){
    console.log('Finalized ER commits',round.commits.map(s=>explorer(s)))
    break
  }
}
