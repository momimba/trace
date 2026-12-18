import {point} from '../shared/protocol.mjs'
import {LiveFeed,type Tick} from './feed'

// Keep solo's socket, poller, sleep recovery and ER clock unchanged. When
// they go silent, the authenticated room poll can carry a real SOL account.
// This buffer belongs only to the chart, never the paired checkpoint path.
export class DuelFeed {
  private direct=new LiveFeed()
  private ticks:Tick[]=[]
  private last?:Tick
  constructor(private serverNow:()=>number){}
  start(){this.direct.start()}
  now(){return this.direct.clock.last?this.direct.now():this.serverNow()}
  get needsQuote(){
    return !this.direct.fresh||this.now()-this.direct.quote!.time>1100
  }
  private add(tick:Tick){
    const last=this.ticks.at(-1)
    if(last&&(tick.slot<=last.slot||tick.time<last.time||
      (tick.publish??0)<(last.publish??0)))return
    this.ticks.push(tick)
    const cutoff=tick.time-25000
    while(this.ticks.length>2500||this.ticks[0].time<cutoff)this.ticks.shift()
  }
  get history():readonly Tick[]{
    const stream=this.direct.history
    if(stream.length&&stream.at(-1)!==this.last){
      const start=this.last?stream.lastIndexOf(this.last)+1:0
      for(let i=start;i<stream.length;i++)this.add(stream[i])
      this.last=stream.at(-1)
    }
    return this.ticks
  }
  get quote(){
    const latest=this.history.at(-1),now=this.now()
    if(!latest?.publish||now-latest.time>1900||now-latest.time< -1050||
      now-latest.publish*1000>=7000||now-latest.publish*1000< -1050)return
    return latest
  }
  observe(info:unknown){
    try{
      const value=point(info),time=this.now(),age=time-value.publish*1000
      if(age>=-1050&&age<7000){
        // Drain direct notifications first in case the socket just recovered.
        void this.history
        this.add({...value,time})
      }
    }catch{ /* Ignore invalid display data. Verification proceeds independently. */ }
  }
}
