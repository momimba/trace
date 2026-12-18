// The signed wire format stores each relative prediction as stroke / center.
// Keep that exact rational through the mean. Only the displayed USD and bps
// values are rounded. The program truncates the final penalty in hundredths.
export const T0_FORMULA=3
export const ZERO_BPS=12
export const gradeFor=score=>score>=8500?'SNIPER':score>=7000?'CLEAN':score>=4500?'SHAKY':'REKT'

export function trajectory(r){
  if(r.formula!==2&&r.formula!==T0_FORMULA)throw Error('Unknown score formula')
  const rebased=r.formula===T0_FORMULA
  const count=Math.max(0,r.accepted-1)
  const center=rebased?BigInt(r.center):1n
  const t0=rebased?BigInt(r.actual[0]):1n
  const basis=rebased?center*t0:BigInt(r.lockPrice)
  const deltas=[],predictions=[]
  let sum=0n
  for(let i=1;i<=5;i++){
    const prediction=BigInt(r.stroke[4*i-1])*t0
    // Display only, nearest raw USD tick. Before T0 no USD prediction exists.
    predictions.push(rebased&&!r.accepted?undefined:Number((prediction+center/2n)/center))
    if(i>count)continue
    const diff=BigInt(r.actual[i])*center-prediction
    deltas.push(Number(diff*10_000n)/Number(basis))
    sum+=diff<0n?-diff:diff
  }
  const score=count?Math.max(0,10000-Number(sum*100_000_000n/(basis*BigInt(count*ZERO_BPS)))):65535
  const mean=count?Number(sum*10_000n)/Number(basis*BigInt(count)):undefined
  return {deltas,predictions,score,mean}
}
