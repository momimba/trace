import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {SPAN,VIEW,bps,relative,spline,predictionPath,soften,deviation,offset} from '../build/test-plot.mjs'

const record=JSON.parse(readFileSync('phase1/evidence/probe-1.json')).events.find(e=>e.type==='tick5').result

test('TRACE has a single T0 even when the real first oracle price moved since lock',()=>{
  const before=structuredClone(record)
  assert.notEqual(record.actual[0],record.center)
  const {predicted,actual,origin}=relative(record)
  assert.equal(origin,record.actual[0])
  assert.equal(actual[0],0)
  assert.equal(predicted[0],0)
  assert.equal(predicted.length,21)
  assert.deepEqual(predicted.slice(1),record.stroke.map(p=>bps(p,record.center)))
  assert.deepEqual(actual,record.actual.map(p=>bps(p,record.actual[0])))
  for(let accepted=0;accepted<=6;accepted++){
    const partial=relative({...record,accepted})
    assert.deepEqual(partial.actual,actual.slice(0,accepted))
    assert.deepEqual(partial.predicted,predicted)
  }
  assert.equal(SPAN,12)
  assert.equal(VIEW,13.5)
  assert.deepEqual(record,before)
})

test('the spline preserves the original 20 knots, stays in each interval and keeps room at the edges',()=>{
  const {predicted}=relative(record)
  for(const ys of [predicted,[-SPAN,SPAN,SPAN,1,-11,0,SPAN,-SPAN]]){
    const points=ys.map((y,i)=>[i*40,y])
    const line=spline(points)
    for(const [x,y] of points)assert.deepEqual(line.find(p=>p[0]===x),[x,y])
    for(const [x,y] of line){
      const i=Math.min(Math.floor(x/40),ys.length-2)
      assert(y>=Math.min(ys[i],ys[i+1])-1e-10&&y<=Math.max(ys[i],ys[i+1])+1e-10)
      assert(Math.abs(y)<VIEW)
    }
  }
})

test('screen smoothing cannot shift pinned oracle coordinates or the final head',()=>{
  const input=[[0,0],[1,0],[2,0],[3,15],[3,17],[4,20],[5,20],[6,25]]
  const output=soften(input,[[0,0],[3,17]],3.5)
  assert.deepEqual(output[0],[0,0])
  assert.deepEqual(output.filter(p=>p[0]===3),[[3,17]])
  assert.deepEqual(output.at(-1),[6,25])
  assert(output[2][1]>0&&output[2][1]<17)
  assert.equal(offset(-.008,1),'0.0')
  assert.equal(offset(-1.22,1),'-1.2')
})

test('sharp turns on #0077 and #0106 ease between exact scored coordinates without overshoot',()=>{
  // Rounded bps from the reference cards. The on-chain prices remain integers.
  for(const ys of [
    [0,.709,2.996,4.621,5.865,7.018,7.656,6.413,2.218,.492,-.204,-.538,-.368,8.479,7.12,5.771,4.309,2.579,.819,-.873,-1.771],
    [0,-1.659,-3.427,-5.342,-7.414,-9.661,-11.889,...Array(12).fill(-12),12,12]
  ]){
    const points=ys.map((y,i)=>[94+i*46.5,836-y*198/VIEW])
    const before=structuredClone(points)
    const line=predictionPath(points,.8)
    assert.deepEqual(before,points)
    const knots=points.map(([x])=>line.find(p=>p[0]===x))
    for(let i=0;i<=20;i+=4)assert.deepEqual(knots[i],points[i])
    const steepest=pts=>Math.max(...pts.slice(1).map(([,y],i)=>Math.abs(y-pts[i][1])))
    assert(steepest(knots)<steepest(points)*.85)
    for(const [x,y] of line){
      const i=Math.min(19,Math.floor((x-94)/46.5))
      assert(y>=Math.min(knots[i][1],knots[i+1][1])-1e-8)
      assert(y<=Math.max(knots[i][1],knots[i+1][1])+1e-8)
    }
    for(let i=1;i<21;i++)assert.deepEqual(predictionPath(points.slice(0,i)).at(-1),points[i-1])
  }
})

test('one continuous area follows the data cutoff and changes color inside each checkpoint',()=>{
  const stops=[],path=[],fills=[]
  const ctx={
    createLinearGradient:(left,_,right)=>{
      assert.equal(left,0)
      assert.equal(right,150)
      return {addColorStop:(at,col)=>stops.push([at,col])}
    },
    beginPath(){},closePath(){},moveTo:(x,y)=>path.push([x,y]),lineTo:(x,y)=>path.push([x,y]),
    fill:rule=>fills.push(rule)
  }
  deviation(ctx,[[0,0],[100,10],[200,0]],[[0,0],[100,0],[150,0]],1)
  assert.deepEqual(fills,['evenodd'])
  assert(path.every(([x])=>x<=150))
  assert(stops.length>=75)
  assert.equal(stops[0][0],0)
  assert.equal(stops.at(-1)[0],1)
  for(const color of ['30,229,157','255,176,60','255,56,92'])assert(stops.some(([,c])=>c.includes(color)))
  assert(new Set(stops.map(([,c])=>c)).size>24)
})
