import {Drift,reveal} from './motion'
import {bps,clamp,soften,spline,type XY} from './plot'
import type {Tick} from './feed'

export const revealDuration=650
// The short checkpoint pulse reaches 80% in the first 150 ms of a
// stretched sweep. Give all five marks time to read, easing into +20s.
export function revealProgress(ms:number){
  const t=clamp(ms/revealDuration,0,1)
  return t+t*t*(1-t)
}

// A response can contain several accepted observations after a slow poll.
// Never replay old impacts on restore. Only the server's paired ER prefix
// and the independently checked result can advance this cursor.
export class Impacts {
  private seen?:number
  advance(count:number){
    const from=this.seen
    this.seen=Math.max(from??0,count)
    if(from===undefined||count<=from)return []
    const points:number[]=[]
    for(let i=Math.max(1,from);i<count&&i<=5;i++)points.push(i)
    return points
  }
}

// Use the same time edge and vertical damper as solo. Only the disposable
// pixel buffer may hold the height of a fresh quote between packets.
// An outage leaves the price path at the last observation. Time still runs.
export class MarketTrail {
  private glide=new Drift(.052)
  private lastMs=0
  private lastY?:number
  private height=0
  private t0=0
  private origin?:number

  frame(ticks:readonly Tick[],pins:XY[],start:number,baseline:number|undefined,
        height:number,ms:number,animate:boolean,x:(t:number)=>number,y:(v:number)=>number,
        edge?:number,fresh=false){
    const path:XY[]=[]
    let next=0
    // The quote stream can beat the paired T0 receipt. Draw from the
    // first fresh account update's own x, with no synthetic pin at T0.
    // When the receipt arrives, reproject those same ticks from its price.
    let origin=baseline
    for(const tick of ticks){
      const t=tick.time/1000-start
      if(t<0||t>=20||(!baseline&&(!tick.publish||tick.publish<start)))continue
      origin??=tick.price
      const px=x(t)
      while(next<pins.length&&pins[next][0]<=px)path.push(pins[next++])
      // An official pin always wins over a simultaneous display tick.
      if(!path.length||px>path.at(-1)![0])path.push([px,y(bps(tick.price,origin))])
    }
    while(next<pins.length)path.push(pins[next++])
    const dt=ms-this.lastMs
    this.lastMs=ms
    if(!animate||!fresh||this.t0!==start||this.origin!==origin||this.height!==height||dt>200||dt<0){
      this.lastY=undefined
      this.glide.reset()
    }
    this.height=height
    this.origin=origin
    this.t0=start
    if(edge!==undefined&&path.length){
      const position=Math.max(pins.at(-1)?.[0]??0,x(clamp(edge/1000,0,20)))
      reveal(path,position)
      const tip=path.at(-1)
      if(tip&&fresh&&tip[0]<position){
        const target=tip[1]
        const lag=animate?this.glide.step((this.lastY??target)-target,dt):0
        this.lastY=target
        path.push([position,target+lag])
      }
    }
    return spline(soften(path,pins,clamp((x(20)-x(0))*.0325,7,18)),1.55)
  }
}
