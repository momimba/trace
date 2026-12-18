import test from 'node:test'
import assert from 'node:assert/strict'
import {ER,POOL,decode,from64,to64} from '../shared/protocol.mjs'
import {gradeFor,trajectory} from '../shared/scoring.mjs'
import {offset,relative,VIEW} from '../build/test-plot.mjs'
import capture from './t0-accounts.json' with {type:'json'}
import receipts from '../qa/t0-evidence/receipts/verified.json' with {type:'json'}
import measurements from '../qa/t0-evidence/measurements.json' with {type:'json'}

const expected=[
  {id:187,legacy:2913,scores:[9033,9048,8471,8266,8339]},
  {id:189,legacy:5161,scores:[6185,7009,7282,6816,6451]}
]
test('live #0192 signed progress, painted pills, Result and PNG agree at every checkpoint',()=>{
  const {live}=measurements
  const {slot,er,base}=receipts.entries[0]
  assert.equal(live.id,slot.id)
  assert.equal(live.signMessage,1)
  assert.equal(live.signTransaction,0)
  assert(live.approvalMs>=3000)
  assert.equal(live.erFinalRead[0],slot.address)
  assert(live.erFinalRead[1]<live.resultAt)
  assert.equal(live.erFinalRead[2],200)
  assert.deepEqual(er.value.data,base.value[0].data)
  const r=decode(er.value,192)
  assert.equal(r.formula,3)
  assert.equal(r.score,8690)
  assert.notEqual(r.center,r.actual[0])
  assert.notEqual(r.lockPrice,r.actual[0])
  assert.deepEqual(r.published,r.actual.map((_,i)=>r.t0+4*i))
  const {predicted,actual}=relative(r)
  const {top,bottom,white}=live.liveCanvas
  let total=0
  for(let i=1;i<=5;i++){
    const delta=actual[i]-predicted[i*4]
    const label=live.motion.pills[i-1]
    assert.equal(label,offset(delta,4)+' bps')
    total+=Math.abs(parseFloat(label))
    const progress=trajectory({...r,accepted:i+1}).score
    assert.equal(live.verifiedLabels[i-1],(progress/100).toFixed(2)+'%')
    // Recorded Canvas 2D calls at 390×844 and on the 1200×1500 export.
    const near=(a,b)=>assert(Math.abs(a-b)<1e-8)
    near(white[i-1][0],136+i*181/5)
    near(white[i-1][1],(top+bottom)/2-actual[i]*(bottom-top)/(2*VIEW))
    const [lime,oracle]=live.png.points.slice(2*i-2,2*i)
    assert.equal(lime[0],94+i*186)
    assert.equal(oracle[0],lime[0])
    near(lime[1],836-predicted[i*4]*198/VIEW)
    near(oracle[1],836-actual[i]*198/VIEW)
  }
  assert.equal(10000-Math.floor(total*1e4/60),r.score)
  assert.equal(live.displayed,(r.score/100).toFixed(2)+'%')
  assert.equal(live.grade,r.grade)
  assert(live.png.labels.includes(live.displayed.slice(0,-1))&&live.png.labels.includes(r.grade))
  assert(live.reveal.every(([,value,visibility])=>visibility==='hidden'||value===live.displayed))
})

for(const [index,account] of capture.records.entries()){
  const {id,legacy,scores}=expected[index]
  test('Relic #'+id+' keeps its historical score and rebases all five checkpoints under v3',()=>{
    assert.equal(capture.url,ER)
    assert.equal(account.address,POOL[id-1].address)
    const r=decode(account,id)
    assert.equal(r.formula,2)
    assert.equal(trajectory(r).score,legacy)
    assert.equal(r.score,legacy)
    const draw=structuredClone(r.stroke)
    for(let n=0;n<=5;n++){
      const current={...r,formula:3,accepted:n+1}
      const {score,deltas,mean,predictions}=trajectory(current)
      const {predicted,actual}=relative(current)
      assert.equal(score,n?scores[n-1]:65535)
      assert.equal(deltas.length,n)
      let total=0
      for(let i=1;i<=n;i++){
        const distance=actual[i]-predicted[i*4]
        assert(Math.abs(deltas[i-1]-distance)<1e-10)
        assert.equal(predictions[i-1],Math.round(r.actual[0]*(1+predicted[i*4]/1e4)))
        total+=Math.abs(distance)
      }
      if(n){
        assert(Math.abs(mean-total/n)<1e-10)
        assert.equal(score,Math.max(0,10000-Math.floor(total*1e4/(n*12))))
      }
    }
    assert.deepEqual(r.stroke,draw)
    assert(trajectory({...r,formula:3,accepted:0}).predictions.every(p=>p===undefined))
    assert.equal(trajectory({...r,formula:3,lockPrice:r.center}).score,scores[4])
  })

  test('Relic #'+id+' rejects a stale score, corrupt progress, and unknown formula versions',()=>{
    // Test only the decoder. Never broadcast these deliberately altered bytes.
    const b=Buffer.from(from64(account.data[0]))
    const put=(offset,value)=>b.writeBigUInt64LE(BigInt(value),offset)
    const inspect=()=>decode({...account,data:[to64(b)]},id)
    put(144,3)
    assert.throws(inspect,/Invalid ER score/)
    put(160,scores[4]);put(168,id===187?3:2)
    assert.equal(inspect().grade,gradeFor(scores[4]))
    put(128,1);put(136,3);put(168,0)
    assert.throws(inspect,/Invalid ER score/)
    put(160,scores[1])
    assert.equal(inspect().score,scores[1])
    put(144,4)
    assert.throws(inspect)
  })
}
