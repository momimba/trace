import {SOL} from '../shared/markets.mjs'
import {bpsText} from '../shared/display.mjs'
import type {LiveFeed,Tick} from './feed'
import {icon} from './marks'
import {TraceLogo} from './trace-logo'
import {bps,clamp,deviation,path,soften,spline,type XY} from './plot'
import {Drift,historyTime} from './motion'
import {tier} from './tracker'

const steps=[
  ['Trace 20 seconds','Drag right from NOW to predict the next 20 seconds. Lock your line with a signature. No deposit needed.'],
  ['Scored live on MagicBlock ER','MagicBlock Ephemeral Rollups verify 5 live Pyth Lazer prices on-chain in milliseconds. Closer trajectory = higher score.'],
  ['Own & transfer your Relic','Every scored round mints a verifiable devnet Relic you own on-chain—export for X or transfer to any Solana wallet.']
]
const presets=[
  {name:'▲ Breakout',values:[0,2.1,1.3,5.9,4.7,9.5]},
  {name:'∿ Reversal',values:[0,-2.8,-7.2,-4.8,2.7,6.3]},
  {name:'▼ Dip',values:[0,1.6,-2.7,-1.3,-6.8,-9.6]}
]
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const lime='#C8FF2E',white='#F8FAFC'
const stamp='<b class="guide-stamp"></b>'
const score='<strong class="guide-score"></strong>'+stamp
const chart='<canvas class="guide-plot" aria-hidden="true"></canvas>'

export const guideHTML=`
  <div id="guideProgress" role="progressbar" aria-label="How it works" aria-valuemin="1" aria-valuemax="3">
    <i></i><i></i><i></i>
  </div>
  <div id="guideStage">
    <div class="guide-drawing">
      <div class="guide-legend"><span>SOL/USD</span><span>Your line</span></div>${chart}
    </div>
    <div class="guide-scoring">
      <div class="guide-line"><div><small>Accuracy</small>${score}</div>
        <span class="guide-er">${icon('verify',14)}5 / 5 ER</span></div>
      ${chart}
      <div class="guide-legend"><span>SOL</span><span>Your line</span></div>
    </div>
    <div class="guide-relic">
      <div class="guide-ticket">
        <div class="guide-brand">${TraceLogo('guideMark',17)}TRACE <span>RELIC</span><i id="guideAction"></i></div>
        <div class="guide-line">${score}</div>${chart}
        <div class="guide-verified">${icon('verify',14)}Verified on MagicBlock ER</div>
      </div>
    </div>
  </div>
  <div id="guideControls">
    <div class="guide-drawing" role="group" aria-label="Prediction presets">
      ${presets.map(p=>'<button>'+p.name+'</button>').join('')}
    </div>
    <div class="guide-scoring">
      <label for="guideError">Avg error: <output id="guideBps" for="guideError"></output></label>
      <input id="guideError" type="range" min="0.4" max="11.5" step="0.1" value="0.4">
    </div>
    <div class="guide-relic" role="group" aria-label="Preview Relic actions">
      <button>${icon('xmark',15)}Share on X</button><button>${icon('send',15)}Transfer to wallet</button>
    </div>
  </div>
  <div class="guide-copy" aria-live="polite"><h3 id="guideTitle"></h3><p id="guideText"></p></div>
  <div id="guideNav"><button id="guideBack" class="secondary">${icon('back',16)}Back</button>
    <button id="guideNext" class="primary"></button></div>`

// Snapshot six distinct SOL observations. Only the *example drawing*
// responds to the error slider. Never synthesize a missing observation.
function sampleSOL(ticks:readonly Tick[]){
  if(ticks.length<6)return []
  const end=ticks.at(-1)!.time,start=Math.max(ticks[0].time,end-20000)
  const prices:number[]=[]
  let i=0,previous=-1
  for(let n=0;n<6;n++){
    const at=start+(end-start)*n/5
    while(i+1<ticks.length&&ticks[i+1].time<=at)i++
    if(previous===i)return []
    prices.push(ticks[i].price)
    previous=i
  }
  return prices.map(price=>bps(price,prices[0]))
}
function preview(sol:number[],points:number[],error:number){
  const distances=sol.map((y,i)=>i?clamp(points[i]-y,-9,9):0)
  const weights=distances.map((d,i)=>i?.8+Math.abs(d)/25:0)
  const mean=weights.reduce((sum,n)=>sum+n,0)/5
  return sol.map((y,i)=>{
    const sign=Math.sign(distances[i])||-1
    return y+sign*weights[i]*error/mean
  })
}

function draw(canvas:HTMLCanvasElement,step:number,points:number[],comparison:number[],ticks:readonly Tick[],
  origin:number,drift:number,pulse:number,ms:number){
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=devicePixelRatio
  if(!w||!h)return
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio)
    canvas.height=Math.round(h*ratio)
  }
  const c=canvas.getContext('2d')!
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0)
  c.clearRect(0,0,w,h)
  c.lineCap=c.lineJoin='round'
  const drawing=step===0,ticket=step===2
  const start=drawing?Math.round(.3*w):ticket?5:18,end=w-(ticket?5:22)
  const top=drawing?40:4,bottom=h-(drawing?29:5),mid=(top+bottom)/2
  const x=(i:number)=>start+(end-start)*i/5
  const range=Math.max(12,...comparison.map(Math.abs),...points.map(Math.abs))
  const unit=(bottom-top-8)/(2*range),y=(v:number)=>mid-v*unit
  const line=(list:XY[],ink:string,size:number)=>{
    c.beginPath();path(c,list);c.strokeStyle=ink;c.lineWidth=size;c.stroke()
  }
  const dot=(px:number,py:number,r:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.arc(px,py,r,0,Math.PI*2);c.fill()
  }
  c.textAlign='center';c.textBaseline='middle'
  c.font='500 10px "IBM Plex Mono",monospace'
  if(!drawing&&!comparison.length){
    c.fillStyle='#b4bfce';c.fillText('Waiting for SOL/USD…',w/2,mid)
    return
  }
  if(!ticket){
    c.setLineDash([2,5])
    for(let i=0;i<6;i++){
      line([[x(i),top],[x(i),bottom]],i?'#aaaaaa35':'#dbe6f595',1)
      if(drawing&&i){c.fillStyle='#a5afbf';c.fillText('+'+i*4+'s',x(i),h-14)}
    }
    line([[10,mid],[end,mid]],'#deecff2b',1)
    c.setLineDash([])
  }
  if(drawing){
    const history:XY[]=[]
    const last=ticks.at(-1)
    if(last){
      // Smooth pixels, including movement between packets. Keep NOW pinned
      // exactly to the latest observation, as on the full-size chart.
      for(let i=0;i<ticks.length-1;i++){
        const q=ticks[i],px=start+(start-10)*(q.time-origin)/20000
        if(px>=0&&px<start)history.push([px,y(clamp(bps(q.price,last.price)-drift,-11,11))])
      }
      history.push([start,mid])
    }
    if(history.length>1){
      c.save();c.beginPath();c.rect(9,top,start,bottom-top);c.clip()
      line(spline(soften(history,[],6.6),.65),white,2.1)
      c.restore()
    }
    c.fillStyle=white;c.beginPath();c.roundRect(start-17,top-5,34,17,4);c.fill()
    c.fillStyle='#0b0f16';c.fillText('NOW',start,top+4)
  }
  const curve=(values:number[])=>spline(values.map((v,i):XY=>[x(i),y(v)]),.75)
  const forecast=curve(points),actual=curve(comparison)
  if(!drawing)deviation(c,forecast,actual,unit)
  c.save();c.shadowColor='#c8ff2e63';c.shadowBlur=ticket?3:7
  line(forecast,lime,ticket?1.7:2.6)
  c.restore()
  if(!drawing)line(actual,white,ticket?1.45:2.1)
  points.forEach((value,i)=>{
    const px=x(i),py=y(value)
    if(!ticket&&!reduced.matches&&(drawing?i===0:i>0)){
      const progress=(ms/650+(drawing?0:5-i))%(drawing?2.8:5)
      if(progress<1){
        c.save();c.globalAlpha=.6*(1-progress)**2
        c.beginPath();c.arc(px,drawing?mid:y(comparison[i]),4+progress*11,0,Math.PI*2)
        c.lineWidth=1.6;c.strokeStyle=drawing?lime:white;c.stroke();c.restore()
      }
    }
    if(drawing){
      const glow=pulse>0?Math.sin(pulse*Math.PI):0
      dot(px,py,8+glow*4,'#c8ff2e1b')
      dot(px,py,4.7+glow,lime)
      dot(px,py,2.5+glow,'#0b0f16')
      if(!i)dot(px,py,1.6,white)
    }else{
      dot(px,py,ticket?2.3:3.7,lime)
      dot(px,y(comparison[i]),ticket?1.8:2.75,white)
    }
  })
}

export function mountGuide(root:HTMLElement,feed:LiveFeed,start:()=>void){
  const $=(id:string)=>root.querySelector<HTMLElement>('#'+id)!
  const error=$('guideError') as HTMLInputElement
  const choices=Array.from(root.querySelectorAll<HTMLButtonElement>('#guideControls .guide-drawing button'))
  const actions=Array.from(root.querySelectorAll<HTMLButtonElement>('#guideControls .guide-relic button'))
  const plots=Array.from(root.querySelectorAll<HTMLCanvasElement>('.guide-plot'))
  const next=$('guideNext'),back=$('guideBack')
  let step=0,request=0,from=presets[0].values,target=from,points=from
  let morphAt=-Infinity,sol:number[]=[]
  const pan=new Drift()
  let last=0,origin=0,base=0,drag:number|undefined
  const paint=(ms:number)=>{
    const t=reduced.matches?1:clamp((ms-morphAt)/260,0,1)
    points=target.map((v,i)=>v+(from[i]-v)*(1-t)**3)
    const ticks=feed.historyFor(SOL.id)
    const quote=ticks.at(-1),dt=reduced.matches?0:ms-last
    let drift=0
    if(!step&&quote){
      origin=historyTime(origin,feed.now(),quote.time,dt)
      drift=pan.step(base?bps(base,quote.price):0,dt)
      base=quote.price
    }else if(step&&!sol.length)sol=sampleSOL(ticks)
    const drawing=step&&sol.length?preview(sol,points,error.valueAsNumber):points
    draw(plots[step],step,drawing,sol,ticks,origin,drift,t,ms)
    last=ms
  }
  function frame(ms:number){
    if(!document.hidden)paint(ms)
    if(!step||!sol.length||step===1&&!reduced.matches)request=requestAnimationFrame(frame)
  }
  function preset(index:number){
    choices.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
    if(index<0)return
    from=points;target=presets[index].values;morphAt=performance.now()
    paint(morphAt)
  }
  choices.forEach((button,i)=>button.onclick=()=>preset(i))
  const trace=plots[0]
  const move=(e:PointerEvent)=>{
    if(!trace.hasPointerCapture(e.pointerId))return
    const box=trace.getBoundingClientRect()
    const at=clamp(Math.round(5*(e.clientX-box.left-box.width*.3)/(box.width*.7-22)),1,5)
    const value=clamp(24*(.5-(e.clientY-box.top-44)/(box.height-77)),-10,10)
    const prior=drag??at
    const v=points[prior]
    target=points.slice()
    for(let i=Math.min(prior,at);i<=Math.max(prior,at);i++)
      target[i]=prior===at?value:v+(value-v)*(i-prior)/(at-prior)
    drag=at
    morphAt=-Infinity
    paint(performance.now())
  }
  trace.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    trace.setPointerCapture(e.pointerId)
    preset(-1)
    drag=undefined
    move(e)
  }
  trace.onpointermove=move
  function syncScore(){
    const avg=error.valueAsNumber
    const value=100*(12-avg)/12
    const grade=tier(Math.round(value*100))
    $('guideBps').textContent=bpsText(avg)+' bps'
    error.setAttribute('aria-valuetext',bpsText(avg)+' basis points')
    error.style.setProperty('--level',((avg-.4)/11.1*100)+'%')
    root.querySelectorAll('.guide-score').forEach(el=>el.textContent=value.toFixed(1)+'%')
    for(const el of root.querySelectorAll<HTMLElement>('.guide-stamp')){
      if(el.dataset.rank===grade)continue
      el.dataset.rank=grade
      el.textContent=grade
      if(!reduced.matches&&step===1)el.animate([{scale:'1.13'},{scale:'1'}],{duration:150,easing:'ease-out'})
    }
    paint(performance.now())
  }
  error.oninput=syncScore
  function previewAction(index:number){
    actions.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
    $('guideAction').innerHTML=index?icon('send',13)+'Transfer':icon('xmark',12)+'Share'
    $('guideStage').toggleAttribute('data-transfer',!!index)
  }
  actions.forEach((button,i)=>button.onclick=()=>previewAction(i))
  function show(n:number){
    cancelAnimationFrame(request)
    step=n
    root.dataset.step=String(step+1)
    $('guideProgress').setAttribute('aria-valuenow',String(step+1))
    $('guideTitle').textContent=steps[step][0]
    $('guideText').textContent=steps[step][1]
    back.hidden=!step
    next.innerHTML=step===2?'Start tracing'+icon('pencil',17):'Next'+icon('right',17)
    if(step)morphAt=-Infinity
    else sol=[]
    paint(performance.now())
    if(step!==2||!sol.length)request=requestAnimationFrame(frame)
  }
  back.onclick=()=>{show(step-1);if(!step)next.focus({preventScroll:true})}
  next.onclick=()=>step===2?start():show(step+1)
  preset(0)
  previewAction(0)
  syncScore()
  show(0)
  const observer=new ResizeObserver(()=>paint(performance.now()))
  observer.observe($('guideStage'))
  return ()=>{cancelAnimationFrame(request);observer.disconnect()}
}
