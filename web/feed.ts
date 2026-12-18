import {ER,decode,fmt,from64,numberAt,point} from '../shared/protocol.mjs'
import {quoteBatch} from '../shared/er-rpc.mjs'
import {MARKETS,market} from '../shared/markets.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import type {Slot,RecordState} from './play'

export type Tick={price:number,time:number,slot:number,publish?:number}
type Listener=(record:RecordState)=>void
type Stream={
  asset:typeof MARKETS[number],history:Tick[],quote?:Tick,
  lastArrival:number,lastWS:number,transport:string
}
const historyMs=25_000,displayMs=7000,pollMs=500,handshakeMs=18000
// A poll can still carry valid prices after a multi-second round trip.
// Wake probes keep their short deadline and immediately start a normal poll
// if the previous WebView transport is unresponsive.
const wakeTimeout=650,pollTimeout=displayMs
declare global { interface Window {traceQuotes?:ReturnType<typeof quoteBatch>} }
const backoff=(attempt:number)=>Math.min(8000,400*2**Math.min(attempt,5))+Math.random()*150
const displayable=(age:number)=>age>=-1050&&age<displayMs
// Keep a rolling time window and a hard cap even if the device clock stalls.
function trim(stream:Stream,at:number){
  const ticks=stream.history
  let count=Math.max(0,ticks.length-2500)
  while(count<ticks.length&&ticks[count].time<at-historyMs)count++
  if(count)ticks.splice(0,count)
}

export class LiveFeed {
  private readonly streams:Stream[]=MARKETS.map(asset=>({
    asset,history:[],lastArrival:0,lastWS:0,transport:'Connecting'
  }))
  private selected=this.streams[0]
  private readonly priceRequests=new Map<number,Stream>()
  private readonly prices=new Map<number,Stream>()
  readonly clock=new ERClock()
  private socket?:WebSocket
  private failures=0
  private heartbeat=0
  private lastResume=0
  private refresh?:Promise<void>
  private polling?:AbortController
  private pollFailures=0
  private nextPoll=0
  private retryAfter=0
  private seeding=false
  private seededAt=0
  private seq=0
  private slot?:Slot
  private listener?:Listener
  private stateSub=0
  private stateRequest=0
  private stateRequests=new Set<number>()
  private restart?:number
  get asset(){return this.selected.asset}
  get history(){return this.selected.history}
  historyFor(id:number):readonly Tick[]{return this.streams.find(s=>s.asset.id===id)!.history}
  get quote(){return this.selected.quote}
  // The history preload can finish before the first account read. Its
  // newest sample may frame the chart but can never count as a live tick.
  get historyPreview(){
    const last=this.history.at(-1)
    if(!this.quote&&last&&displayable(this.now()-last.time))return last
  }
  get transport(){return this.selected.transport}
  now(){return this.clock.now()}
  freshFor(id:number){
    const stream=this.streams.find(s=>s.asset.id===id)
    return !!stream?.quote?.publish && displayable(this.now()-stream.quote.publish*1000)
      && Date.now()-stream.lastArrival<displayMs
  }
  get fresh(){return this.freshFor(this.asset.id)}
  // Both transports validate and advance the same per-market quote. The
  // program reads its own oracle account at execution, not this UI tick.
  get canLock(){return this.fresh}
  select(id:number){
    const asset=market(id)
    this.selected=this.streams.find(s=>s.asset===asset)!
  }
  start(){
    this.reconnect()
    window.setInterval(()=>{
      const now=Date.now(),ws=this.socket
      // Account notifications are the heartbeat, including on an OPEN
      // socket which never acknowledged a subscription after tab sleep.
      const silent=now-Math.max(this.heartbeat,this.lastResume)
      // HTTP remains active while a slow socket negotiates. The heartbeat
      // deadline starts only after it opens, independent of price expiry.
      const deadline=ws?.readyState===WebSocket.OPEN?3500:handshakeMs
      if(ws&&silent>deadline)this.drop(ws)
      if(this.streams.some(s=>now-s.lastWS>900)||now-this.clock.last>20000)void this.poll()
    },pollMs)
    const wake=()=>{if(!document.hidden)void this.resume()}
    document.addEventListener('visibilitychange',wake)
    window.addEventListener('focus',wake)
    window.addEventListener('online',()=>this.reconnect())
    // Close before Chrome discards the connection for the back-forward
    // cache. A merely hidden tab keeps its live round and subscriptions.
    document.addEventListener('freeze',()=>this.retire())
    document.addEventListener('resume',()=>this.resume())
    window.addEventListener('pagehide',()=>this.retire())
    window.addEventListener('pageshow',e=>{if(e.persisted)this.reconnect()})
  }
  private cancelPoll(){
    this.polling?.abort()
    this.polling=undefined
  }
  private retire(){
    window.clearTimeout(this.restart)
    const previous=this.socket
    this.socket=undefined
    this.stateSub=0
    for(const stream of this.streams)stream.lastWS=0
    previous?.close()
    this.cancelPoll()
  }
  reconnect(){return this.resume(true)}
  // Focus, visibility and the wallet approval can arrive in any order.
  // Share one fresh batch, never an old WebView fetch. A healthy socket
  // keeps all four subscriptions and any active Relic watch.
  resume(force=false){
    const now=Date.now(),elapsed=now-this.lastResume
    if(this.socket&&this.refresh&&elapsed>=0&&elapsed<150)return this.refresh
    const startup=!this.lastResume
    this.lastResume=now
    const age=now-this.heartbeat
    const opening=this.socket?.readyState===WebSocket.CONNECTING&&age<(force?1500:handshakeMs)
    const active=!force&&this.socket?.readyState===WebSocket.OPEN&&age<900
    if(opening||active)this.cancelPoll()
    else this.retire()
    this.failures=0
    this.pollFailures=0
    this.nextPoll=0
    this.refresh=this.poll(startup?pollTimeout:wakeTimeout)
    if(!this.socket)this.connect()
    if(now-this.seededAt>15000&&this.streams.some(s=>now-s.lastArrival>displayMs))void this.seed()
    return this.refresh
  }
  private async seed(){
    if(this.seeding)return
    this.seeding=true
    this.seededAt=Date.now()
    try{
      const response=await fetch('/api/history?asset=all',{signal:AbortSignal.timeout(9000)})
      if(!response.ok)return
      const rows=await response.json()
      if(!Array.isArray(rows))return
      for(const stream of this.streams){
        const samples=rows.find(row=>row?.assetId===stream.asset.id)?.samples
        if(Array.isArray(samples))this.addHistory(stream,samples)
      }
    }catch{ /* Live account samples continue to build history independently. */ }
    finally{this.seeding=false}
  }
  private addHistory(stream:Stream,samples:Tick[]){
    const at=this.now()
    trim(stream,at)
    const first=stream.history[0]
    const prior:Tick[]=[]
    // History is display-only, never a quote or a source for scoring.
    for(const tick of samples){
      if(!Number.isSafeInteger(tick?.time)||tick.time<at-historyMs||tick.time>=(first?.time??at)||
        !Number.isSafeInteger(tick.slot)||tick.slot<=0||tick.slot>=(first?.slot??Infinity)||
        !Number.isSafeInteger(tick.price)||tick.price<=0||tick.price>100_000_000_000_000||
        tick.time<=(prior.at(-1)?.time??0))continue
      prior.push(tick)
    }
    stream.history=prior.concat(stream.history)
    trim(stream,at)
  }
  private ingest(stream:Stream,info:any,transport:string){
    const value=point(info,stream.asset.id),at=this.now()
    if(!displayable(at-value.publish*1000))return false
    if(stream.quote&&(value.slot<=stream.quote.slot||value.publish<stream.quote.publish!))return false
    stream.lastArrival=Date.now()
    stream.transport=transport
    const time=Math.max(stream.quote?.time??0,at)
    stream.quote={...value,time}
    stream.history.push(stream.quote)
    trim(stream,at)
    return true
  }
  // At most one fallback request for all four markets and the ER clock.
  // Never let a late response from before a wake change the clock or streams.
  async poll(timeoutMs=this.pollFailures?handshakeMs:pollTimeout){
    const now=Date.now()
    if(this.polling||now<this.nextPoll||now<this.retryAfter)return
    // Adopt the head request once. It goes through exactly the same owner,
    // asset, clock, sequence and freshness checks as every subsequent poll.
    const early=window.traceQuotes
    if(early){
      delete window.traceQuotes
      if(now-early.begin>=displayMs||now<early.begin)early.request.abort()
    }
    const {begin,request,response}=early&&!early.request.signal.aborted?early:quoteBatch()
    this.nextPoll=begin+pollMs
    this.polling=request
    const timeout=window.setTimeout(()=>request.abort(),Math.max(0,timeoutMs-(now-begin)))
    // Some suspended WebViews leave fetch pending even after abort().
    // Release the single-flight guard on our deadline in that case too.
    const aborted=new Promise<never>((_,reject)=>{
      request.signal.addEventListener('abort',()=>reject(request.signal.reason),{once:true})
    })
    try{
      const {value,received}=await Promise.race([response,aborted])
      if(this.polling!==request||request.signal.aborted)return
      if(!Array.isArray(value))throw Error('Missing oracle batch')
      const first=!this.clock.last
      try{
        const erClock=numberAt(from64(value[MARKETS.length].data[0]),32)
        this.clock.observe(erClock,begin,received)
      }catch{ /* Keep the same time estimate used by WebSocket notifications. */ }
      if(first&&this.clock.last)window.setTimeout(()=>this.poll(),pollMs)
      this.pollFailures=0
      this.streams.forEach((s,i)=>{
        try{this.ingest(s,value[i],Date.now()-s.lastWS<900?'WebSocket':'Polling')}
        catch{ /* A bad account must not suppress the other three markets. */ }
      })
    }catch(error){
      if(this.polling!==request)return
      const {status,retryAt}=error as {status?:number,retryAt?:number}
      // One prompt follow-up if the wake request itself timed out. Regular
      // failures and rate limits retain the normal transport backoff.
      if(request.signal.aborted&&timeoutMs===wakeTimeout){
        this.nextPoll=0
        window.setTimeout(()=>this.poll(),0)
      }else this.nextPoll=Date.now()+backoff(this.pollFailures++)
      if(status===429)this.retryAfter=Math.max(Date.now()+2000,retryAt||0)
    }finally{
      window.clearTimeout(timeout)
      if(this.polling===request)this.polling=undefined
    }
  }
  private request(method:string,params:any[]){
    const ws=this.socket
    if(ws?.readyState!==WebSocket.OPEN)return 0
    const id=++this.seq
    // An OPEN WebView socket can still fail synchronously on send. Local
    // reset and HTTP confirmation must not depend on an unsubscribe.
    try{ws.send(JSON.stringify({jsonrpc:'2.0',id,method,params}))}
    catch{this.drop(ws);return 0}
    return id
  }
  watch(slot?:Slot,listener?:Listener){
    if(this.stateSub)this.request('accountUnsubscribe',[this.stateSub])
    this.stateSub=0
    this.slot=slot
    this.listener=listener
    this.stateRequest=slot?this.request('accountSubscribe',[slot.address,fmt]):0
    if(this.stateRequest)this.stateRequests.add(this.stateRequest)
  }
  private drop(ws?:WebSocket){
    if(this.socket!==ws)return
    this.socket=undefined
    ws?.close()
    this.stateSub=0
    for(const stream of this.streams)stream.lastWS=0
    void this.poll()
    this.restart=window.setTimeout(()=>this.connect(),backoff(this.failures++))
  }
  private connect(){
    let ws:WebSocket
    try{ws=this.socket=new WebSocket(ER.replace('https:','wss:'))}
    catch{this.drop();return}
    this.heartbeat=Date.now()
    ws.onopen=()=>{
      if(this.socket!==ws)return
      this.heartbeat=Date.now()
      this.priceRequests.clear()
      this.prices.clear()
      for(const stream of this.streams){
        const id=this.request('accountSubscribe',[stream.asset.feed,fmt])
        this.priceRequests.set(id,stream)
      }
      this.stateRequests.clear()
      this.stateSub=0
      if(this.slot)this.watch(this.slot,this.listener)
    }
    ws.onmessage=e=>{
      if(this.socket!==ws)return
      try{
        const m=JSON.parse(e.data)
        const requested=this.priceRequests.get(m.id)
        if(requested){
          this.priceRequests.delete(m.id)
          if(Number.isSafeInteger(m.result))this.prices.set(m.result,requested)
          return
        }
        if(this.stateRequests.delete(m.id)){
          if(m.id===this.stateRequest)this.stateSub=m.result
          else if(m.result)this.request('accountUnsubscribe',[m.result])
          return
        }
        if(m.method!=='accountNotification')return
        const {subscription,result}=m.params
        const stream=this.prices.get(subscription)
        if(stream){
          if(this.ingest(stream,result.value,'WebSocket')){
            this.heartbeat=stream.lastWS=Date.now()
            this.failures=0
          }
        }else if(subscription===this.stateSub&&this.slot){
          this.listener?.(decode(result.value,this.slot.id))
        }
      }catch{ /* Ignore invalid unsolicited messages and rely on the poller. */ }
    }
    ws.onclose=ws.onerror=()=>this.drop(ws)
  }
}
