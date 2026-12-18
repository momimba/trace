import {errorAt,meanBps} from './contract.mjs'

// The decisive checkpoint is the beginning of the winner's last uninterrupted
// lead. An early lead followed by a tie or reversal does not qualify.
export function compareCheckpoints({records}){
  const [a,b]=records
  const closer=d=>d===0n?null:d<0n?0:1
  let sum=0n
  const points=Array.from({length:5},(_,k)=>{
    const i=k+1,delta=errorAt(a,i)-errorAt(b,i)
    sum+=delta
    return {i,closest:closer(delta),leader:closer(sum),margin:meanBps(sum,a.actual[0],i)}
  })
  const winner=closer(sum)
  const decisive=winner===null?5:points.findLastIndex(p=>p.leader!==winner)+2
  // Skip ties on either side of the last real reversal. A player
  // reclaiming their own lead after a tie hasn't overtaken anyone.
  const lastBehind=winner===null?-1:points.findLastIndex(p=>p.leader!==null&&p.leader!==winner)
  const changed=lastBehind>=0
  const focus=changed?points.find(p=>p.i>lastBehind+1&&p.leader===winner).i:5
  return {points,decisive,focus,changed}
}

// At least one significant digit for a nonzero margin. Never label an
// exact non-tie as a zero-bps win.
export function marginText(value){
  if(value===0)return '0'
  if(value<.0001)return '<0.0001'
  return value.toFixed(value>=.1?1:Math.ceil(-Math.log10(value)))
}
