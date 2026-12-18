// Fresh storage and a real isolated devnet slot. Never target a canonical
// domain, production inventory, or the coordinator's duel accounts.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {root,hosted,isolated,players,pause,visit} from './duel-browser-helpers.mjs'
import {ER,explorer,decodeSlot,fmt,rpc,POOL} from '../shared/protocol.mjs'
import {trajectory} from '../shared/scoring.mjs'
import inventory from '../duel/slots.json' with {type:'json'}
import {testSoloPool} from '../duel/inventory.mjs'

const label=process.argv[2]
assert(/^[a-z0-9-]+$/.test(label)&&process.argv.includes('--live'))
const dir='build/qa-'+label
const {b,browser,errors}=await players(dir)
const {p}=b
async function read(method,params){
  for(let n=0;;n++){
    try{return await rpc(method,params,6500)}catch(e){
      if(n===3)throw e
      await pause(1500)
    }
  }
}
const pool=testSoloPool({qa:isolated,preview:hosted&&!isolated})
const blocked=[...POOL,...inventory.duel].map(s=>s.address)
let unexpected=0,duels=0,cranks=0
p.on('request',req=>{
  if(req.url()===ER&&blocked.some(a=>req.postData()?.includes(a)))unexpected++
  if(req.url()===root+'api/duel')duels++
  if(req.url()===root+'api/crank')cranks++
})
try{
  const began=Date.now()
  await visit(p)
  await p.locator('body[data-ready][data-state=idle] #createDuel').waitFor()
  assert.equal(await p.getAttribute('body','data-asset'),'SOL')
  const readyMs=Date.now()-began
  await pause(450)
  await b.check('fresh solo')
  await b.shot('landing')
  for(const key of ['Up','Down','Down','Up','Up'])await p.locator('#chart').press('Arrow'+key)
  await p.locator('body[data-state=ready] #lock:enabled').waitFor()
  assert(await p.locator('#createDuel').isHidden())
  await b.shot('ready')
  const start=Date.now()
  await p.locator('#lock').tap()
  await p.waitForSelector('body[data-state=live]')
  console.log('Fresh visitor reached solo live',readyMs,Date.now()-start)
  await b.shot('live')
  await p.waitForSelector('body:is([data-state=result],[data-state=void])',{timeout:41000})
  const resultMs=Date.now()-start
  await pause(1400)
  await b.shot('result')
  assert.equal(await p.getAttribute('body','data-state'),'result')
  const id=Number(new URL(p.url()).searchParams.get('relic'))
  const slot=pool.find(s=>s.id===id)
  assert(slot,'Solo used a slot outside the preview registry')
  const {value}=await read('getAccountInfo',[slot.address,{...fmt,commitment:'finalized'}])
  const r=decodeSlot(value,slot)
  assert.equal(r.formula,3)
  assert.equal(r.status,'SCORED')
  assert.equal(r.assetId,6)
  assert.equal(r.accepted,6)
  assert.equal(trajectory(r).score,r.score)
  const score=await p.getAttribute('#resultScore','data-verified')
  assert.equal(score,(r.score/100).toFixed(2)+'%')
  assert(await p.locator('#createDuel').isVisible())
  assert.equal(await p.getAttribute('#createDuel','href'),'/duel.html#new')
  await b.check('solo result')
  assert.equal(unexpected,0)
  assert.equal(duels,0)
  const history=await read('getSignaturesForAddress',[slot.address,{limit:20,commitment:'finalized'}])
  const receipts=[r.lockSlot,...r.slots].map(n=>{
    const txs=history.filter(h=>h.slot===n&&!h.err)
    assert.equal(txs.length,1)
    return txs[0].signature
  })
  writeFileSync(dir+'/measurements.json',JSON.stringify({root,engine:browser.browserType().name(),readyMs,
    resultMs,id,score,record:r,unexpected,cranks,duels,receipts},null,2)+'\n')
  console.log('Real solo',id,score,explorer(receipts[6]))
  await p.locator('#again').tap()
  await p.locator('body[data-ready][data-state=idle] #createDuel').waitFor()
  await p.goto(root+'?relic='+id,{waitUntil:'domcontentloaded'})
  await p.locator('body[data-state=VIEWING_RELIC] #resultScore').waitFor()
  assert.equal(await p.getAttribute('#resultScore','data-verified'),score)
  assert.equal(unexpected,0)
  assert.deepEqual(errors,[])
  console.log('Replay and re-open verified, no requests to production or duel inventory')
}catch(e){
  await b.shot('issue')
  throw e
}finally{await browser.close()}
