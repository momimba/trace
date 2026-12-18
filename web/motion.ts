// Screen geometry only. This module has no price samples, signing code or
// access to the game state. Both values in a Pixel are canvas coordinates.
export type Pixel=[number,number]

// Sample by arc length so vertical drags shed as evenly as flat ones.
// The burst owns only pixels from the previous frame, never the input buffer.
export function scatter(line:Pixel[]){
  const dust:{x:number,y:number,dx:number,dy:number,size:number}[]=[]
  const lengths=line.map(([x,y],i)=>i?Math.hypot(x-line[i-1][0],y-line[i-1][1]):0)
  const spacing=Math.max(3.2,lengths.reduce((sum,n)=>sum+n,0)/160)
  let distance=0
  for(let i=1;i<line.length;i++){
    const [x,y]=line[i-1],len=lengths[i]
    for(;distance<len;distance+=spacing){
      const t=distance/len,k=dust.length
      dust.push({x:x+t*(line[i][0]-x),y:y+t*(line[i][1]-y),
        dx:Math.cos(k*2.39)*(5+k%9),dy:Math.sin(k*1.83)*11-7-(k%6),size:1.3+(k%4)*.35})
    }
    distance-=len
  }
  return dust
}

// Critical damping with an analytic step, so a dropped frame, 60Hz phone and
// 120Hz display all settle at the same speed. Never oscillate past the target.
export class Drift {
  private remaining=0
  private velocity=0
  constructor(private readonly frequency=.035){}
  reset(){this.remaining=0;this.velocity=0}
  step(displacement:number,dt:number){
    if(dt<=0||dt>200){this.reset();return 0}
    const gap=this.remaining+displacement
    const frequency=this.frequency,falloff=Math.exp(-frequency*dt)
    const rate=this.velocity+frequency*gap
    const next=(gap+rate*dt)*falloff
    if(next*gap<=0||Math.abs(next)<.015){this.reset();return 0}
    this.remaining=Math.sign(gap)*Math.min(Math.abs(next),Math.abs(gap))
    this.velocity=(this.velocity-frequency*rate*dt)*falloff
    return this.remaining
  }
}

// Let idle history coast briefly while waiting for an update. A live
// animation recovers lost time gradually. A suspended tab starts afresh.
export function historyTime(previous:number,wall:number,lastQuote:number,dt:number){
  const end=lastQuote+1200
  const desired=Math.min(wall,end)
  if(!previous||dt<=0||dt>200||previous>desired+500)return desired
  const correction=(desired-previous-dt)*-Math.expm1(-dt/190)
  return Math.min(end,previous+dt+Math.max(-.35*dt,Math.min(3.5*dt,correction)))
}

// Freeze the measured ER-to-monotonic clock offset at lock. A later poll,
// a device clock correction or an irregular quote cannot move a gridline.
// The clock is strictly for presentation. Receipt arrival never retimes it.
export class TraceCursor {
  private readonly offset:number
  constructor(private t0:number,erNow:number,ms:number){
    this.offset=erNow-ms
  }
  now(ms:number){return ms+this.offset}
  advance(ms:number){return Math.max(0,this.now(ms)-this.t0*1000)}
}

export function spreadColor(delta:number){
  const d=Math.abs(delta)
  return d<=3?'#C8FF2E':d<=6?'#3BF4C5':d<=9?'#F59E0B':'#FF4D6D'
}

// Invert x(t) for cubic-bezier(.16,1,.3,1), then evaluate y(t).
export function sonar(age:number){
  if(age<=0)return 0
  if(age>=220)return 1
  const x=age/220
  let t=x
  for(let i=0;i<5;i++){
    t-=((.58*t*t-.06*t+.48)*t-x)/(1.74*t*t-.12*t+.48)
  }
  return 1-(1-t)**3
}

export function pillScale(age:number){
  const t=Math.max(0,Math.min(1,age/140))
  return 1-.22*Math.cos(t*2*Math.PI)*(1-t)**2
}

// Reveal just the existing polyline up to the moving screen edge. An empty
// path stays empty and the tip never advances past the latest observed dot.
// Only the disposable pixel buffer is clipped, never a quote or a checkpoint.
export function reveal(path:Pixel[],edge:number){
  const n=path.length
  if(!n||edge>=path[n-1][0])return
  let i=n-1
  while(i>0&&path[i-1][0]>edge)i--
  if(!i){path.length=0;return}
  const [x0,y0]=path[i-1],[x1,y1]=path[i]
  path.length=i
  if(edge<=x0||x1===x0)return
  const p=(edge-x0)/(x1-x0)
  path.push([edge,y0+(y1-y0)*p])
}
