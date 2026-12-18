import {Drift,reveal,sonar} from './motion'
import {bps,clamp,soften,spline,type XY} from './plot'
import type {Tick} from './feed'

export const revealDuration=650
// Solo's sonar solves cubic-bezier(.16, 1, .3, 1) over 220 ms.
export const revealProgress=(ms:number)=>sonar(220*ms/revealDuration)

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

// Work exclusively in canvas coordinates. Clip the trace to the newest
// received point. A silent socket stops the tip, even if the timer advances.
export class MarketTrail {
  private glide=new Drift(.032)
  private lastMs=0
  private lastX?:number
  private lastWidth=0
  private t0=0
  private size=0
  private newest?:Tick
  private oldest?:Tick
  private path:XY[]=[]

  frame(ticks:readonly Tick[],pins:XY[],start:number,baseline:number,
        width:number,height:number,ms:number,animate:boolean,
        x:(t:number)=>number,y:(v:number)=>number){
    const last=ticks.at(-1),first=ticks[0],size=pins.length
    const reset=start!==this.t0||this.lastWidth!==width||this.height!==height
    if(reset||last!==this.newest||first!==this.oldest||size!==this.size){
      this.t0=start;this.lastWidth=width;this.height=height
      this.size=size;this.newest=last;this.oldest=first
      const points:XY[]=[]
      let next=0
      for(const tick of ticks){
        const t=tick.time/1000-start
        if(t<=0||t>=20)continue
        const px=x(t)
        while(next<size&&pins[next][0]<=px)points.push(pins[next++])
        // An official pin always wins over a simultaneous display tick.
        if(!points.length||px>points.at(-1)![0])points.push([px,y(bps(tick.price,baseline))])
      }
      while(next<size)points.push(pins[next++])
      this.path=spline(soften(points,pins,clamp((x(20)-x(0))*.0325,7,18)),1.4)
    }
    const px=this.path.at(-1)?.[0]
    if(px===undefined)return []
    const dt=ms-this.lastMs
    if(reset||!animate||dt>200||dt<0)this.glide.reset()
    const gap=animate&&!reset&&dt>0?this.glide.step(px-(this.lastX??px),dt):0
    this.lastX=px;this.lastMs=ms
    const out=this.path.slice()
    // Never hide a newly accepted checkpoint behind the visual easing.
    reveal(out,Math.max(pins.at(-1)?.[0]??0,px-Math.max(0,gap)))
    return out
  }
  private height=0
}
