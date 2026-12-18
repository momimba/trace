import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import recorded from '../qa/duel-evidence/guest-3-receipt.json' with {type:'json'}
import rc from '../qa/duel-evidence/rc-receipt.json' with {type:'json'}
import quotes from './eu-v3.json' with {type:'json'}
import {point} from '../shared/protocol.mjs'
import {bpsText,deltaText,rawUSD,usdText} from '../shared/display.mjs'

const {outputFiles}=await build({entryPoints:['web/duel-motion.ts'],write:false,format:'esm',bundle:true})
const {MarketTrail,Impacts,revealProgress,revealDuration}=await import('data:text/javascript;base64,'+
  Buffer.from(outputFiles[0].contents).toString('base64'))

const card=await build({entryPoints:['web/duel-card.ts'],format:'esm',write:false,bundle:true,loader:{'.svg':'base64'}})
const {outcome,cardProof}=await import('data:text/javascript;base64,'+
  Buffer.from(card.outputFiles[0].contents).toString('base64'))

test('player labels retain tiny signed deltas and leave all eight raw digits available',()=>{
  assert.equal(usdText(5790512345,6),'57.9051')
  assert.equal(usdText(5790519999,110),'57.9052')
  assert.equal(usdText(8765432109123,1),'87654.32')
  assert.equal(usdText(245600000001,2),'2456.00')
  assert.equal(rawUSD(8765432109123),'87654.32109123')
  assert.equal(rawUSD(245600000001),'2456.00000001')
  assert.equal(deltaText(-.004),'-<0.01')
  assert.equal(deltaText(.000001),'+<0.01')
  assert.equal(deltaText(-0),'0.00')
  assert.equal(deltaText(1.235),'+1.24')
  assert.equal(deltaText(-1.235),'-1.24')
  assert.equal(bpsText(-.004),'<0.01')
})

test('proof summary distinguishes exact zero from positive errors under 0.005 bps without touching the result',async()=>{
  const proof=await build({entryPoints:['web/duel-proof.ts'],format:'esm',write:false,bundle:true,loader:{'.svg':'base64'}})
  const {proofBps}=await import('data:text/javascript;base64,'+
    Buffer.from(proof.outputFiles[0].contents).toString('base64'))
  assert.equal(proofBps(0),'0.00 bps')
  assert.equal(proofBps(-0),'0.00 bps')
  assert.equal(proofBps(Number.EPSILON),'<0.01 bps')
  assert.equal(proofBps(-.004999),'<0.01 bps')
  assert.equal(proofBps(.005),'0.01 bps')
  assert.equal(proofBps(rc.ranking.players[0].deltas[1]),'<0.01 bps')
  assert.equal(proofBps(rc.ranking.margin),'5.02 bps')
})

test('one card template labels exact draws and never rounds a narrow victory into a draw',()=>{
  const draw=outcome(null,0,0)
  assert.equal(draw.title,'Draw')
  assert.equal(draw.margin,'')
  assert.match(draw.description,/We drew/)
  assert.equal(outcome(0,0,.000001).margin,'<0.01 bps')
  for(const seat of [0,1]){
    const result=outcome(1,seat,rc.ranking.margin)
    assert.equal(result.title,seat?'You won':'You lost')
    assert(result.description.includes(seat?'I won':'I lost'))
    assert(result.description.includes(result.margin))
  }
})

test('sharing waits for both snapshots and points only to the selected player’s public devnet proof',()=>{
  const sig=tx=>tx.transaction.signatures[0]
  const snapshots=rc.receipts.map(r=>sig(r.snapshot))
  const refs={lock:sig(rc.txs[0]),samples:rc.txs.slice(1).map(sig),
    commits:rc.receipts.map(r=>sig(r.commit)),snapshots,complete:true}
  const result={records:rc.records,slots:rc.slots,receipts:refs}
  for(const seat of [0,1]){
    const m={phase:'result',seat,result,receiptsVerified:true}
    assert.equal(cardProof(m),'https://explorer.solana.com/address/'+rc.slots[seat].address+'?cluster=devnet')
    assert.equal(cardProof({...m,phase:'live'}),undefined)
    assert.equal(cardProof({...m,receiptsVerified:false}),undefined)
    for(const receipts of [{...refs,complete:false},{...refs,snapshots:snapshots.slice(1)},
      {...refs,commits:[]},{...refs,samples:refs.samples.slice(1)},{...refs,snapshots:[snapshots[0],snapshots[0]]},
      {...refs,snapshots:['invalid',snapshots[1]]}])
      assert.equal(cardProof({...m,result:{...result,receipts}}),undefined)
  }
})

test('650 ms rival sweep is monotone, visits all five markers, and has one finish',()=>{
  assert.equal(revealDuration,650)
  assert.equal(revealProgress(-1),0)
  assert.equal(revealProgress(0),0)
  assert(revealProgress(150)<.35&&revealProgress(400)<.8)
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

test('a relayed SOL quote must be genuine, fresh and newer than the last slot',async()=>{
  const code=await build({entryPoints:['web/duel-feed.ts'],format:'esm',write:false,bundle:true})
  const {DuelFeed}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].contents).toString('base64'))
  const account=(row,k=0)=>({owner:quotes.owner,data:[quotes.rows[row].feeds[k],'base64']})
  let time=point(account(0)).publish*1000
  const feed=new DuelFeed(()=>time)
  feed.observe(account(0,1))
  feed.observe({...account(0),owner:'wrong'})
  assert.equal(feed.quote,undefined)
  for(const i of [0,0,1,0,1]){
    time=Math.max(time,point(account(i)).publish*1000)
    feed.observe(account(i))
  }
  assert.equal(feed.history.length,2)
  assert.deepEqual(feed.quote,{...point(account(1)),time})
  time=point(account(2)).publish*1000+7000
  feed.observe(account(2))
  assert.equal(feed.quote,undefined)
  assert.equal(feed.history.length,2)
})

test('a post-T0 quote can paint before the paired observation without inventing a T0 pin',()=>{
  const trail=new MarketTrail(),ticks=[],start=1000
  const add=(ms,publish,price)=>ticks.push(Object.freeze({price,publish,time:start*1000+ms}))
  const frame=(ms,base,pins=[])=>trail.frame(ticks,pins,start,base,400,ms,true,t=>t*64,v=>v*10,ms,true)
  add(-100,start-1,98)
  add(20,start-1,99)
  assert.deepEqual(frame(80),[])
  add(125,start,100)
  const path=frame(156)
  assert.deepEqual(path[0],[8,0])
  assert.deepEqual(path.at(-1),[.156*64,0])
  const pins=Object.freeze([Object.freeze([0,0])])
  const official=frame(235,101,pins)
  assert.deepEqual(official[0],[0,0])
  assert.deepEqual(official.at(-1),[.235*64,(100-101)/101*10000*10])
  assert.equal(pins.length,1)
  assert.equal(ticks.length,3)
})

test('a fast reversal in either direction stays inside the observed range',()=>{
  const start=1000,base=5790510000
  for(const sign of [-1,1]){
    const ticks=[[4550,0],[4800,-3060000],[4900,-1270000]].map(([ms,delta])=>
      Object.freeze({time:start*1000+ms,publish:start+4,price:base+sign*delta}))
    const trail=new MarketTrail()
    for(let ms=4500;ms<=5300;ms+=16){
      const path=trail.frame(ticks.filter(q=>q.time<=start*1000+ms),[[0,0],[200,0]],
        start,base,400,ms,true,t=>t*50,v=>v*10,ms,true)
      assert(path.every(([,v])=>sign*v<=1e-8&&sign*v>=-3060000/base*100000-1e-8))
      assert.deepEqual(path.find(([x])=>x===200),[200,0])
    }
  }
})

test('solo time edge holds only the last received height, stops on a stale quote and keeps exact checkpoint pins',()=>{
  const {t0,actual}=recorded.records[0],base=actual[0]
  const trail=new MarketTrail()
  const ticks=[],pins=[[0,0]],x=t=>t*50,y=b=>b*10
  const frame=(ms,motion=true,fresh=true)=>trail.frame(ticks,pins,t0,base,500,ms,motion,x,y,ms,fresh)
  const xy=(t,p)=>[x(t),y((p-base)/base*10000)]
  assert.deepEqual(frame(1,true,false),[[0,0]])
  ticks.push(Object.freeze({price:actual[1],time:t0*1000+500,slot:1}))
  for(let ms=510;ms<=1500;ms+=16){
    const p=frame(ms).at(-1)
    assert.deepEqual(p,xy(ms/1000,actual[1]))
  }
  assert.deepEqual(frame(3000,true,false).at(-1),xy(.5,actual[1]))
  ticks.push(Object.freeze({price:actual[3],time:t0*1000+4000,slot:2}))
  pins.push(xy(4,actual[1]))
  assert.deepEqual(frame(4000).at(-1),pins[1])
  assert.deepEqual(frame(4990).at(-1),xy(4.99,actual[1]))
  ticks.push(Object.freeze({price:actual[4],time:t0*1000+5000,slot:3}))
  const tip=frame(5006).at(-1)
  const ends=[xy(4,actual[1])[1],xy(5,actual[4])[1]]
  assert(tip[1]>Math.min(...ends)&&tip[1]<Math.max(...ends))
  const line=frame(5032,false)
  assert.deepEqual(line.at(-1),xy(5.032,actual[4]))
  assert.deepEqual(line.find(([x])=>x===200),pins[1])
  assert.deepEqual(frame(5490,true,false).at(-1),xy(5,actual[4]))
  assert.deepEqual(frame(20990).at(-1),xy(20,actual[4]))
  assert.equal(ticks.length,3)
  assert.equal(pins.length,2)
})
