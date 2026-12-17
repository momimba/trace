import {ER,CLOCK,decode,fmt,from64,numberAt,point,rpc} from '../shared/protocol.mjs'
import {MARKETS,market} from '../shared/markets.mjs'
import {ERClock} from '../shared/er-clock.mjs'
import type {Slot,RecordState} from './play'

export type Tick={price:number,time:number,slot:number,publish?:number}
type Listener=(record:RecordState)=>void
type Stream={
  asset:typeof MARKETS[number],history:Tick[],quote?:Tick,
  lastArrival:number,lastWS:number,transport:string
}
const historyMs=25_000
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
  private polling=false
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
  get transport(){return this.selected.transport}
  now(){return this.clock.now()}
  get fresh(){return !!this.quote && this.quote.publish!==undefined
    && this.now()-this.quote.publish*1000<2450 && this.now()-this.quote.publish*1000>=-1050
    && Date.now()-this.selected.lastArrival<2000}
  warm(id:number){
    const stream=this.streams.find(s=>s.asset.id===id)
    if(!stream?.quote)return false
    // Both anchors must be visible in the 20s chart, including the brief
    // coast between packets. A pre-outage quote alone cannot seed a line.
    const time=stream.quote.time
    return stream.history.some(t=>t.time>=time-19_000&&t.time<time)
  }
  select(id:number){
    const asset=market(id)
    this.selected=this.streams.find(s=>s.asset===asset)!
  }
  start(){
    this.connect()
    void this.poll()
    for(const s of this.streams)void this.seed(s)
    window.setInterval(()=>{
      const now=Date.now()
      if(this.streams.some(s=>now-s.lastWS>850)||now-this.clock.last>20000)void this.poll()
      const latest=Math.max(...this.streams.map(s=>s.lastWS))
      if(latest&&now-latest>6500&&this.socket?.readyState===WebSocket.OPEN){
        for(const s of this.streams)s.lastWS=0
        this.socket.close()
      }
    },550)
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){
        void this.poll()
        for(const s of this.streams)void this.seed(s)
        this.wake()
      }
    })
    window.addEventListener('online',()=>{void this.poll();this.wake()})
  }
  private wake(){
    if(!this.socket||this.socket.readyState>=WebSocket.CLOSING){
      window.clearTimeout(this.restart)
      this.failures=0
      this.connect()
    }
  }
  private async seed(stream:Stream,attempt=0){
    const {asset}=stream
    const retry=()=>{if(attempt<2)window.setTimeout(()=>this.seed(stream,attempt+1),850+attempt*2000)}
    try{
      const response=await fetch('/api/history?asset='+asset.ticker,{signal:AbortSignal.timeout(9000)})
      const {samples,assetId}=await response.json()
      if(assetId!==asset.id||!Array.isArray(samples))return retry()
      const at=this.now()
      trim(stream,at)
      const first=stream.history[0]
      const prior:Tick[]=[]
      // Historical observations are display-only. Never create quotes from
      // the history API, a zero price, or a previous market's last reading.
      for(const tick of samples){
        if(!Number.isSafeInteger(tick.time)||tick.time<at-historyMs||tick.time>=(first?.time??at)||
          !Number.isSafeInteger(tick.slot)||tick.slot<=0||tick.slot>=(first?.slot??Infinity)||
          !Number.isSafeInteger(tick.price)||tick.price<=0||tick.price>100_000_000_000_000||
          tick.time<=(prior.at(-1)?.time??0))continue
        prior.push(tick)
      }
      stream.history=prior.concat(stream.history)
      trim(stream,at)
      if(samples.length<5)retry()
    }catch{retry()}
  }
  private ingest(stream:Stream,info:any,transport:string){
    const value=point(info,stream.asset.id),at=this.now()
    if(stream.quote&&value.slot<=stream.quote.slot)return
    if(Math.abs(at-value.publish*1000)>3000)return
    stream.lastArrival=Date.now()
    stream.transport=transport
    // Arrival time is for display only. Preserve the oracle publication
    // timestamp and the per-market slot order, even during polling fallback.
    const time=Math.max(stream.quote?.time??0,at)
    stream.quote={...value,time}
    stream.history.push(stream.quote)
    trim(stream,at)
  }
  // One read warms every quote and bounds the client/ER skew. Refresh that
  // measurement when locking without putting an RPC in the signing path.
  async poll(){
    if(this.polling)return
    this.polling=true
    const begin=Date.now()
    try{
      const keys=[...this.streams.map(s=>s.asset.feed),CLOCK]
      const {value}=await rpc('getMultipleAccounts',[keys,fmt],2200)
      const erClock=numberAt(from64(value.at(-1).data[0]),32)
      const first=!this.clock.last
      this.clock.observe(erClock,begin)
      if(first&&this.clock.last)window.setTimeout(()=>this.poll(),445)
      this.streams.forEach((s,i)=>{
        try{this.ingest(s,value[i],Date.now()-s.lastWS<850?'WebSocket':'Polling')}
        catch{ /* A bad account must not suppress the other three markets. */ }
      })
    }catch{ /* Age, not a local timer fabricating a quote, drives stale state. */ }
    finally{this.polling=false}
  }
  private request(method:string,params:any[]){
    if(this.socket?.readyState!==WebSocket.OPEN)return 0
    const id=++this.seq
    this.socket.send(JSON.stringify({jsonrpc:'2.0',id,method,params}))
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
  private connect(){
    const ws=this.socket=new WebSocket(ER.replace('https:','wss:'))
    const timeout=setTimeout(()=>{if(ws.readyState===0)ws.close()},9000)
    ws.onopen=()=>{
      clearTimeout(timeout)
      if(this.socket!==ws)return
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
          this.ingest(stream,result.value,'WebSocket')
          stream.lastWS=Date.now()
          this.failures=0
        }else if(subscription===this.stateSub&&this.slot){
          this.listener?.(decode(result.value,this.slot.id))
        }
      }catch{ /* Ignore invalid unsolicited messages and rely on the poller. */ }
    }
    ws.onclose=()=>{
      clearTimeout(timeout)
      if(this.socket!==ws)return
      this.stateSub=0
      void this.poll()
      if(this.failures<5)this.restart=window.setTimeout(()=>this.connect(),Math.min(8000,400*2**this.failures++))
    }
    ws.onerror=()=>this.poll()
  }
}
