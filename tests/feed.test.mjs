import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as settle} from 'node:timers/promises'
import {LiveFeed} from '../web/feed.ts'
import {quoteBatch} from '../shared/er-rpc.mjs'
import {ACTIVE_POOL,CLOCK,ER,fmt,point} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'
import capture from './eu-v3.json' with {type:'json'}

// Control transport and elapsed time only. Every price, timestamp, slot
// and ER Clock byte below comes straight from a captured EU account.
const account=(row,i)=>({owner:capture.owner,data:[row.feeds[i],'base64']})
const time=row=>Number(Buffer.from(row.clock,'base64').readBigInt64LE(32))*1000
const [first,second,third,fourth]=capture.rows
function setup(t,preloadMs){
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:time(first)})
  function install(key,value){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const sockets=[],polls=[]
  install('window',Object.assign(new EventTarget(),{setInterval,setTimeout,clearTimeout}))
  install('document',Object.assign(new EventTarget(),{hidden:false}))
  install('WebSocket',class Socket {
    static OPEN=1
    static CONNECTING=0
    readyState=0
    sent=[]
    constructor(url){this.url=url;sockets.push(this)}
    open(){this.readyState=1;this.onopen()}
    send(data){this.sent.push(JSON.parse(data))}
    close(){this.readyState=3}
    drop(){this.close();this.onclose()}
  })
  install('fetch',(url,{body,signal})=>{
    if(url==='/api/history?asset=all')return Promise.resolve(Response.json([]))
    const {id,method,params}=JSON.parse(body)
    return new Promise(resolve=>polls.push({url,method,params,signal,at:Date.now(),resolve,
      deliver(row,missing=-1){
        const feeds=MARKETS.map((_,i)=>i===missing?null:account(row,i))
        const clock=row.clock?{data:[row.clock,'base64']}:null
        resolve(Response.json({id,result:{value:[...feeds,clock]}}))
      }
    }))
  })
  if(preloadMs!==undefined){
    window.traceQuotes=quoteBatch()
    t.mock.timers.tick(preloadMs)
  }
  const feed=new LiveFeed()
  feed.start()
  return {feed,sockets,polls,tick:ms=>t.mock.timers.tick(ms)}
}

test('startup adopts the pending first quote request once, with its original deadline',async t=>{
  const {feed,polls,tick}=setup(t,800)
  assert.equal(polls.length,1)
  assert(!window.traceQuotes)
  tick(500)
  assert.equal(polls.length,1)
  polls[0].deliver(first)
  await settle()
  assert(feed.canLock)
  assert.equal(feed.quote.slot,point(account(first,0)).slot)
  tick(500)
  assert.equal(polls.length,2)
})

test('an expired preload is abandoned and cannot supersede the replacement',async t=>{
  const {feed,polls}=setup(t,7000)
  assert.equal(polls.length,2)
  assert(polls[0].signal.aborted)
  polls[0].deliver(first)
  await settle()
  assert(!feed.canLock)
  polls[1].deliver(third)
  await settle()
  assert(feed.canLock)
})

test('one shared socket and one in-flight batch, with one seven-second freshness deadline',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  const [ws]=sockets
  assert.equal(ws.url,ER.replace('https:','wss:'))
  ws.open()
  assert.deepEqual(ws.sent.map(s=>s.params[0]),capture.keys)
  assert.equal(polls[0].url,ER)
  assert.equal(polls[0].method,'getMultipleAccounts')
  assert.deepEqual(polls[0].params,[[...capture.keys,CLOCK],fmt])
  tick(1000)
  assert.equal(polls.length,1)
  polls[0].deliver(first)
  await settle()
  assert(feed.fresh)
  assert.equal(feed.quote.price,point(account(first,0)).price)
  tick(2000)
  assert(feed.fresh)
  assert(feed.canLock)
  tick(4500)
  assert(!feed.fresh)
  assert(!feed.canLock)
})

test('delayed ETH polls re-enable locking during reconnect without re-dating duplicate ticks',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  const eth=MARKETS.findIndex(m=>m.ticker==='ETH')
  feed.select(MARKETS[eth].id)
  sockets[0].open()
  polls[0].deliver(first)
  await settle()
  tick(7000)
  assert(!feed.canLock)
  sockets[0].drop()
  // The next HTTP batch arrives with a valid ETH quote already more
  // than two seconds old. No socket subscription has recovered.
  t.mock.timers.setTime(time(fourth))
  feed.reconnect()
  const delayed={...third,clock:fourth.clock}
  polls.at(-1).deliver(delayed)
  await settle()
  assert.equal(feed.transport,'Polling')
  assert.equal(feed.quote.slot,point(account(third,eth),feed.asset.id).slot)
  assert(feed.fresh)
  assert(feed.canLock)
  const quote=feed.quote
  tick(2000)
  polls.at(-1).deliver(delayed)
  await settle()
  assert.equal(feed.quote,quote)
  assert(feed.canLock)
  tick(5000)
  assert(!feed.fresh)
  assert(!feed.canLock)
})

test('a three-second HTTP round trip still delivers a fresh quote before expiry',async t=>{
  const {feed,polls,tick}=setup(t)
  feed.select(MARKETS.find(m=>m.ticker==='ETH').id)
  tick(3100)
  await settle()
  assert.equal(polls.length,1)
  assert(!polls[0].signal.aborted)
  polls[0].deliver(first)
  await settle()
  assert.equal(feed.transport,'Polling')
  assert(feed.canLock)
  tick(feed.quote.publish*1000+7000-Date.now())
  assert(!feed.canLock)
})

test('a slow first socket can finish connecting while HTTP quotes expire',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  polls[0].deliver(first)
  await settle()
  assert(feed.canLock)
  const ws=sockets[0]
  for(let n=0;n<28;n++){tick(500);await settle()}
  assert(!feed.canLock)
  window.dispatchEvent(new Event('focus'))
  assert.equal(ws.readyState,WebSocket.CONNECTING)
  assert.equal(sockets.length,1)
  ws.open()
  ws.onmessage({data:JSON.stringify({id:ws.sent[0].id,result:123})})
  const value=account(capture.rows[4],0)
  ws.onmessage({data:JSON.stringify({method:'accountNotification',params:{subscription:123,result:{value}}})})
  assert.equal(feed.transport,'WebSocket')
  assert(feed.canLock)
})

test('a slow second connection can deliver a new tick without extending stale prices',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  // An HTTP or WS handshake can outlast the quote window. Only the time of
  // publication, not the age of the connection, should decide freshness.
  for(let n=0;n<44;n++){tick(500);await settle()}
  assert.equal(sockets[0].readyState,3)
  assert.equal(sockets.length,2)
  assert.equal(sockets[1].readyState,WebSocket.CONNECTING)
  assert.equal(polls.length,2)
  assert(polls[0].signal.aborted)
  assert(!polls[1].signal.aborted)
  assert(Date.now()-polls[1].at>=14000)
  polls[1].deliver(capture.rows.at(-1))
  await settle()
  assert(feed.canLock)
  assert.equal(feed.transport,'Polling')
  const published=feed.quote.publish
  tick(published*1000+7000-Date.now())
  assert(!feed.canLock)
})

test('a missing clock sample does not discard independently fresh HTTP prices',async t=>{
  const {feed,polls}=setup(t)
  polls[0].deliver({...first,clock:null})
  await settle()
  assert.equal(feed.clock.last,0)
  assert(feed.canLock)
  assert.equal(feed.quote.price,point(account(first,0)).price)
})

test('a valid WebSocket update enables ETH until its publication expires, regardless of other assets',async t=>{
  const {feed,sockets,tick}=setup(t)
  const eth=MARKETS.findIndex(m=>m.ticker==='ETH')
  const [ws]=sockets
  ws.open()
  ws.onmessage({data:JSON.stringify({id:ws.sent[eth].id,result:123})})
  const notify=value=>ws.onmessage({data:JSON.stringify({method:'accountNotification',
    params:{subscription:123,result:{value}}})})
  tick(2200)
  notify(account(first,eth))
  assert(!feed.canLock,'an ETH update cannot unlock SOL')
  feed.select(MARKETS[eth].id)
  assert.equal(feed.transport,'WebSocket')
  assert(feed.canLock)
  const published=feed.quote.publish*1000
  tick(published+6999-Date.now())
  notify(account(first,eth))
  assert(feed.canLock)
  tick(1)
  assert(!feed.canLock)
  notify(account(first,0))
  assert(!feed.canLock,'a different account cannot revive an expired quote')
})

test('one absent market expires independently, then recovers on an advancing batch',async t=>{
  const {feed,polls,tick}=setup(t)
  polls[0].deliver(first)
  await settle()
  assert(feed.canLock)
  for(const row of [second,third,fourth]){
    tick(time(row)-Date.now())
    await feed.poll()
    polls.at(-1).deliver(row,0)
    await settle()
  }
  assert(!feed.fresh)
  for(const m of MARKETS.slice(1)){
    feed.select(m.id)
    assert(feed.canLock,m.ticker)
  }
  feed.select(MARKETS[0].id)
  tick(500)
  await feed.poll()
  polls.at(-1).deliver(fourth)
  await settle()
  assert(feed.canLock)
})

test('wake replaces open and hung transports, ignores late data and coalesces events',async t=>{
  const {feed,polls,sockets,tick}=setup(t)
  sockets[0].open()
  document.hidden=true
  document.dispatchEvent(new Event('visibilitychange'))
  tick(2000)
  document.hidden=false
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('online'))
  window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  assert.equal(polls.length,2)
  assert.equal(sockets.length,2)
  assert.equal(sockets[0].readyState,3)
  assert(polls[0].signal.aborted)
  polls[1].deliver(second)
  await settle()
  const at=feed.now(),quote=feed.quote
  polls[0].deliver(first)
  sockets[0].drop()
  await settle()
  assert.equal(feed.now(),at)
  assert.equal(feed.quote,quote)
  assert(feed.canLock)
  assert.equal(sockets.length,2)
})

test('Retry during an automatic handshake refreshes HTTP without closing the new socket',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  sockets[0].open()
  feed.watch(ACTIVE_POOL[0],()=>{})
  tick(1000)
  sockets[0].drop()
  // The reconnect backoff is 400–550 ms. Retry 300–450 ms into the handshake.
  tick(550)
  tick(300)
  assert.equal(sockets.length,2)
  const held=polls.at(-1)
  feed.reconnect()
  window.dispatchEvent(new Event('online'))
  assert.equal(sockets.length,2)
  assert.equal(sockets[1].readyState,WebSocket.CONNECTING)
  assert(held.signal.aborted)
  assert.equal(polls.length,2)
  polls.at(-1).deliver(second)
  await settle()
  assert(feed.fresh)
  sockets[1].open()
  assert.deepEqual(sockets[1].sent.map(s=>s.params[0]),[...capture.keys,ACTIVE_POOL[0].address])
})

test('freeze closes the socket before eviction and restores the active Relic watch on resume',t=>{
  const {feed,sockets,polls}=setup(t)
  sockets[0].open()
  feed.watch(ACTIVE_POOL[0],()=>{})
  document.hidden=true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(sockets[0].readyState,1)
  document.dispatchEvent(new Event('freeze'))
  assert.equal(sockets[0].readyState,3)
  assert(polls[0].signal.aborted)
  t.mock.timers.setTime(Date.now()+4*60*60*1000)
  document.dispatchEvent(new Event('resume'))
  document.hidden=false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(sockets.length,2)
  sockets[1].open()
  assert.deepEqual(sockets[1].sent.map(s=>s.params[0]),[...capture.keys,ACTIVE_POOL[0].address])
  assert.equal(polls.length,2)
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(sockets[1].readyState,3)
  window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  assert.equal(sockets.length,3)
})

test('silence before the first acknowledgement and more than five drops keep reconnecting',t=>{
  const {sockets,tick}=setup(t)
  sockets[0].open()
  tick(4000)
  assert.equal(sockets[0].readyState,3)
  tick(560)
  assert.equal(sockets.length,2)
  for(let n=1;n<=8;n++){
    sockets.at(-1).drop()
    const base=Math.min(8000,400*2**n)
    tick(base-1)
    assert.equal(sockets.length,n+1)
    tick(152)
    assert.equal(sockets.length,n+2)
  }
  sockets.at(-1).open()
  assert.deepEqual(sockets.at(-1).sent.map(s=>s.params[0]),capture.keys)
})

test('HTTP 429 respects Retry-After even on a manual reconnect',async t=>{
  const {feed,polls,tick}=setup(t)
  polls[0].resolve(new Response(null,{status:429,headers:{'Retry-After':'4'}}))
  await settle()
  tick(1000)
  feed.reconnect()
  tick(2999)
  assert.equal(polls.length,1)
  tick(1)
  await feed.poll()
  assert.equal(polls.length,2)
  assert.equal(polls[1].at-polls[0].at,4000)
})

test('focus after a suspended WebView replaces a hung read before the next timer tick',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  sockets[0].open()
  polls[0].deliver(first)
  await settle()
  tick(500)
  const hung=polls.at(-1)
  // The Phantom sheet may freeze JS without a visibility event or close frame.
  t.mock.timers.setTime(time(fourth))
  assert(!feed.fresh)
  window.dispatchEvent(new Event('focus'))
  assert(hung.signal.aborted)
  assert.equal(sockets.length,2)
  assert.equal(polls.length,3)
  assert.deepEqual(polls[2].params,[[...capture.keys,CLOCK],fmt])
  assert(!feed.canLock,'a wake must not re-date a stale quote')
  polls[2].deliver(fourth)
  await settle()
  hung.deliver(second)
  await settle()
  for(const [i,m] of MARKETS.entries()){
    feed.select(m.id)
    assert(feed.canLock,m.ticker)
    assert.equal(feed.quote.slot,point(account(fourth,i),m.id).slot)
  }
})

test('a failed Relic unsubscribe cannot interrupt local Play again or keep the old watch',t=>{
  const {feed,sockets,tick}=setup(t)
  const socket=sockets[0]
  socket.open()
  feed.watch(ACTIVE_POOL[0],()=>assert.fail('stale Relic watch'))
  socket.onmessage({data:JSON.stringify({id:socket.sent.at(-1).id,result:123})})
  socket.send=()=>{throw new Error('Socket suspended')}
  assert.doesNotThrow(()=>feed.watch())
  tick(600)
  assert.equal(sockets.length,2)
  sockets[1].open()
  assert.deepEqual(sockets[1].sent.map(req=>req.params[0]),capture.keys)
})

test('focus and approval on a healthy socket share one batch and preserve its subscriptions',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  const socket=sockets[0]
  socket.open()
  feed.watch(ACTIVE_POOL[0],()=>{})
  polls[0].deliver(first)
  await settle()
  tick(300)
  window.dispatchEvent(new Event('focus'))
  const refresh=feed.resume()
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(polls.length,2)
  assert.equal(sockets.length,1)
  assert.deepEqual(socket.sent.map(req=>req.params[0]),[...capture.keys,ACTIVE_POOL[0].address])
  polls[1].deliver(first)
  await refresh
  assert(feed.canLock)
})

test('a WebView that ignores abort cannot wedge the wake batch or change a later quote',async t=>{
  const {feed,sockets,polls,tick}=setup(t)
  sockets[0].open()
  polls[0].deliver(first)
  await settle()
  t.mock.timers.setTime(time(fourth))
  const refresh=feed.resume()
  const hung=polls.at(-1)
  tick(650)
  await settle()
  tick(1)
  assert(hung.signal.aborted)
  assert.equal(polls.length,3,'expected a replacement without waiting for fetch to reject')
  assert(polls[2].at-hung.at<1000)
  polls[2].deliver(fourth)
  await refresh
  await settle()
  assert(feed.canLock)
  const quote=feed.quote
  hung.deliver(second)
  await settle()
  assert.equal(feed.quote,quote)
  for(const m of MARKETS)assert(feed.freshFor(m.id),m.ticker)
})
