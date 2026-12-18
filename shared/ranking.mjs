// Inputs are exclusively program-validated TRACE records. Rank the original
// unrounded move by magnitude so a large drawdown breaks ties like a rally.
export const netMove=r=>(r.actual[5]-r.actual[0])*10000/r.actual[0]
export const byRecent=(a,b)=>b.record.t0-a.record.t0||b.slot.id-a.slot.id
export const byScore=(a,b)=>b.record.score-a.record.score||
  Math.abs(netMove(b.record))-Math.abs(netMove(a.record))||byRecent(a,b)
export function median(values){
  const sorted=values.filter(v=>Number.isInteger(v)&&v>0).sort((a,b)=>a-b)
  const half=Math.floor(sorted.length/2)
  if(sorted.length)return (sorted[half]+sorted[sorted.length-1-half])/2
}
// roundMs is ordered lock, T0, +4s, ... +20s. Ignore absent timings and
// count an in-flight browser measurement only once when its commit arrives.
export function rollingER(recent,current){
  const times=[]
  const append=ms=>{
    for(let i=ms.length-1;i>=0&&times.length<21;i--){
      if(Number.isInteger(ms[i])&&ms[i]>0)times.push(ms[i])
    }
  }
  if(current)append(current.ms)
  for(const {record} of recent){
    if(times.length===21)break
    if(record.id!==current?.id)append(record.roundMs)
  }
  return {ms:median(times),count:times.length}
}
export function summarize(rows){
  const scored=rows.filter(({record:r})=>r.status==='SCORED')
  const complete=scored.length+rows.filter(({record:r})=>r.status==='VOID').length
  const times=scored.flatMap(({record:r})=>[...r.roundMs,...r.transferMs]).filter(Boolean)
  const top=[...scored].sort(byScore)
  return {top,recent:scored.sort(byRecent),complete,rate:complete?100*top.length/complete:undefined,
    latency:median(times),measurements:times.length}
}
export function award(rows,record){
  const prior=rows.filter(v=>v.record.id!==record.id&&v.record.status==='SCORED')
  const better=prior.filter(row=>byScore(row,{record,slot:{id:record.id}})<0)
  if(better.length<10)return 'TOP 10 SNIPER'
  const own=prior.filter(v=>v.record.creator===record.creator)
  if(own.length&&own.every(v=>v.record.score<record.score))return 'NEW BEST'
  return ''
}
