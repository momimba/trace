import {LIMIT,TICKS} from '../duel/contract.mjs'
import {VIEW,SPAN,clamp,path,predictionPath,bps,deviation,spline,type XY} from './plot'
import {TraceCursor,sonar,pillScale,spreadColor,reveal as clip} from './motion'
import {MarketTrail,Impacts,revealProgress} from './duel-motion'
import type {DuelFeed} from './duel-feed'
import type {Tick} from './feed'
import type {Match} from './duel-types'

const you='#C8FF2E',opponent='#38BDF8',market='#FFFFFF',paper='#0b0f15'
const axes=(w:number,h:number)=>{
  const left=w<600?20:38,right=w-(w<600?42:66)
  const top=h<250?20:34,base=h-(h<250?31:46),mid=(top+base)/2
  return {left,right,top,base,mid,x:(t:number)=>left+t*(right-left)/20,y:(b:number)=>mid-b*(base-top)/(2*VIEW)}
}

export class DuelChart {
  draft:number[]=[]
  selected=1
  locked=false
  private state?:Match
  private ctx:CanvasRenderingContext2D
  private w=0
  private h=0
  private contact=-1
  private last:XY=[0,0]
  private motion=matchMedia('(prefers-reduced-motion: reduce)')
  private frame=0
  private trail=new MarketTrail()
  private cursor?:TraceCursor
  private ticks:readonly Tick[]=[]
  private frozen=false
  elapsed(ms=performance.now()){return this.cursor?.advance(ms)??0}
  private impacts=new Impacts()
  private pulses:{point:number,at:number}[]=[]
  private trace?:{at:number,decisive:number,light:(n:number)=>void,complete:()=>void}
  private from=1
  private movedAt=-Infinity
  private exampleAt=Infinity
  private lastProgress=-1
  private curve?:{w:number,h:number,moves:number[],line:XY[]}
  private updateImpacts(r:Match){
    if(r.phase!=='live'&&r.phase!=='result')return
    const accepted=r.result?.records[0].accepted??r.actual?.length??0
    const points=this.impacts.advance(accepted)
    if(!points.length||document.hidden)return
    this.canvas.dataset.checkpoint=String(points.at(-1))
    this.pulses.push(...points.map(point=>({point,at:performance.now()})))
    this.hit?.()
  }
  present(m:Match,decisive:number,animate:boolean,light:(n:number)=>void,complete:()=>void){
    this.lastProgress=-1
    this.trace={at:animate&&!this.motion.matches&&!document.hidden?performance.now():-Infinity,decisive,light,complete}
    this.set(m)
  }
  private crossed=0
  constructor(private canvas:HTMLCanvasElement,private feed:DuelFeed|undefined,private change:()=>void,private inspect:(i:number)=>void,private hit?:()=>void,private crossing?:(i:number)=>void){
    this.ctx=canvas.getContext('2d')!
    this.motion.addEventListener('change',()=>this.paint())
    // The full-screen plot changes size with the stage, viewport or fonts.
    // Read layout only once per frame after these changes have settled.
    let queued=0
    const resize=()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;this.resize()})}
    window.addEventListener('resize',resize)
    window.visualViewport?.addEventListener('resize',resize)
    new ResizeObserver(resize).observe(canvas)
    document.fonts.ready.then(resize)
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      if(this.state?.phase==='result'){canvas.setPointerCapture(e.pointerId);this.pick(e);return}
      if(!this.drawing||this.contact!==-1)return
      this.contact=e.pointerId
      this.dismissExample()
      canvas.setPointerCapture(e.pointerId)
      e.preventDefault()
    }
    canvas.onpointermove=e=>{
      if(this.state?.phase==='result'&&canvas.hasPointerCapture(e.pointerId)){this.pick(e);return}
      if(this.contact!==e.pointerId||!this.drawing)return
      const events=e.getCoalescedEvents?.()
      for(const event of events?.length?events:[e])this.extend(event,false)
    }
    const release=()=>{
      if(this.contact===-1)return
      this.contact=-1
      if(!this.drawing)return
      if(this.last[0])this.change()
      else this.clear()
    }
    canvas.onpointerup=e=>{
      if(this.contact===e.pointerId){
        if(this.drawing&&this.last[0])this.extend(e,true)
        release()
        if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
      }
    }
    canvas.onlostpointercapture=canvas.onpointercancel=release
    canvas.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return
      e.preventDefault()
      if(this.state?.phase==='result'){
        this.select(clamp(this.selected+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1),1,5))
      }else if(this.drawing&&e.key!=='ArrowLeft'){
        const delta=e.key==='ArrowRight'?0:e.key==='ArrowUp'?2:-2
        this.append(Math.min(20,this.last[0]+4),clamp(this.last[1]+delta*TICKS,-LIMIT,LIMIT))
      }
    }
    canvas.oncontextmenu=e=>e.preventDefault()
  }
  private get drawing(){return this.state?.phase==='drawing'&&!this.state.mine&&!this.locked&&this.draft.length<20}
  private pick(e:PointerEvent){
    const {left,right}=axes(this.w,this.h)
    const p=(e.clientX-this.canvas.getBoundingClientRect().left-left)/(right-left)
    const i=clamp(Math.round(p*5),1,5)
    if(i!==this.selected)this.select(i)
  }
  private focus(ms:number){
    const t=this.motion.matches?1:sonar(ms-this.movedAt)
    return this.from+(this.selected-this.from)*t
  }
  select(i:number,glide=true){
    if(this.trace||i<1||i>5||!Number.isInteger(i))return
    const ms=performance.now()
    this.from=this.focus(ms)
    this.movedAt=glide&&this.selected!==i?ms:-Infinity
    this.selected=i
    this.inspect(i)
    this.paint()
  }
  private dismissExample(){
    if(this.exampleAt!==Infinity)return
    this.exampleAt=performance.now()
    this.change()
    this.frame=requestAnimationFrame(this.paint)
  }
  get blank(){return this.exampleAt===Infinity}
  get unfinished(){return this.contact===-1&&this.last[0]>0&&this.draft.length<20}
  private extend(e:PointerEvent,last:boolean){
    const {left,right,top,base,mid}=axes(this.w,this.h)
    const rect=this.canvas.getBoundingClientRect()
    const time=clamp(20*(e.clientX-rect.left-left)/(right-left),0,20)
    const lead=e.pointerType==='touch'?Math.min(11,(base-top)*.03):0
    const raw=(mid-e.clientY+rect.top+lead)*VIEW*2/(base-top)
    this.append(last&&time>18.5?20:time,Math.round(TICKS*clamp(raw,-SPAN,SPAN)))
  }
  // Resample user gestures only. No drawing coordinate enters the oracle.
  private append(t:number,value:number){
    const [prev,v]=this.last
    if(t<=prev)return
    this.dismissExample()
    while(this.draft.length<Math.floor(t)){
      this.draft.push(Math.round(v+(value-v)*(this.draft.length+1-prev)/(t-prev)))
    }
    this.last=[t,value]
    this.change()
    this.paint()
  }
  clear(){
    if(!this.state||this.state.phase!=='drawing'||this.state.mine||this.locked)return
    this.last=[0,0]
    this.exampleAt=Infinity
    this.draft=[]
    this.change()
    this.paint()
  }
  set(r:Match){
    if(r.phase==='live'&&r.t0&&!this.cursor&&this.feed){
      this.cursor=new TraceCursor(r.t0,this.feed.now(),performance.now())
    }
    this.updateImpacts(r)
    this.state=r
    const result=r.phase==='result'
    this.canvas.tabIndex=result||this.drawing?0:-1
    this.canvas.setAttribute('role',result||this.drawing?'application':'img')
    this.canvas.setAttribute('aria-label',result?'SOL/USD and both predictions. Use left and right to inspect the five checkpoints.':
      this.drawing?'Draw from T0 to 20 seconds. Up, down or right advances four seconds.':'Your locked SOL/USD prediction')
    this.resize()
  }
  private resize(){
    const {width:w,height:h}=this.canvas.getBoundingClientRect()
    const {right,left,top,base}=axes(w,h)
    if(!(right>left&&base>top)){this.w=this.h=0;return}
    const dpr=Math.min(devicePixelRatio||1,3)
    const width=Math.round(w*dpr),height=Math.round(h*dpr)
    if(w!==this.w||h!==this.h||width!==this.canvas.width||height!==this.canvas.height){
      this.w=w;this.h=h
      this.canvas.width=width
      this.canvas.height=height
      this.ctx.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0)
    }
    this.paint()
  }
  private halo(p:XY,color:string,r:number,strength=1){
    const c=this.ctx
    const g=c.createRadialGradient(...p,1,...p,r)
    g.addColorStop(0,color+'b0');g.addColorStop(.42,color+'38');g.addColorStop(1,color+'00')
    c.save();c.globalAlpha*=strength;c.fillStyle=g
    c.fillRect(p[0]-r,p[1]-r,2*r,2*r);c.restore()
  }
  private impact(p:XY,to:number,error:number,age:number,hold:number){
    const c=this.ctx,small=this.w<600
    const tint=spreadColor(error),[x,y]=p,still=this.motion.matches
    const fade=still?1:clamp((hold-age)/180,0,1)
    c.save()
    c.globalAlpha=fade
    c.strokeStyle=tint;c.lineWidth=1.6
    c.shadowColor=tint;c.shadowBlur=6
    c.beginPath();c.moveTo(x,y);c.lineTo(x,to);c.stroke()
    c.shadowBlur=0
    if(!still&&age<440){
      this.halo(p,'#FFFFFF',19,1-age/440)
      c.globalAlpha*=1-age/440;c.beginPath();c.arc(x,y,5+23*sonar(age*.5),0,2*Math.PI)
      c.lineWidth=1.8;c.strokeStyle='#ffffff';c.stroke()
      c.globalAlpha=fade
    }
    const label=error.toFixed(1)+' bps'
    c.font='600 '+(small?11:12)+'px "IBM Plex Mono"'
    const width=c.measureText(label).width+18
    const above=Math.min(y,to)-28,below=Math.max(y,to)+28
    const cy=clamp(above>35?above:below,20,this.h-36)
    const cx=clamp(x,width/2+6,this.w-width/2-6)
    c.translate(cx,cy)
    const s=still?1:pillScale(age)
    c.scale(s,s)
    c.beginPath();c.roundRect(-width/2,-12,width,24,7)
    c.fillStyle='#0a0e14f5';c.fill()
    c.strokeStyle=tint+'70';c.lineWidth=1;c.stroke()
    c.textAlign='center';c.textBaseline='middle'
    c.fillStyle=tint;c.fillText(label,0,0)
    c.restore()
  }
  paint=()=>{
    cancelAnimationFrame(this.frame)
    const m=this.state,c=this.ctx,w=this.w,h=this.h
    if(!m||!w||!h)return
    const {left,right,mid,top,base,x,y}=axes(w,h),small=w<600
    const within=([px,py]:XY):XY=>[px,clamp(py,top,base)]
    const result=m.result,done=!!result,live=m.phase==='live'
    const actual=result?.records[0].actual??m.actual??[]
    const offsets=m.mine??this.draft
    const mine=offsets.map(n=>n/TICKS)
    const rival=result?.locks[1-m.seat].offsets.map(n=>n/TICKS)
    const ms=performance.now(),animated=!this.motion.matches
    const trace=this.trace
    const progress=trace&&animated?revealProgress(ms-trace.at):1
    if(trace){
      const reached=progress>=1?5:Math.min(4,Math.floor(progress*5))
      if(this.lastProgress!==reached){this.lastProgress=reached;trace.light(reached)}
      if(progress>=1){
        this.trace=undefined
        trace.complete()
        this.resize()
        this.select(trace.decisive,false)
        return
      }
    }
    const settled=done&&!trace,focus=x(this.focus(ms)*4)
    c.clearRect(0,0,w,h)
    c.lineJoin='round';c.lineCap='round'
    const draw=(pts:XY[],color:string,width:number,dash:number[]=[])=>{
      if(pts.length<2)return
      c.beginPath();path(c,pts);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
    }
    const dot=(px:number,py:number,color:string,size:number,hollow=false)=>{
      c.beginPath();c.arc(px,py,size,0,2*Math.PI)
      c.fillStyle=hollow?paper:color;c.fill();c.strokeStyle=hollow?color:paper;c.lineWidth=1.6;c.stroke()
    }
    if(settled){
      const radius=(right-left)*.094
      const glow=c.createLinearGradient(focus-radius,0,focus+radius,0)
      glow.addColorStop(0,'#ffffff00');glow.addColorStop(.5,'#ffffff12');glow.addColorStop(1,'#ffffff00')
      c.fillStyle=glow;c.fillRect(focus-radius,0,radius*2,h)
    }
    c.font='500 '+(small?10:12)+'px "IBM Plex Mono"'
    c.textAlign='left';c.textBaseline='middle'
    c.fillStyle='#8490a2';c.fillText('BPS',right+12,14)
    for(let i=-12;i<=12;i+=4){
      if(h<200&&i%8!==0)continue
      const cy=Math.round(y(i))+.5
      draw([[left,cy],[right,cy]],i?'#ffffff10':'#ffffff35',1,i?[]:[4,5])
      c.fillStyle=i?'#8591a2':'#e0e5ed'
      c.fillText((i>0?'+':'')+i,right+12,cy)
    }
    c.textAlign='center'
    for(let i=0;i<6;i++){
      const cx=x(4*i),active=settled&&this.selected===i
      draw([[cx,top],[cx,base]],'#ffffff20',1,[2,5])
      c.fillStyle=active?'#ffffff':actual.length>i?'#cdd6e2':'#8692a4'
      c.fillText(i?'+'+i*4+'s':'T0',cx,h-(h<250?14:21))
    }
    if(settled)draw([[focus,top],[focus,base]],'#ffffff86',1.25,[3,4])
    c.save()
    c.beginPath();c.rect(0,0,w,h);c.clip()
    const vertices=(moves:number[]):XY[]=>[[left,mid],...moves.map((b,i):XY=>[x(i+1),y(b)])]
    const pen=vertices(mine)
    if(this.drawing&&this.last[0]>mine.length)pen.push([x(this.last[0]),y(this.last[1]/TICKS)])
    const example=animated?clamp(1-(ms-this.exampleAt)/155,0,1):Number(this.exampleAt===Infinity)
    if(this.drawing&&example>0){
      const hint=[0,1.3,1.8,1.4,1.75,3.8,4.1,3.7,1.8,.4,-.8,-1.7,-1.4,-.3,2,2.1,1.7,2.9,5.1,6.1,5.6]
      c.save();c.globalAlpha=example*.48
      draw(spline(hint.map((b,i)=>[x(i),y(b)])),you,1.9,[5,6])
      c.restore()
    }
    if(!this.curve||this.curve.w!==w||this.curve.h!==h||this.curve.moves!==offsets||!m.mine){
      this.curve={w,h,moves:offsets,line:predictionPath(pen,1.3)}
    }
    const forecast=this.curve.line
    const pins=actual.map((p,i):XY=>[x(4*i),y(bps(p,actual[0]))])
    const edge=this.elapsed(ms),cursor=x(Math.min(edge,20000)/1000)
    if(live&&edge>=(this.crossed+1)*4000&&this.crossed<5){
      this.crossed=Math.min(5,Math.floor(edge/4000))
      this.crossing?.(this.crossed)
    }
    const opacity=animated?clamp((20220-edge)/220,0,1):Number(edge<=20000)
    // The clock may start before the paired T0 price arrives. Until a
    // post-T0 quote exists the only market position is the real pin, if any.
    const quote=live?this.feed?.quote:undefined
    const fresh=!!(quote&&m.t0&&quote.time>m.t0*1000)
    // Keep this round's real ticks through reveal, result and resize.
    // A cold result restore has only the verified checkpoint pins.
    if(live&&this.feed&&!this.frozen){
      this.ticks=this.feed.history
      if(edge>=20000){this.ticks=this.ticks.slice();this.frozen=true}
    }
    const start=m.t0??result?.records[0].t0
    const prices=pins.length&&start&&this.ticks.length?
      this.trail.frame(this.ticks,pins,start,actual[0],h,ms,animated,x,y,live?edge:undefined,fresh):spline(pins,1.55)
    const tip=prices.at(-1),head=tip&&within(tip)
    if(live&&opacity){
      c.save();c.globalAlpha=opacity
      const beam=c.createLinearGradient(cursor-9,0,cursor+9,0)
      beam.addColorStop(0,'#e3efff00');beam.addColorStop(.5,'#e3efff13');beam.addColorStop(1,'#e3efff00')
      c.fillStyle=beam;c.fillRect(cursor-9,top,18,base-top)
      draw([[cursor,top],[cursor,base]],'#ecf3ff70',1)
      if(head&&fresh&&head[1]===tip?.[1]&&Math.abs(head[1]-mid)>1){
        c.globalAlpha*=clamp((Math.abs(head[1]-mid)-1)/6,0,1)
        draw([[left,head[1]],[right,head[1]]],'#edf2f84a',1,[3,6])
      }
      c.restore()
    }
    // Both signatures fix the same ±12 bps drawing. A large real-world
    // move must not stretch either forecast or vanish outside the canvas.
    // Clip only the market paint. Dashed edge segments and triangles mark
    // the part beyond the scale. All error math still uses the raw values.
    c.save();c.beginPath();c.rect(0,top,w,base-top);c.clip()
    if(live&&head){
      c.save();c.globalAlpha=.68
      deviation(c,forecast,prices,(base-top)/(2*VIEW))
      c.restore()
    }
    if(settled){
      const i=this.selected,v=within(pins[i])[1]
      c.save()
      c.globalAlpha=animated?.35+.65*sonar(ms-this.movedAt):1
      for(const [b,color,k] of [[mine[4*i-1],you,-3],[rival![4*i-1],opponent,3]] as const){
        const cx=x(4*i)
        draw([[cx+k,v],[cx+k,y(b)]],color+'dc',1.8,[2,3])
      }
      c.restore()
    }
    if(prices.length>1){
      const fade=c.createLinearGradient(0,mid-30,0,base)
      fade.addColorStop(0,'#c7daff12');fade.addColorStop(1,'#c7daff00')
      c.beginPath();path(c,prices);c.lineTo(head![0],base);c.lineTo(left,base);c.closePath()
      c.fillStyle=fade;c.fill()
    }
    c.restore()
    const paintLine=(moves:number[],color:string,line:XY[],other=false)=>{
      if(!moves.length)return
      c.save()
      const overlap=other&&moves.every((v,i)=>v===mine[i])
      if(other&&trace)clip(line,x(progress*20))
      c.shadowColor=color+'4d';c.shadowBlur=8
      draw(line,color,small?2.45:2.9,overlap?[5,6]:[])
      c.shadowBlur=0
      for(let i=4;i<=moves.length;i+=4){
        if(other&&i>progress*20)break
        const shared=!other&&rival&&i<=progress*20&&Math.abs(y(moves[i-1])-y(rival[i-1]))<2
        const size=settled&&this.selected*4===i?5.4:3.3
        dot(x(i),y(moves[i-1]),color,size+(shared?2.5:0),true)
      }
      if(other&&trace&&line.length){
        const tip=line.at(-1)!
        this.halo(tip,opponent,19)
        dot(...tip,opponent,4.4)
      }else if(!done&&!live&&!other&&line.length)dot(...line.at(-1)!,color,4.6)
      c.restore()
    }
    paintLine(mine,you,forecast)
    if(rival)paintLine(rival,opponent,predictionPath(vertices(rival),1.3),true)
    c.save();c.beginPath();c.rect(0,top,w,base-top);c.clip()
    draw(prices,market,small?2:2.35)
    c.restore()
    let rail:XY[]=[]
    for(const p of prices){
      if(p[1]<top||p[1]>base)rail.push(within(p))
      else if(rail.length){draw(rail,market,1.5,[3,4]);rail=[]}
    }
    if(rail.length)draw(rail,market,1.5,[3,4])
    this.pulses=this.pulses.filter(({point,at})=>ms-at<(point===5?410:1080))
    for(const {point:i,at} of this.pulses){
      if(!pins[i]||!m.mine)continue
      const delta=Math.abs(bps(actual[i],actual[0])-mine[i*4-1])
      this.impact(within(pins[i]),y(mine[i*4-1]),delta,ms-at,i===5?410:1080)
    }
    for(const [i,p] of pins.entries()){
      const selected=settled&&i===this.selected
      if(p[1]>=top&&p[1]<=base){dot(...p,market,selected?4.7:3.4);continue}
      const [px,py]=within(p),direction=p[1]<top?1:-1
      c.save()
      c.translate(px,py+(direction===1?(h<250?8:3):0))
      const radius=selected?7:5
      const move=bps(actual[i],actual[0])
      const label=(move>0?'+':'')+move.toFixed(1)
      c.font='600 '+(small?10:12)+'px "IBM Plex Mono"'
      const textWidth=Math.min((right-left)/5-16,c.measureText(label).width)
      c.fillStyle=paper;c.beginPath();c.roundRect(-textWidth-12,-8,textWidth+21,16,5);c.fill()
      c.textAlign='right';c.fillStyle=market;c.fillText(label,-9,0,textWidth)
      c.beginPath();c.moveTo(0,-direction*radius)
      c.lineTo(radius,direction*3);c.lineTo(-radius,direction*3);c.closePath()
      c.strokeStyle=paper;c.lineWidth=2;c.stroke();c.fillStyle=market;c.fill()
      c.restore()
    }
    if(live&&opacity&&head&&fresh){
      c.save();c.globalAlpha=opacity
      const u=animated?(ms%1450)/1450:.18
      this.halo(head,market,18)
      c.beginPath();c.arc(...head,7+12*u,0,Math.PI*2)
      c.strokeStyle='rgba(255,255,255,'+(.35*(1-u))+')';c.lineWidth=1;c.stroke()
      dot(...head,market,5.1)
      c.restore()
    }
    if(!actual.length){
      c.shadowColor=you+'66';c.shadowBlur=15
      dot(left,mid,you,6)
    }
    c.restore()
    if(live||trace||this.pulses.length||animated&&(ms-this.movedAt<220||example>0&&example<1))
      this.frame=requestAnimationFrame(this.paint)
  }
}
