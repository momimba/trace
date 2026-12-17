import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {PublicKey} from '@solana/web3.js'
import {CLOCK, ORACLE, REGIONS, erUrl, rawData, rpc, delay} from '../scripts/rpc.mjs'
const source='https://raw.githubusercontent.com/magicblock-labs/real-time-pricing-oracle/main/pyth_lazer_list.json'
const directory=process.argv[2]?JSON.parse(readFileSync(process.argv[2])):await (await fetch(source)).json()
const feeds=['SOL','BTC','ETH','HYPE','BONK','WIF'].flatMap(ticker=>{
  const entry=directory.find(r=>r.symbol==='Crypto.'+ticker+'/USD')
  if(!entry)return []
  const {pyth_lazer_id:id,exponent}=entry
  const [key]=PublicKey.findProgramAddressSync(['price_feed','pyth-lazer',String(id)].map(x=>Buffer.from(x)),ORACLE)
  return {ticker,id,exponent,pda:key.toBase58()}
})
const url=erUrl('eu'),{identity}=await rpc(url,'getIdentity')
if(identity!==REGIONS.eu)throw Error('Incorrect devnet ER')
console.log(feeds)
const rows=[],errors=[],start=Date.now()
const num=(b,at)=>Number(b.readBigInt64LE(at))
do{
  const sent=Date.now()
  try{
    const {value,context}=await rpc(url,'getMultipleAccounts',[[...feeds.map(f=>f.pda),CLOCK],{encoding:'base64',commitment:'processed'}],2800)
    const received=Date.now(),clockData=rawData(value.pop()),clock=num(clockData,32),slot=num(clockData,0)
    const points=value.map((info,i)=>{
      if(!info)return null
      const b=rawData(info)
      if(info.owner!==ORACLE.toBase58()||b.length!==134||b.subarray(0,8).toString('hex')!=='eaa10e24acef0fe8'||b[40]!==1||!b.subarray(41,73).equals(new PublicKey(feeds[i].pda).toBuffer()))return {invalid:true,raw:info.data[0]}
      return {raw:info.data[0],price:num(b,73),publish:num(b,93),posted:num(b,125)}
    })
    rows.push({sent,received,clock,slot,rpcSlot:context.slot,points})
    if(rows.length%16===1)console.log(clock,points.map(p=>p?.price?[p.publish-clock,p.price]:p))
  }catch(e){errors.push({sent,reason:e.message})}
  await delay(Math.max(10,205-(Date.now()-sent)))
}while(Date.now()-start<30000)
const summary=feeds.map(({ticker},i)=>{
  const obs=rows.flatMap(({clock,slot,received,points})=>points[i]?.price>0?[{clock,slot,received,...points[i]}]:[])
  const updates=obs.filter((s,j)=>!j||s.posted>obs[j-1].posted)
  const pubs=updates.filter((s,j)=>!j||s.publish>updates[j-1].publish)
  const gaps=pubs.slice(1).map((s,j)=>s.publish-pubs[j].publish)
  const valid=s=>s.posted<=s.slot&&Math.abs(s.clock-s.publish)<=1
  const windows=pubs.flatMap(s=>{const t=pubs.find(t=>t.publish===s.publish+20)
    return t?[{from:s.publish,to:t.publish,start:s.price,end:t.price,bps:(t.price-s.price)*10000/s.price}]:[]})
  const locks=Array.from(new Set(obs.filter(s=>s.clock<=rows.at(-1).clock-23).map(s=>s.clock)))
  const checks=locks.map(lock=>{
    let prev=obs.find(s=>s.clock===lock&&valid(s))
    const targets=[]
    for(let k=0;k<=5&&prev;k++){
      const target=lock+2+4*k
      prev=obs.find(s=>s.clock>=target&&valid(s)&&Math.abs(s.publish-target)<=1&&s.publish>prev.publish&&s.posted>prev.posted)
      if(prev)targets.push([target,prev.clock,prev.publish,prev.posted])
    }
    return {lock,targets}
  })
  const passed=checks.filter(c=>c.targets.length===6).length
  return {ticker,observed:obs.length,updates:updates.length,pubs:pubs.length,maxPubGap:gaps.length?Math.max(...gaps):null,valid:obs.filter(valid).length,first:windows[0],passed,tested:checks.length,live:checks.length>=3&&passed===checks.length&&windows.length>0&&obs.length===rows.length&&Math.max(...gaps)<=1,checks,windows}
})
console.table(summary.map(({checks,windows,...s})=>({...s,first:s.first?.bps})))
// Preserve the original before-build trace when running the check again.
mkdirSync('build',{recursive:true})
writeFileSync(process.argv[3]||'build/feeds.json',JSON.stringify({source,oracle:ORACLE.toBase58(),url,identity,start,stop:Date.now(),feeds,summary,rows,errors},null,2)+'\n')
