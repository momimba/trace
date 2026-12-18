// These helpers convert a receipt to drawing coordinates only. Nothing here
// produces, stores or validates oracle samples. The ER receives the exact
// drawing as ratios to the price frozen on the first input gesture.
export type XY=[number,number]
export const SPAN=12
export const VIEW=13.5
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
export const bps=(price:number,base:number)=>(price-base)/base*10000
export const offset=(v:number,precision=2)=>{
  const s=v.toFixed(precision)
  return (Number(s)>0?'+':'')+(Number(s)===0?Math.abs(v).toFixed(precision):s)
}
type Source={center:number,stroke:number[],accepted:number,actual:number[]}

// This is also the v3 program's exact T0 comparison. Preserve
// the precise drawn offset at every second, including when T0 has moved
// since the gesture. Both axes have one shared zero and no auto-ranging.
export function relative(r:Source){
  const origin=r.accepted?r.actual[0]:r.center
  return {
    predicted:[0,...r.stroke.map(price=>bps(price,r.center))],
    actual:r.actual.slice(0,r.accepted).map(price=>bps(price,origin)),
    origin
  }
}

// Shape-preserving Hermite spline. Limit tangents on both sides of every
// vertex so the curve never invents a peak beyond adjacent observations.
export function spline(path:XY[],step=2):XY[]{
  if(path.length<3)return path.slice()
  const slopes:number[]=[]
  for(let i=1;i<path.length;i++){
    const dx=path[i][0]-path[i-1][0]
    slopes.push(dx>0?(path[i][1]-path[i-1][1])/dx:0)
  }
  const tangent=(i:number)=>{
    const a=slopes[i-1]??slopes[0],b=slopes[i]??slopes.at(-1)!
    return a*b>0?2*a*b/(a+b):0
  }
  const out=[path[0]]
  for(let i=1;i<path.length;i++){
    const [left,y0]=path[i-1],[right,y1]=path[i],width=right-left
    const a=tangent(i-1)*width,b=tangent(i)*width
    const pieces=Math.ceil(width/step)
    for(let k=1;k<pieces;k++){
      const u=k/pieces,v=1-u
      out.push([left+width*u,y0+(y1-y0)*u*u*(3-2*u)+u*v*(a*v-b*u)])
    }
    out.push(path[i])
  }
  return out
}

// A one-second flick can have two almost vertical sides. Ease the unscored
// corners toward the chord through their neighbours before limiting the
// tangents. Use only screen coordinates. Keep T0, every fourth second and
// the moving pen tip exactly where the player put them.
export function predictionPath(points:XY[],step=1):XY[]{
  const relaxed=points.map((point,i):XY=>{
    if(i%4===0||i===points.length-1)return point
    const [x,y]=point,[x0,y0]=points[i-1],[x1,y1]=points[i+1]
    if(x1<=x0)return point
    const u=(x-x0)/(x1-x0)
    const chord=y0+(y1-y0)*u
    return [x,y+(chord-y)*1.6*u*(1-u)]
  })
  return spline(relaxed,step)
}

// Soften the densely sampled, step-shaped display line in screen space.
// A weighted average spreads a price jump across a few pixels. Exact
// checkpoint coordinates and the head are pinned, even on sparse streams.
export function soften(path:XY[],pins:XY[],radius:number):XY[]{
  if(path.length<3)return path.slice()
  const points:XY[]=[]
  for(const p of path){
    if(points.length&&p[0]===points.at(-1)![0])points[points.length-1]=p
    else points.push(p)
  }
  const end=points.at(-1)![0],start=points[0][0]
  const out:XY[]=[]
  let left=0,idx=0
  const fixed=pins.filter(([x])=>x>=start&&x<=end)
  if(!fixed.length||fixed.at(-1)![0]!==end)fixed.push(points.at(-1)!)
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i]
    while(left<i&&x-points[left][0]>radius)left++
    while(idx<fixed.length&&fixed[idx][0]<x)idx++
    const a=fixed[idx-1],b=fixed[idx]
    const anchor=!a||b&&b[0]-x<x-a[0]?b:a
    if(anchor&&x===anchor[0]){out.push([x,anchor[1]]);continue}
    let sum=0,weight=0
    for(let j=left;j<points.length;j++){
      const p=points[j],d=(p[0]-x)/radius
      if(d>1)break
      const w=(1-d*d)**2
      weight+=w;sum+=p[1]*w
    }
    const avg=weight?sum/weight:y
    const mix=anchor?clamp(1-Math.abs(x-anchor[0])/radius,0,1):0
    out.push([x,anchor?avg+(anchor[1]-avg)*mix*mix*(3-2*mix):avg])
  }
  return out
}

export function path(ctx:CanvasRenderingContext2D,points:XY[]){
  if(!points.length)return
  ctx.moveTo(...points[0])
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i])
}

const colours=Array.from({length:161},(_,i)=>{
  const d=i/16
  const tight=[30,229,157,.26],drift=[255,176,60,.225],miss=[255,56,92,.31]
  const [a,b]=d<=4?[tight,drift]:[drift,miss]
  const u=d<=4?clamp((d-1.6)/2.4,0,1):clamp((d-4)/3.3,0,1)
  const smooth=u*u*(3-2*u)
  const rgb=a.map((c,j)=>c+(b[j]-c)*smooth)
  return 'rgba('+rgb.slice(0,3).map(Math.round).join(',')+','+rgb[3].toFixed(3)+')'
})
export const deviationColour=(delta:number)=>colours[clamp(Math.round(Math.abs(delta)*16),0,160)]

// Close one seamless area along the two exact displayed paths. Sample the
// local separation across x, including crossings and intra-checkpoint turns.
// One gradient across the whole area avoids translucent strip seams.
export function deviation(ctx:CanvasRenderingContext2D,prediction:XY[],sol:XY[],pxPerBp:number){
  if(prediction.length<2||sol.length<2)return
  const start=Math.max(prediction[0][0],sol[0][0])
  const end=Math.min(prediction.at(-1)![0],sol.at(-1)![0])
  if(end-start<.05)return
  const interpolate=(points:XY[])=>{
    let i=1
    return (x:number)=>{
      while(i<points.length-1&&points[i][0]<x)i++
      const [x0,y0]=points[i-1],[x1,y1]=points[i]
      return x1===x0?y1:y0+(y1-y0)*clamp((x-x0)/(x1-x0),0,1)
    }
  }
  const f=interpolate(prediction),g=interpolate(sol)
  const gradient=ctx.createLinearGradient(start,0,end,0)
  const segments=Math.min(360,Math.max(2,Math.ceil((end-start)/1.8)))
  for(let j=0;j<=segments;j++){
    const t=j/segments,x=start+(end-start)*t
    gradient.addColorStop(t,deviationColour((f(x)-g(x))/pxPerBp))
  }
  ctx.beginPath()
  ctx.moveTo(...prediction[0])
  for(let i=1;i<prediction.length&&prediction[i][0]<end;i++)ctx.lineTo(...prediction[i])
  ctx.lineTo(end,f(end))
  for(let i=sol.length-1;i>=0;i--)ctx.lineTo(...sol[i])
  ctx.closePath()
  ctx.fillStyle=gradient
  ctx.fill('evenodd')
}
