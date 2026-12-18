import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as settle} from 'node:timers/promises'
import {ACTIVE_POOL,POOL,ER,decode} from '../shared/protocol.mjs'
import {replayPool} from '../qa/replay-pool.mjs'
import {Player,scan} from '../build/test-play.mjs'

function inventory(t){
  const accounts=replayPool()
  const state={accounts,addresses:[],active:0,peak:0}
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    const {id,method,params:[keys,options]}=JSON.parse(body)
    assert.equal(url,ER)
    assert.equal(method,'getMultipleAccounts')
    assert.equal(options.commitment,'finalized')
    assert(keys.length<=75)
    state.addresses.push(...keys)
    if(state.timeout===keys[0]){
      state.timeout=null
      throw new DOMException('Delayed ER response','TimeoutError')
    }
    state.peak=Math.max(state.peak,++state.active)
    await settle()
    state.active--
    return Response.json({id,result:{value:keys.map(key=>accounts[key])}})
  })
  return state
}

test('opening a wallet during page load shares only the in-flight finalized reads',async t=>{
  const state=inventory(t)
  const results=await Promise.all([scan(true),scan(),scan()])
  const expected=POOL.map(s=>s.address)
  assert.deepEqual(state.addresses,expected)
  assert(state.peak<=5,'too many simultaneous account reads')
  for(const rows of results)assert.deepEqual(rows.map(row=>row.slot.address),expected)
  // A later refresh must still see ownership changes.
  await scan()
  assert.equal(state.addresses.length,expected.length*2)
})

test('a shared read keeps strict standings checks independent of wallet filtering',async t=>{
  const state=inventory(t)
  delete state.accounts[POOL[0].address]
  const [wallet,board]=await Promise.allSettled([scan(),scan(true)])
  assert.equal(board.status,'rejected')
  assert.equal(wallet.status,'fulfilled')
  assert.deepEqual(wallet.value.map(row=>row.slot.id),POOL.slice(1).map(s=>s.id))
  assert.equal(state.addresses.length,POOL.length)
})

test('a timed-out inventory batch gets a longer retry without repeating successful batches',async t=>{
  const state=inventory(t)
  state.timeout=POOL[0].address
  const deadlines=[]
  t.mock.method(AbortSignal,'timeout',ms=>{
    deadlines.push(ms)
    return new AbortController().signal
  })
  const rows=await scan(true)
  assert.equal(rows.length,POOL.length)
  assert.equal(state.addresses.length,POOL.length+75)
  assert.equal(deadlines.filter(ms=>ms>14000).length,1)
})

test('slot preparation reaches the last sponsored round without allocating legacy accounts',async t=>{
  const accounts=replayPool()
  const sample=accounts[POOL[163].address]
  assert.equal(decode(sample,164).status,'SCORED')
  const last=ACTIVE_POOL.at(-1),seen=[]
  // Model a nearly exhausted pool locally. The app must stop before
  // signing anything and find the one remaining empty account.
  t.mock.method(globalThis,'fetch',async(url,{body})=>{
    const {id,method,params:[keys,options]}=JSON.parse(body)
    assert.equal(url,ER)
    assert.equal(method,'getMultipleAccounts')
    assert.equal(options.commitment,'processed')
    assert(keys.length<=75)
    seen.push(...keys)
    const value=keys.map(address=>{
      if(address===last.address)return accounts[address]
      const copy=Buffer.from(sample.data[0],'base64')
      copy.writeBigUInt64LE(BigInt(POOL.find(row=>row.address===address).id),8)
      return {...sample,data:[copy.toString('base64'),'base64']}
    })
    return Response.json({id,result:{value}})
  })
  const player=new Player()
  player.prepare()
  assert.deepEqual(await player.next,last)
  assert.deepEqual(seen,ACTIVE_POOL.map(s=>s.address))
})
