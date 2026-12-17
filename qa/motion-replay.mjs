// Replay only measured browser and websocket *times*. There is no oracle
// data generation here or code path from this test to the deployed app.
import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {TraceCursor,historyTime} from '../build/test-motion.mjs'
const folder=process.argv[2]||'qa/trace-evidence/motion'
const {seen,frames,result}=JSON.parse(readFileSync(folder+'/hosted-live.json'))
assert.equal(result.viewport[0],390)
const stamps=seen.map(q=>q.at-seen[0].at)
const longest=Math.max(...stamps.slice(1).map((q,i)=>q-stamps[i]))
assert(stamps.length>12&&longest>0)
const output={observedGapMs:longest,measuredBrowserMaxPx:result.absDx.max,tests:[]}
// The measured 390px mobile canvas has 182 CSS px between NOW and +20s.
const px=182/20000
for(const hz of [0,30,60,90,120]){
  const cursor=new TraceCursor(0,0,0)
  let idx=0,last=0,previous=0,maxMs=0,maxIdle=0,old=0,idle=1000
  const times=hz?Array.from({length:Math.floor(stamps.at(-1)*hz/1000)},(_,i)=>i*1000/hz)
    :frames.map(t=>t.t-frames[0].t).filter(t=>t<=stamps.at(-1))
  for(const time of times){
    while(idx+1<stamps.length&&stamps[idx+1]<=time)idx++
    last=stamps[idx]
    const dt=time-old
    const confirmed=Math.min(5,Math.floor(last/4000))
    const at=cursor.advance(time,confirmed)
    const scroll=historyTime(idle,1000+time,1000+last,dt)
    assert(at>=previous&&at<=time&&at<=(confirmed+1)*4000)
    assert(at-previous<=4.501*dt&&scroll-idle<=4.501*dt)
    maxMs=Math.max(maxMs,at-previous)
    maxIdle=Math.max(maxIdle,scroll-idle)
    old=time;previous=at;idle=scroll
  }
  output.tests.push({hz:hz||'captured',frameCount:times.length,maxMs,maxPx:+(maxMs*px).toFixed(3),maxIdleMs:maxIdle})
}
console.log(JSON.stringify(output))
writeFileSync(folder+'/gap-replay.json',JSON.stringify(output,null,2)+'\n')
