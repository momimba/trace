// Verify all registered devnet accounts, including legacy SOL rounds.
// The signed receipt verifier covers individual transactions separately.
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {ACTIVE_POOL,ER,POOL,decode,fmt,rpc,pause} from '../shared/protocol.mjs'
import {summarize} from '../shared/ranking.mjs'
import {REGIONS} from '../scripts/rpc.mjs'

async function query(method,params=[]){
  for(let n=0;;n++){
    try{return await rpc(method,params,10000)}
    catch(error){if(n>=2)throw error;await pause(400*(n+1))}
  }
}
async function capture(){
  const {identity}=await query('getIdentity')
  assert.equal(identity,REGIONS.eu)
  const batches=[]
  for(let offset=0;offset<POOL.length;offset+=75){
    const accounts=POOL.slice(offset,offset+75).map(s=>s.address)
    const {value,context}=await query('getMultipleAccounts',[accounts,fmt])
    assert.equal(value.length,accounts.length)
    batches.push({slot:context.slot,accounts:accounts.map((address,i)=>({
      address,owner:value[i].owner,data:value[i].data
    }))})
  }
  return {created:new Date().toISOString(),url:ER,identity,batches}
}
const live=process.argv.includes('--live')
const snapshot=live?await capture():JSON.parse(readFileSync('qa/finish-evidence/standings.json'))
assert.equal(snapshot.url,ER)
assert.equal(snapshot.identity,REGIONS.eu)
const raw=snapshot.batches.flatMap(b=>b.accounts)
// The archived standings capture covers the first 224 serials. All new
// delegations are verified against the complete registry in live mode.
const expected=live?POOL:POOL.slice(0,224)
assert.deepEqual(raw.map(account=>account.address),expected.map(s=>s.address))
assert.equal(new Set(raw.map(row=>row.address)).size,expected.length)
const parsed=raw.map((account,i)=>({slot:POOL[i],record:decode(account,POOL[i].id)}))
const {top,recent,complete,rate,latency,measurements}=summarize(parsed)
const times=[],scores=[]
let settled=0,available=0
for(const [i,account] of raw.entries()){
  const b=Buffer.from(account.data[0],'base64')
  const word=offset=>Number(b.readBigUInt64LE(offset))
  const id=word(8),stage=word(128)
  assert.equal(id,POOL[i].id)
  if(stage===0&&ACTIVE_POOL.some(s=>s.id===id))available++
  if(stage===2||stage===3)settled++
  if(stage!==2)continue
  const t0=word(192),first=word(392),last=word(432)
  const rebased=word(144)===3
  const center=rebased?BigInt(word(120)):1n
  const anchor=rebased?BigInt(first):1n
  let error=0n
  for(let n=1;n<=5;n++){
    const difference=BigInt(word(232+8*(4*n-1)))*anchor-BigInt(word(392+8*n))*center
    error+=difference<0n?-difference:difference
  }
  const penalty=100000000n*error/(5n*12n*center*BigInt(rebased?first:word(200)))
  const score=Math.max(0,10000-Number(penalty))
  assert.equal(score,word(160))
  scores.push({id,t0,score,change:BigInt(Math.abs(last-first)),base:BigInt(first)})
  if(b.length===800)for(const [offset,n] of [[648,7],[736,8]]){
    for(let k=0;k<n;k++){
      const ms=word(offset+k*8)
      if(ms)times.push(ms)
    }
  }
}
times.sort((a,b)=>a-b)
const byTime=(a,b)=>b.t0-a.t0||b.id-a.id
// Cross multiplication orders the exact net move before any UI rounding.
const byAccuracy=(a,b)=>b.score-a.score||Number(b.change*a.base-a.change*b.base)||byTime(a,b)
const ordered=(data,compare)=>data.toSorted(compare).map(s=>s.id)
const recentIds=ordered(scores,byTime),topIds=ordered(scores,byAccuracy)
assert.deepEqual(recent.map(s=>s.slot.id),recentIds)
assert.deepEqual(top.map(s=>s.slot.id),topIds)
assert.equal(settled,complete)
assert.equal(rate,settled?100*scores.length/settled:undefined)
assert.equal(times.length,measurements)
assert.equal(latency,times.length?(times[Math.floor((times.length-1)/2)]+times[Math.floor(times.length/2)])/2:undefined)
const report={created:snapshot.created,accounts:raw.length,available,settled,minted:scores.length,rate,
  measurements,medianMs:latency,top:top[0]?.record.score/100,topIds:topIds.slice(0,10),recentIds:recentIds.slice(0,10)}
if(live){
  mkdirSync('build',{recursive:true})
  writeFileSync('build/standings.json',JSON.stringify(snapshot,null,2)+'\n')
}else{
  for(const engine of ['chromium','webkit']){
    const checks=JSON.parse(readFileSync('qa/finish-evidence/'+engine+'.json'))
    assert.equal(checks.length,5)
    for(const result of checks){
      assert.equal(result.pass,true)
      assert.deepEqual(result.errors,[])
      assert.deepEqual(result.topSnipers.rows.map(row=>Number(row[0])),report.topIds)
      assert.deepEqual(result.recentRelics.rows.map(row=>Number(row[0])),report.recentIds)
      const shown=[report.minted,report.rate.toFixed(2)+'%',report.medianMs+' ms',report.top.toFixed(2)+'%']
      shown.forEach((value,k)=>assert(result.kpis[k].includes(value)))
    }
  }
}
console.log(JSON.stringify(report,null,2))
