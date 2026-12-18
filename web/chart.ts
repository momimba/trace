import type {LiveFeed, Tick} from './feed'
import type {RecordState} from './play'
import {Drift,TraceCursor,historyTime,reveal,scatter,pillScale,sonar,spreadColor} from './motion'
import {SignalLock,historyStart,contact,settled} from './entrance'
import {trajectory} from '../shared/scoring.mjs'

import {SPAN,VIEW,bps,clamp,spline,predictionPath,soften,deviation,relative,path,type XY} from './plot'
import {deltaText} from '../shared/display.mjs'
export {bps} from './plot'
const white='#F8FAFC',lime='#C8FF2E'
type Stroke={t:number,price:number}
export type Phase='opening'|'idle'|'drawing'|'ready'|'locking'|'live'|'result'|'VIEWING_RELIC'|'void'|'unknown'
export type Bounds={x0:number,now:number,end:number,top:number,bottom:number}
export function geometry(w:number,h:number):Bounds{
  const x0=w<600?13:24, end=w-(w<600?39:62)
  return {x0,now:Math.round(x0+(end-x0)*(w<600?.403:.44)),end,top:w<600?45:50,bottom:h-(w<600?39:44)}
}
function curve(ctx:CanvasRenderingContext2D,points:XY[],smooth=false){
  path(ctx,smooth?spline(points):points)
}
function knot(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,fill:string,ring='',stroke=1.6){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()
  if(ring){ctx.strokeStyle=ring;ctx.lineWidth=stroke;ctx.stroke()}
}
export class Chart {
  ctx:CanvasRenderingContext2D
  // The synchronous first resize runs before the app has resolved a deep link.
  phase:Phase='opening'
  center=0
  stroke:number[]=[]
  record?:RecordState
  liveTicks:Tick[]=[]
  private width=0
  private height=0
  private history:Tick[]=[]
  private originTime=0
  private pointer=-1
  private raw:Stroke[]=[]
  private t=0
  private dpr=1
  private moved=false
  private feedAtFreeze=0
  private lastFrame=0
  private scrollAt=0
  private previousQuote=0
  private lastHistory:XY[]=[]
  private outgoing?:{at:number,line:XY[]}
  private pan=new Drift()
  private cursor?:TraceCursor
  private deltas:number[]=[]
  private tipMotion=new Drift(.052)
  private previousTip:number|undefined
  private motion=matchMedia('(prefers-reduced-motion: reduce)')
  private tooltip=document.getElementById('inspect')!
  private hover=-1
  private pulseAt=-Infinity
  private pulsePoint=0
  private draft:XY[]=[]
  private dissolve?:{start:number,dust:ReturnType<typeof scatter>}
  private entrance?:SignalLock
  private earlyStroke?:XY[]
  constructor(public canvas:HTMLCanvasElement,private feed:LiveFeed,
              private change:(p:Phase)=>void){
    this.ctx=canvas.getContext('2d')!
    // Do not clear the backing store when a dialog opens at unchanged bounds.
    new ResizeObserver(([{contentRect:r}])=>this.resize(r.width,r.height)).observe(canvas)
    const {width,height}=canvas.getBoundingClientRect()
    this.resize(width,height)
    canvas.addEventListener('pointerdown',this.down)
    canvas.addEventListener('pointermove',this.move)
    canvas.addEventListener('pointerup',this.up)
    canvas.addEventListener('pointercancel',this.cancel)
    canvas.addEventListener('lostpointercapture',this.cancel)
    canvas.addEventListener('keydown',this.key)
    canvas.addEventListener('pointermove',this.inspect)
    canvas.addEventListener('pointerleave',()=>this.hidePoint())
    canvas.addEventListener('blur',()=>this.hidePoint())
    canvas.addEventListener('contextmenu',e=>e.preventDefault())
  }
  get bounds(){return geometry(this.width,this.height)}
  get progress(){return this.earlyStroke?.at(-1)?.[0]??this.stroke.length}
  get frozen(){return this.center>0}
  get base(){return this.center||(this.feed.fresh&&this.feed.quote?.price)||0}
  roundNow(ms:number){return this.cursor?.now(ms)??this.feed.now()}
  private hidePoint(){
    if(this.hover===-1)return
    this.hover=-1;this.tooltip.hidden=true
    this.draw(performance.now())
  }
  private inspect=(e:PointerEvent)=>{
    const r=this.record
    if(!r||r.status!=='SCORED'||!['result','VIEWING_RELIC'].includes(this.phase)||e.pointerType!=='mouse')return
    const {top,bottom,end,x0,now}=this.bounds
    const start=this.originTime?now:x0+7
    const rect=this.canvas.getBoundingClientRect()
    const mx=e.clientX-rect.left,my=e.clientY-rect.top
    if(mx<start-8||mx>end+12||my<top-12||my>bottom+14){this.hidePoint();return}
    const i=clamp(Math.round(5*(mx-start)/(end-start)),0,5)
    if(i===this.hover)return
    this.hover=i
    const {predicted,actual}=relative(r)
    const point=start+(end-start)*i/5
    const note=this.tooltip
    note.innerHTML='<b>'+(i?'+'+(i*4)+'s':'T0')+' · VERIFIED</b>'+
      '<span>Your line <code>'+deltaText(predicted[i*4])+' bps</code></span>'+
      '<span>'+this.feed.asset.ticker+' price <code>'+deltaText(actual[i])+' bps</code></span>'+
      (i&&r.formula===3?'<span>Delta <code>'+deltaText(this.deltas[i-1])+' bps</code></span>':'')
    note.hidden=false
    const px=point+note.offsetWidth+20<this.width?point+14:point-14-note.offsetWidth
    note.style.left=clamp(px,8,this.width-note.offsetWidth-8)+'px'
    const y=(top+bottom)/2-(bottom-top)*(actual[i]+predicted[i*4])/(4*VIEW)
    note.style.top=clamp(y-note.offsetHeight/2,8,this.height-note.offsetHeight-8)+'px'
    this.draw(performance.now())
  }
  private resize(w:number,h:number){
    const dpr=Math.min(devicePixelRatio||1,3)
    if(!w||!h||w===this.width&&h===this.height&&dpr===this.dpr)return
    this.hover=-1;this.tooltip.hidden=true
    this.outgoing=undefined;this.lastHistory=[]
    this.dpr=dpr
    this.width=w;this.height=h
    this.canvas.width=Math.round(w*this.dpr)
    this.canvas.height=Math.round(h*this.dpr)
    this.pan.reset()
    this.previousTip=undefined
    this.tipMotion.reset()
    this.alignEntrance()
    this.draw(performance.now())
  }
  enter(){
    this.entrance=new SignalLock(this.motion,()=>this.finishEntrance())
    this.alignEntrance()
  }
  private alignEntrance(){
    const {now,top,bottom}=this.bounds
    this.entrance?.align(now,(top+bottom)/2)
  }
  private finishEntrance(){
    this.entrance?.finish()
    this.entrance=undefined
  }
  clear(dissolve=false,switching=false){
    this.finishEntrance()
    this.earlyStroke=undefined
    this.outgoing=switching&&!this.motion.matches&&this.lastHistory.length>1?
      {at:performance.now(),line:this.lastHistory}:undefined
    this.lastHistory=[]
    this.dissolve=dissolve&&!this.motion.matches&&this.draft.length>1?
      {start:performance.now(),dust:scatter(this.draft)}:undefined
    this.draft=[]
    this.hover=-1;this.tooltip.hidden=true
    this.pulsePoint=0;this.pulseAt=-Infinity
    this.pointer=-1;this.raw=[];this.center=0;this.stroke=[]
    this.history=[];this.liveTicks=[];this.record=undefined
    delete this.canvas.dataset.bounds
    delete this.canvas.dataset.stroke
    this.t=0;this.originTime=0;this.feedAtFreeze=0
    this.previousQuote=0;this.pan.reset();this.scrollAt=0
    this.previousTip=undefined;this.cursor=undefined;this.deltas=[];this.tipMotion.reset()
  }
  private set(p:Phase){this.phase=p;this.change(p)}
  private anchor(){
    const quote=this.feed.quote!
    this.center=quote.price
    this.originTime=Math.max(quote.time,this.scrollAt)
    this.history=this.feed.history.filter(t=>t.time>=this.originTime-20500)
    this.feedAtFreeze=this.history.length
    this.raw=[{t:0,price:this.center}]
    this.reflect()
  }
  private freeze(){
    this.finishEntrance()
    if(!this.center&&!this.earlyStroke){
      // Input may beat the very first HTTP/WS quote. Save only gesture
      // coordinates (seconds, bps) until a verified price can anchor them.
      if(!this.feed.quote)this.earlyStroke=[[0,0]]
      else if(this.feed.fresh)this.anchor()
      else return false
    }
    this.set('drawing')
    return true
  }
  private reflect(){
    this.canvas.dataset.bounds=[this.center*(1-SPAN/10000),this.center*(1+SPAN/10000)].join(',')
    this.canvas.dataset.stroke=this.stroke.join(',')
  }
  load(r:RecordState,viewing=false){
    if(viewing&&(this.record?.id!==r.id||this.phase!=='VIEWING_RELIC')){
      this.clear()
      this.phase='VIEWING_RELIC'
    }
    if(!this.center){
      this.center=r.center
      this.originTime=0
    }
    if(r.status==='LOCKED'&&this.record?.id!==r.id){
      this.cursor=new TraceCursor(r.t0,this.feed.now(),performance.now())
    }
    if(!viewing&&this.record?.id===r.id&&r.accepted>this.record.accepted&&r.accepted>1){
      this.pulseAt=performance.now()
      this.pulsePoint=r.accepted-1
    }
    this.record=r
    this.deltas=trajectory(r).deltas
    this.stroke=r.stroke.slice()
    this.reflect()
  }
  private down=(e:PointerEvent)=>{
    if(!['idle','drawing'].includes(this.phase)||!e.isPrimary||e.button!==0||this.pointer!==-1)return
    if(!this.freeze())return
    this.canvas.setPointerCapture(e.pointerId)
    this.pointer=e.pointerId
    this.moved=false
    e.preventDefault()
  }
  private move=(e:PointerEvent)=>{
    if(this.phase!=='drawing'||e.pointerId!==this.pointer)return
    this.moved=true
    const events=e.getCoalescedEvents?.()
    for(const ev of events?.length?events:[e])this.extend(ev,false)
  }
  private up=(e:PointerEvent)=>{
    if(this.phase!=='drawing'||e.pointerId!==this.pointer)return
    if(this.moved)this.extend(e,true)
    this.pointer=-1
    if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId)
    if(this.stroke.length===20)this.set('ready')
    else this.change('drawing')
  }
  private cancel=(e:PointerEvent)=>{
    if(this.phase!=='drawing'||e.pointerId!==this.pointer)return
    this.pointer=-1
    if(this.stroke.length===20)this.set('ready')
  }
  private extend(e:PointerEvent,last:boolean){
    const rect=this.canvas.getBoundingClientRect(),{now,end,top,bottom}=this.bounds
    let t=clamp(((e.clientX-rect.left)*this.width/rect.width-now)/(end-now)*20,0,20)
    if(last&&t>=18.55)t=20
    const ahead=e.pointerType==='touch'?Math.min(13,(bottom-top)*.036):0
    const y=clamp(((e.clientY-rect.top)*this.height/rect.height-top-ahead)/(bottom-top),0,1)
    this.append(t,clamp((1-2*y)*VIEW,-SPAN,SPAN))
  }
  // Resample ONLY the user's input. The locked, displayed & shared stroke
  // has the same 20 prices. Oracle observations are never resampled here.
  private append(t:number,move:number){
    if(this.earlyStroke){
      if(t>this.earlyStroke.at(-1)![0])this.earlyStroke.push([t,move])
      return
    }
    const price=Math.round(this.center*(1+move/10000))
    const prev=this.raw.at(-1)!
    if(t<=prev.t||prev.t>=20)return
    this.raw.push({t,price})
    while(this.stroke.length<Math.floor(t)){
      const f=(this.stroke.length+1-prev.t)/(t-prev.t)
      this.stroke.push(Math.round(prev.price+(price-prev.price)*f))
    }
    this.t=t
    this.reflect()
  }
  private key=(e:KeyboardEvent)=>{
    if(!['idle','drawing'].includes(this.phase))return
    if(!['ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
    e.preventDefault()
    if(!this.freeze())return
    const cur=this.earlyStroke?.at(-1)?.[1]??bps(this.stroke.at(-1)??this.center,this.center)
    const move=e.key==='ArrowRight'?0:e.key==='ArrowUp'?2:-2
    const next=clamp(cur+move,-SPAN,SPAN)
    this.append(Math.min(20,(this.earlyStroke?.at(-1)?.[0]??this.t)+4),next)
    if(this.stroke.length===20)this.set('ready')
  }
  draw(ms:number){
    const ctx=this.ctx,w=this.width,h=this.height
    if(!w||!h)return
    if(this.earlyStroke&&this.feed.fresh){
      const points=this.earlyStroke
      this.earlyStroke=undefined
      this.anchor()
      for(const [t,move] of points)this.append(t,move)
      if(this.stroke.length===20&&this.pointer===-1)this.set('ready')
    }
    const historyReady=this.feed.history.length>3&&this.feed.history.at(-1)!.time-this.feed.history[0].time>=18000
    if(historyReady!==(this.canvas.dataset.historyReady==='true'))this.canvas.dataset.historyReady=String(historyReady)
    const {x0,end,top,bottom}=this.bounds
    const receiptOnly=!!this.record&&!this.originTime
    const now=receiptOnly?x0+7:this.bounds.now
    const animate=!this.motion.matches
    // A media query can already match during paint before the browser
    // delivers its change event. Settle the canvas on that same frame.
    const intro=animate&&this.entrance?this.entrance.frame(ms):settled
    if(this.entrance&&intro>=settled)this.finishEntrance()
    const preview=this.phase==='idle'?this.feed.historyPreview:undefined
    const mid=(top+bottom)/2,base=this.base||preview?.price||0,small=w<600
    const x=(t:number)=>now+t/20*(t<0?now-x0:end-now)
    const unit=(bottom-top)/(2*VIEW)
    const atBps=(v:number)=>mid-clamp(v,-VIEW,VIEW)*unit
    const y=(p:number)=>atBps(bps(p,base))
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0)
    ctx.clearRect(0,0,w,h)
    if(this.phase==='opening')return
    ctx.lineJoin='round';ctx.lineCap='round'
    const line=(pts:XY[],color:string|CanvasGradient,size=1,dash:number[]=[],smooth=false)=>{
      ctx.beginPath();curve(ctx,pts,smooth);ctx.strokeStyle=color;ctx.lineWidth=size;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])
    }
    const label=(txt:string,px:number,py:number,color='#838b98',size=small?10:12,align:CanvasTextAlign='center',delay=0)=>{
      if(delay&&intro<delay)return
      const progress=delay?clamp((intro-delay)/105,0,1):1
      ctx.fillStyle=color;ctx.font='500 '+size+'px "IBM Plex Mono"';ctx.textBaseline='middle'
      if(progress<1)ctx.globalAlpha=progress
      ctx.textAlign=align;ctx.fillText(txt,px,py+4*(1-progress)**3)
      if(progress<1)ctx.globalAlpha=1
    }
    const pill=(txt:string,px:number,py:number,bg:string,ink:string,fs:number,scale?:number)=>{
      ctx.font='600 '+fs+'px "IBM Plex Mono"'
      const width=ctx.measureText(txt).width+18
      ctx.save()
      if(scale!==undefined){
        px=clamp(px,x0+width/2+3,end-width/2-3)
        py=clamp(py,top+16,bottom-16)
        ctx.translate(px,py)
        ctx.scale(scale,scale)
        ctx.translate(-px,-py)
      }
      ctx.fillStyle=bg;ctx.beginPath()
      ctx.roundRect(px-width/2,py-10,width,20,scale===undefined?5:10);ctx.fill()
      if(scale!==undefined){ctx.strokeStyle='rgba(255,255,255,0.16)';ctx.lineWidth=1;ctx.stroke()}
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink
      ctx.fillText(txt,px,py+.5)
      ctx.restore()
    }
    const nowColor=this.phase==='idle'||this.phase==='drawing'?white:'#b4bdc7'
    for(let b=-12;b<=12;b+=4){
      const pos=atBps(b)
      line([[x0,pos],[end,pos]],b===0?'#68738280':'#e5eefa12',1,b===0?[4,5]:[])
      label((b>0?'+':'')+b,end+(small?10:17),pos,b===0?'#d9dfe7':'#85909f',small?10:12,'left',300+(12-b)/4*18)
    }
    label('BPS',end+(small?9:17),top-24,'#7f8a98',small?9:11,'left',282)
    if(this.hover!==0)line([[now,top-12],[now,bottom+4]],'#a8b2c494',1,[4,5])
    const pillX=receiptOnly?Math.max(now,24):now
    pill(this.record?'T0':'NOW',pillX,top-23,nowColor,'#080a0e',small?10:11)
    ctx.beginPath();curve(ctx,[[pillX-4,top-14],[pillX,top-10],[pillX+4,top-14]])
    ctx.fillStyle=nowColor;ctx.fill()
    if(!base&&!this.earlyStroke&&intro>=settled&&this.feed.quote){
      const waiting='Waiting for '+this.feed.asset.ticker+'/USD…'
      ctx.fillStyle='#0b0f15'
      ctx.fillRect(w/2-89,mid-13,178,26)
      label(waiting,w/2,mid,'#bfc9d3',12)
      return
    }
    // Slow first load: leave the completed gesture guide and NOW in place.
    // The left side remains empty until there are actual samples to plot.
    if(!base&&!this.earlyStroke&&intro>=settled)label('Syncing…',(x0+now)/2,mid-16)
    if(this.originTime&&this.history.length===this.feedAtFreeze&&this.feed.history[0]?.time<this.history[0]?.time){
      const older=this.feed.history.filter(t=>t.time>=this.originTime-20500&&t.time<this.history[0].time)
      if(older.length)this.history=[...older,...this.history]
    }
    const dt=ms-this.lastFrame
    this.lastFrame=ms
    const wall=this.feed.now()
    // Slide history by elapsed display time, even between websocket messages.
    // NOW, zero bps and the market quote coincide throughout. Only the pixels
    // to the left of the divider ease into place when a new price arrives.
    if(base&&!this.center&&!this.earlyStroke){
      this.scrollAt=historyTime(this.scrollAt,wall,(this.feed.quote??preview)!.time,animate?dt:0)
    }
    const shift=base&&this.previousQuote&&!this.center?bps(this.previousQuote,base)*unit:0
    this.previousQuote=base
    const drift=animate?this.pan.step(shift,dt):0
    const origin=this.center?this.originTime:this.scrollAt
    const past=this.center||this.earlyStroke?this.history:base?this.feed.history:[]
    let prior:XY[]=[]
    for(let i=0;i<past.length-1;i++){
      const a=past[i]
      if(a.time<origin-20200||a.time>origin)continue
      prior.push([x((a.time-origin)/1000),clamp(mid-bps(a.price,base)*unit+drift,top,bottom)])
    }
    if(past.length)prior.push([now,mid])
    prior=spline(soften(prior,[],clamp((now-x0)/20*.68,6.6,17)),1.6)
    const r=this.record
    const data=r?relative(r):undefined
    const projection:XY[]=this.earlyStroke?this.earlyStroke.map(([t,b])=>[x(t),atBps(b)]):
      data?data.predicted.map((v,i)=>[x(i),atBps(v)]):
      [[now,mid],...this.stroke.map((p,i):XY=>[x(i+1),y(p)])]
    if(this.phase==='drawing'&&this.t>this.stroke.length)projection.push([x(this.t),y(this.raw.at(-1)!.price)])
    const forecast=predictionPath(projection,small?.8:1.5)
    if(this.phase==='drawing'||this.phase==='ready')this.draft=forecast
    const pins:XY[]=data?.actual.map((v,i)=>[x(i*4),atBps(v)])??[]
    const tracking=this.phase==='live'&&!!this.cursor
    const live=tracking&&r?.status==='LOCKED'
    const done=Math.max(0,(r?.accepted??0)-1)
    const edge=this.phase==='live'&&this.cursor?this.cursor.advance(ms):0
    let actual:Stroke[]=[]
    if(r&&data&&r.accepted){
      if(live){
        const ticks=this.feed.history.filter(q=>q.time>r.t0*1000&&q.time<(r.t0+20)*1000)
        if(ticks.length)this.liveTicks=ticks.slice()
      }
      actual=this.liveTicks.map(q=>({t:q.time/1000-r.t0,price:q.price}))
      for(let i=0;i<r.accepted;i++)actual.push({t:i*4,price:r.actual[i]})
      actual.sort((a,b)=>a.t-b.t)
    }
    const raw:XY[]=actual.map(a=>[x(a.t),atBps(bps(a.price,data!.origin))])
    if(live&&raw.length){
      const position=x(Math.min(edge,20000)/1000)
      reveal(raw,position)
      // The playhead moves on ER time even between packets. Extend only
      // the last observed screen height, never the history or proof data.
      if(raw.length&&raw.at(-1)![0]<position)raw.push([position,raw.at(-1)![1]])
      const tip=raw.at(-1)
      if(tip&&animate){
        const target=tip[1]
        const remaining=this.tipMotion.step((this.previousTip??target)-target,dt)
        this.previousTip=target
        tip[1]=clamp(target+remaining,top,bottom)
      }
    }
    const real=spline(soften(raw,pins,clamp((end-now)/20*.65,7,18)),1.55)
    // The light follows time, even while the first T0 receipt is in flight.
    // No white price path exists before that receipt. The light coasts
    // through the last gridline while plotted data stops exactly at +20s.
    const cursor=tracking?x(edge/1000):undefined
    const headOpacity=animate?clamp((20220-edge)/220,0,1):Number(edge<=20000)
    // The final delta fades quickly if confirmation is still pending.
    const age=Math.max(0,ms-this.pulseAt)
    const flash=age/(this.pulsePoint===5?340:1040)
    let order=0
    for(const t of [-20,-15,-10,-5,4,8,12,16,20]){
      if(t<0&&receiptOnly||small&&[-15,-5].includes(t))continue
      const pos=x(t)
      if(t!==-20&&this.hover!==t/4){
        line([[pos,top],[pos,bottom]],t>0?'#d7e6c52d':'#e5eefa0e',1,t>0?[2,6]:[])
        const crossing=edge-t*1000
        if(animate&&this.phase==='live'&&t>0&&crossing>=-250&&crossing<160){
          ctx.save()
          ctx.globalAlpha=.54*(crossing<0?1+crossing/250:1-crossing/160)
          line([[pos,top],[pos,bottom]],white,1,[2,6])
          if(crossing>=0){
            const length=(bottom-top)*.34
            const y=top+(bottom-top+length)*crossing/160
            const sheen=ctx.createLinearGradient(0,y-length,0,y+3)
            sheen.addColorStop(0,'#defbff00')
            sheen.addColorStop(.9,'#defbffcc')
            sheen.addColorStop(.97,white)
            sheen.addColorStop(1,'#ffffff00')
            ctx.globalAlpha=1
            ctx.shadowColor='#bcf4ff';ctx.shadowBlur=4
            line([[pos,top],[pos,bottom]],sheen,1.35)
          }
          ctx.restore()
        }
      }
      const tint=t<=0?'#7d8897':done*4>=t?lime:'#5A6577'
      const pulse=animate&&t===this.pulsePoint*4&&flash>=0&&flash<.45?Math.sin(flash*Math.PI/.45):0
      if(pulse){ctx.shadowColor=lime;ctx.shadowBlur=pulse*7}
      label((t>0?'+':'')+t+'s',pos,bottom+21,tint,(small?10.5:12)+pulse*1.35,t===-20?'left':'center',245+order++*18)
      if(pulse)ctx.shadowBlur=0
    }
    ctx.save()
    ctx.beginPath();ctx.rect(x0-3,top-10,end-x0+(this.phase==='idle'?32:11),bottom-top+20);ctx.clip()
    // Reveal only disposable screen vertices. No synthetic price history:
    // where data hasn't arrived yet the acquisition spark scans the zero axis.
    const scan=x0+(now-x0)*clamp((intro-historyStart)/(contact-historyStart),0,1)
    if(intro<contact)reveal(prior,scan)
    if(prior.length>1&&!receiptOnly){
      this.lastHistory=prior
      ctx.save()
      if(this.outgoing){
        const progress=clamp((ms-this.outgoing.at)/120,0,1)
        if(progress===1||this.phase!=='idle'||!animate)this.outgoing=undefined
        else{
          // Cross-fade just the historical pixels. The new quote, its zero
          // point, grid and sketch input are live from the first frame.
          const alpha=.48*(1-progress)**2
          ctx.globalAlpha=alpha
          line(this.outgoing.line,white,small?2.1:2.55)
          ctx.globalAlpha=1-alpha
        }
      }
      const wash=ctx.createLinearGradient(0,top,0,bottom)
      wash.addColorStop(0,'#e1efff2b');wash.addColorStop(.58,'#b0c7f312');wash.addColorStop(1,'#91a3bd00')
      ctx.beginPath();curve(ctx,prior);ctx.lineTo(prior.at(-1)![0],bottom);ctx.lineTo(prior[0][0],bottom)
      ctx.closePath();ctx.fillStyle=wash;ctx.fill()
      line(prior,white,small?2.1:2.55)
      ctx.restore()
    }
    if(intro>=historyStart&&intro<contact){
      const [px,py]=prior.at(-1)??[scan,mid]
      const tail=ctx.createLinearGradient(px-22,0,px,0)
      tail.addColorStop(0,'#ffffff00');tail.addColorStop(1,white)
      line([[px-22,py],[px,py]],tail,1)
      line([[px,py-5],[px,py+5]],white,1)
      knot(ctx,px,py,2.7,'#fff')
    }
    if(this.phase==='idle'&&intro>=contact){
      // Bring the guide back behind the dissolving stroke, without holding
      // input or drawing a second full-strength line through the particles.
      ctx.save()
      if(this.dissolve&&animate)ctx.globalAlpha=clamp((ms-this.dissolve.start-45)/205,0,1)
      const hint:XY[]=[[0,0],[1,.9],[3.6,4.7],[5.3,4.1],[8,-1.7],[9.2,-1.3],[11.9,3.8],[13,4.2],[15.4,2.6],[18.4,6.7],[20,5.25]]
      const ghost=spline(hint.map(([t,b]):XY=>[x(t),atBps(b)]))
      if(intro<settled){
        const u=(intro-contact)/(settled-contact)
        reveal(ghost,now+(end-now)*u*(1.3-.3*u))
      }
      const speed=4200
      const pass=animate?(ms%speed)/speed:1
      ctx.lineDashOffset=animate?-ms/98:0
      line(ghost,'#c8ff2eb8',small?2:2.45,[small?5:7,small?6:8])
      ctx.lineDashOffset=0
      if(animate&&intro>=settled&&pass<.78){
        ctx.save()
        const beam=now+(end-now)*(pass/.78)
        const light=ctx.createLinearGradient(beam-(end-now)*.28,0,beam+4,0)
        light.addColorStop(0,'#c8ff2e00');light.addColorStop(.92,'#c8ff2ec0');light.addColorStop(1,'#c8ff2e00')
        ctx.shadowColor='#c8ff2e88';ctx.shadowBlur=6
        ctx.lineDashOffset=-ms/98;line(ghost,light,small?2.4:2.9,[small?5:7,small?6:8])
        ctx.restore()
      }
      const [px,py]=ghost.at(-1)!
      ctx.save()
      ctx.translate(px-1,py+(animate?Math.sin(ms/580)*2*clamp((intro-770)/80,0,1):0))
      const scale=small?.84:1.04
      ctx.scale(scale,scale)
      if(intro>=settled){ctx.shadowColor='#b8f82c44';ctx.shadowBlur=9}
      ctx.fillStyle=lime
      ctx.beginPath();curve(ctx,[[0,0],[2,-7],[15,-20],[21,-14],[8,-1]])
      ctx.closePath();ctx.fill()
      ctx.beginPath();curve(ctx,[[16.5,-21.5],[19.4,-24.4],[25.4,-18.4],[22.5,-15.5]])
      ctx.closePath();ctx.fill()
      ctx.restore()
      // Resolve the text width before the first visible paint. Drawing it
      // at zero alpha can leave WebKit showing only the arrow on first load.
      if(intro>705){
        const cx=x(9.8),cy=atBps(-5.4)
        ctx.globalAlpha*=clamp((intro-705)/100,0,1)
        ctx.font='600 '+(small?14:18)+'px "Instrument Sans"'
        ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle=lime
        const tip='Draw here'
        const sx=cx+ctx.measureText(tip).width/2+(animate?Math.sin(ms/540)*2:0)
        ctx.fillText(tip,cx-7,cy)
        line([[sx,cy],[sx+13,cy],[sx+8,cy-5]],lime,1.7);line([[sx+13,cy],[sx+8,cy+5]],lime,1.7)
      }
      ctx.restore()
    }
    if(this.stroke.length===20)deviation(ctx,forecast,real,unit)
    if(cursor!==undefined&&cursor>now+1&&headOpacity){
      ctx.globalAlpha=headOpacity
      const beam=ctx.createLinearGradient(cursor-9,0,cursor+9,0)
      beam.addColorStop(0,'#e3efff00');beam.addColorStop(.5,'#e3efff13');beam.addColorStop(1,'#e3efff00')
      ctx.fillStyle=beam;ctx.fillRect(cursor-9,top,18,bottom-top)
      line([[cursor,top],[cursor,bottom]],'#ecf3ff70',1)
      ctx.globalAlpha=1
    }
    if(this.hover>=0){
      const px=x(this.hover*4)
      line([[px,top],[px,bottom]],'#ecf3ff66',1)
    }
    const head:XY=[cursor??now,real.at(-1)?.[1]??mid]
    if(tracking&&headOpacity&&Math.abs(head[1]-mid)>1){
      ctx.globalAlpha=headOpacity*clamp((Math.abs(head[1]-mid)-1)/6,0,1)
      line([[x0,head[1]],[end,head[1]]],'#edf2f84a',1,[3,6])
      ctx.globalAlpha=1
    }
    if(forecast.length>1){
      ctx.save();ctx.shadowColor='#c8ff2e3b';ctx.shadowBlur=9
      line(forecast,lime,small?2.65:3)
      ctx.restore()
    }
    if(real.length>1)line(real,white,small?2.15:2.45)
    // End the plot clip before drawing impacts. A full sonar circle needs
    // room in the axis gutter for the +20s point and on large moves.
    ctx.restore()
    ctx.save()
    const impact=this.phase==='live'&&this.pulsePoint>0&&flash<1&&this.hover===-1
    const delta=this.deltas[this.pulsePoint-1]
    const tint=spreadColor(delta)
    if(impact&&animate&&age<220){
      const target=projection[4*this.pulsePoint],spot=pins[this.pulsePoint]
      if(target&&spot){
        ctx.save()
        const fade=1-age/220
        ctx.globalAlpha=fade
        ctx.shadowColor=tint;ctx.shadowBlur=6
        line([target,spot],tint,2.2)
        ctx.shadowBlur=0
        line([target,spot],white,.75)
        knot(ctx,...spot,4+19*sonar(age),'transparent',tint,1+fade)
        ctx.restore()
      }
    }
    for(let i=1;i<=5&&!this.earlyStroke;i++){
      const target=projection[i*4],observed=pins[i],selected=this.hover===i
      if(!target)continue
      if(i<=done||!r){
        knot(ctx,...target,selected?5.8:small?3.7:4.5,'#0b1115',lime,2)
      }else knot(ctx,...target,small?2.9:3.65,'#12171e',lime,1.45)
      if(observed)knot(ctx,...observed,selected?5.25:3.35,white,'#07090d',1.35)
    }
    if(r?.accepted){
      knot(ctx,now,mid,this.hover===0?6.6:5,'#0b1115',lime,1.8)
      knot(ctx,now,mid,2.4,white)
    }
    if(impact){
      const i=this.pulsePoint,p=projection[4*i],spot=pins[i]
      if(p&&spot){
        ctx.save()
        const above=Math.min(p[1],spot[1])-top>42
        const baseY=above?Math.min(p[1],spot[1])-25:Math.max(p[1],spot[1])+25
        const pop=animate?pillScale(age):1
        ctx.globalAlpha=animate?clamp((1-flash)*4,0,1):1
        pill(deltaText(delta)+' bps',p[0],baseY,'rgba(10,14,20,0.95)',tint,small?10:11,pop)
        ctx.restore()
      }
    }
    if(!r||tracking&&headOpacity){
      ctx.globalAlpha=headOpacity
      const t=animate?(ms%1450)/1450:.18
      const halo=ctx.createRadialGradient(...head,1,...head,18)
      halo.addColorStop(0,'#ffffff8c');halo.addColorStop(.48,'#ecf6ff26');halo.addColorStop(1,'#ecf6ff00')
      ctx.fillStyle=halo;ctx.fillRect(head[0]-18,head[1]-18,36,36)
      if(intro>=settled){
        knot(ctx,...head,7+12*t,'transparent','rgba(248,250,252,'+(.35*(1-t))+')',1)
      }else if(intro>=contact){
        const pulse=intro-contact
        ctx.globalAlpha=clamp(1-pulse/220,0,1)
        knot(ctx,...head,7+18*sonar(pulse),'transparent',lime,1.8)
        ctx.globalAlpha=1
      }
      knot(ctx,...head,5.5,white,'#0b1016',1.65)
    }
    ctx.restore()
    if(this.dissolve){
      const t=clamp((ms-this.dissolve.start)/250,0,1)
      if(t>=1||!animate)this.dissolve=undefined
      else{
        const drift=t*(2-t)
        ctx.save()
        ctx.fillStyle=lime
        ctx.globalAlpha=1-t*t
        for(const point of this.dissolve.dust){
          const size=point.size*(1-.5*t)
          ctx.fillRect(point.x+point.dx*drift-size/2,point.y+point.dy*drift-size/2,size,size)
        }
        ctx.restore()
      }
    }
    const latest=actual[Math.min(raw.length,actual.length)-1]
    const dev=latest&&data?bps(latest.price,data.origin):0
    if(Math.abs(dev)>VIEW){
      const py=dev>0?top:bottom,amount=Math.abs(dev)-VIEW
      const txt='BREAKOUT '+deltaText(Math.sign(dev)*amount)+' bps'
      // Keep clipped prices and their nodes visible under the label.
      const size=Math.min(11,(end-pillX-43)/(.61*txt.length))
      ctx.font='600 '+size+'px "IBM Plex Mono"'
      pill(txt,end-ctx.measureText(txt).width/2-9,top-23,white,'#08090c',size)
      const tip=real.at(-1)?.[0]??now
      const sign=dev>0?1:-1
      line([[tip-4,py+sign*7],[tip,py+sign*3],[tip+4,py+sign*7]],white,1.4)
    }
  }
}
