import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import recorded from '../qa/duel-evidence/guest-3-receipt.json' with {type:'json'}
import rc from '../qa/duel-evidence/rc-receipt.json' with {type:'json'}

const {outputFiles}=await build({entryPoints:['web/duel-motion.ts'],write:false,format:'esm',bundle:true})
const {MarketTrail,Impacts,revealProgress,revealDuration}=await import('data:text/javascript;base64,'+
  Buffer.from(outputFiles[0].contents).toString('base64'))

const card=await build({entryPoints:['web/duel-card.ts'],format:'esm',write:false,bundle:true,loader:{'.svg':'base64'}})
const {outcome,cardProof}=await import('data:text/javascript;base64,'+
  Buffer.from(card.outputFiles[0].contents).toString('base64'))

test('one card template labels exact draws and never rounds a narrow victory into a draw',()=>{
  assert.deepEqual(outcome(null,0,0),{accent:'#FFFFFF',stamp:'DEAD HEAT',title:'EXACT DRAW'})
  assert.equal(outcome(0,0,.000001).title,'WON BY <0.0001 BPS')
  assert.equal(outcome(1,0,rc.ranking.margin).stamp,'OUTPLAYED')
  assert.equal(outcome(1,1,rc.ranking.margin).stamp,'VICTORY')
})

test('sharing waits for both snapshots and points only to the selected player’s public devnet proof',()=>{
  const snapshots=rc.receipts.map(r=>r.snapshot.transaction.signatures[0])
  const result={records:rc.records,slots:rc.slots,receipts:{snapshots,complete:true}}
  for(const seat of [0,1]){
    const m={phase:'result',seat,result}
    assert.equal(cardProof(m),'https://explorer.solana.com/address/'+rc.slots[seat].address+'?cluster=devnet')
    assert.equal(cardProof({...m,phase:'live'}),undefined)
    for(const receipts of [{snapshots},{complete:true,snapshots:snapshots.slice(1)}])
      assert.equal(cardProof({...m,result:{...result,receipts}}),undefined)
  }
})

test('650 ms rival sweep is monotone, visits all five markers, and has one finish',()=>{
  assert.equal(revealDuration,650)
  assert.equal(revealProgress(-1),0)
  assert.equal(revealProgress(0),0)
  const lit=new Set()
  let prev=0
  for(let t=0;t<=650;t+=5){
    const value=revealProgress(t)
    assert(value>=prev&&value<=1)
    if(t<650)assert(value<1)
    lit.add(Math.floor(value*5))
    prev=value
  }
  assert.equal(prev,1)
  assert.equal(revealProgress(651),1)
  assert.deepEqual([...lit],[0,1,2,3,4,5])
})

test('verified prefix alone advances checkpoint effects, without re-firing on reconnect or confirmation',()=>{
  const seen=new Impacts()
  assert.deepEqual([0,1,1,2,2,3,4,5,6,6].map(n=>seen.advance(n)),[[],[],[],[1],[],[2],[3],[4],[5],[]])
  const reload=new Impacts()
  assert.deepEqual(reload.advance(3),[])
  assert.deepEqual(reload.advance(2),[])
  assert.deepEqual(reload.advance(5),[3,4])
  assert.deepEqual(new Impacts().advance(6),[])
})

test('market easing stays within the received range, stops on silence and cannot displace an official observation',()=>{
  const {t0,actual}=recorded.records[0],base=actual[0]
  const trail=new MarketTrail()
  const ticks=[],pins=[[0,0]],x=t=>t*50,y=b=>b*10
  const frame=(ms,motion=true)=>trail.frame(ticks,pins,t0,base,1024,500,ms,motion,x,y)
  const xy=(t,p)=>[x(t),y((p-base)/base*10000)]
  assert.deepEqual(frame(1),[[0,0]])
  ticks.push(Object.freeze({price:actual[1],time:t0*1000+500,slot:1}))
  const tip=frame(17).at(-1)
  assert(tip[0]>0&&tip[0]<25)
  let last=tip[0]
  for(let ms=33;ms<=1500;ms+=16){
    const p=frame(ms).at(-1)
    assert(p[0]>=last&&p[0]<=25)
    last=p[0]
  }
  assert.equal(last,25)
  assert.deepEqual(frame(3000).at(-1),xy(.5,actual[1]))
  ticks.push(Object.freeze({price:actual[3],time:t0*1000+4000,slot:2}))
  pins.push(xy(4,actual[1]))
  assert.deepEqual(frame(3016).at(-1),pins[1])
  ticks.push(Object.freeze({price:actual[4],time:t0*1000+5000,slot:3}))
  const line=frame(3032,false)
  assert.deepEqual(line.at(-1),xy(5,actual[4]))
  assert.deepEqual(line.find(([x])=>x===200),pins[1])
  assert.equal(ticks.length,3)
  assert.equal(pins.length,2)
})
