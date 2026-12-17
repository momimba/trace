import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Drift,TraceCursor,historyTime,reveal,scatter} from '../build/test-motion.mjs'

// Pure screen geometry tests. These operate on pixels and frame times only.
test('Clear starts each particle on the old line with bounded work, including vertical drags',()=>{
  assert.deepEqual(scatter([]),[])
  assert.deepEqual(scatter([[1,2],[1,2]]),[])
  const path=[[0,0],[90,0],[90,90],[90,90],[100,100]]
  const before=structuredClone(path)
  const dust=scatter(path)
  assert.deepEqual(path,before)
  assert(dust.length>40)
  assert(dust.every(p=>p.y===0||p.x===90||p.x===p.y))
  assert(Math.abs(dust.filter(p=>p.x<90).length-dust.filter(p=>p.x===90).length)<=1)
  assert(dust.every(p=>p.size<3&&Math.abs(p.dx)<=14&&Math.abs(p.dy)<=24))
  assert(scatter([[0,0],[0,9000]]).length<=161)
})

test('a visual stroke cannot reveal past the last available screen vertex',()=>{
  const past=[[7,26],[80,40],[125,16],[148,10]]
  for(const [x,length,last] of [[5,0,undefined],[7,1,[7,26]],[80,2,[80,40]],[95,3,[95,32]],[180,4,[148,10]]]){
    const pixels=structuredClone(past)
    reveal(pixels,x)
    assert.equal(pixels.length,length)
    assert.deepEqual(pixels.at(-1),last)
    assert(pixels.every(([u])=>u<=x))
  }
  const simultaneous=[[1,0],[1,1],[9,0]]
  reveal(simultaneous,1)
  assert.deepEqual(simultaneous,[[1,0],[1,1]])
})
test('locked T0 gates each checkpoint independently of oracle cadence and wall clock skew',()=>{
  const t0=1880000000
  for(const skew of [-15200,-830,0,2950,650000]){
    for(const hz of [30,60,90,120]){
      const dt=1000/hz,lockedAt=1111
      const deviceAtLock=t0*1000-1400+skew
      const cursor=new TraceCursor(t0,deviceAtLock-skew,lockedAt)
      const origin=lockedAt+1400
      assert.equal(cursor.now(origin),t0*1000)
      let previous=0,done=0
      for(let frame=-hz;frame<=hz*22;frame++){
        const ms=frame*1000/hz
        const update=done<5&&ms>=(done+1)*4000+765
        if(update)done++
        const at=cursor.advance(origin+ms,done)
        assert(at>=previous&&at<=20000&&at<=(done+1)*4000)
        if(update)assert.equal(at,done*4000,'first confirmation frame')
        if(ms>=(done+1)*4000)assert.equal(at,(done+1)*4000,'overshot a pending checkpoint')
        if(ms>=0&&ms<20000&&(ms%4000>2000||!done)&&ms<(done+1)*4000)
          assert(Math.abs(at-ms)<.001,'cumulative delay')
        assert(at-previous<=dt*2.51)
        previous=at
      }
      assert.equal(previous,20000)
    }
  }
})
test('pan easing never overshoots, settles at the same speed at 60 and 120Hz, and resets after sleep',()=>{
  const estimate=hz=>{
    let value=74
    const easing=new Drift()
    for(let i=0;i<hz/10;i++){
      const n=easing.step(i===0?74:0,1000/hz)
      assert(n>=0&&n<value)
      value=n
    }
    assert.equal(easing.step(0,440),0)
    return value
  }
  assert(Math.abs(estimate(60)-estimate(120))<.0001)
})
test('a late receipt, tab resume or early confirmation cannot skip or rewind contact',()=>{
  const cursor=new TraceCursor(10,10000,0)
  assert.equal(cursor.advance(4100,0),4000)
  assert.equal(cursor.advance(5779,0),4000)
  assert.equal(cursor.advance(5779,1),4000)
  assert.equal(cursor.advance(8000,1),8000)
  assert.equal(cursor.advance(8050,2),8000)
  assert.equal(cursor.advance(11950,3),12000)
  assert.equal(cursor.advance(11990,3),12000)
  assert.equal(cursor.advance(16600,3),16000)
  assert.equal(cursor.advance(20300,5),20000)
  const restored=new TraceCursor(10,26500,500,4)
  assert.equal(restored.advance(500,4),16500)
})
test('idle history stops on an outage, recovers smoothly and resets on tab resume',()=>{
  for(const hz of [30,60,90,120]){
    let at=1000
    const dt=1000/hz
    for(let i=1;i<=5*hz;i++){
      const wall=1000+dt*i
      const quote=wall<3630?1000:wall
      const next=historyTime(at,wall,quote,dt)
      assert(next>=at&&next<=quote+1200&&next-at<=dt*4.501)
      at=next
    }
    assert(Math.abs(at-6000)<.1)
    assert.equal(historyTime(at,12000,12000,800),12000)
  }
})
