import {LIMIT,TICKS} from '../duel/contract.mjs'
import {VIEW,SPAN,clamp,path,predictionPath,bps,type XY} from './plot'
import type {LiveFeed} from './feed'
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
  private revealAt=-Infinity
  private motion=matchMedia('(prefers-reduced-motion: reduce)')
  private frame=0
  constructor(private canvas:HTMLCanvasElement,private label:HTMLElement,private feed:LiveFeed|undefined,private change:()=>void,private inspect:(i:number)=>void){
    this.ctx=canvas.getContext('2d')!
    new ResizeObserver(()=>this.resize()).observe(canvas)
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      if(this.state?.phase==='result'){canvas.setPointerCapture(e.pointerId);this.pick(e);return}
      if(!this.drawing||this.contact!==-1)return
      this.contact=e.pointerId
      canvas.setPointerCapture(e.pointerId)
      e.preventDefault()
    }
    canvas.onpointermove=e=>{
      if(this.state?.phase==='result'&&canvas.hasPointerCapture(e.pointerId)){this.pick(e);return}
      if(this.contact!==e.pointerId||!this.drawing)return
      const events=e.getCoalescedEvents?.()
      for(const event of events?.length?events:[e])this.extend(event,false)
    }
    canvas.onpointerup=e=>{
      if(this.contact===e.pointerId){
        if(this.drawing&&this.last[0])this.extend(e,true)
        this.contact=-1
        if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
      }
    }
    canvas.onlostpointercapture=canvas.onpointercancel=()=>{this.contact=-1}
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
  select(i:number){
    this.selected=i
    this.inspect(i)
    this.positionLabel()
    this.paint()
  }
  private positionLabel(){
    if(this.label.hidden||!this.w)return
    const {x,right}=axes(this.w,this.h)
    const width=this.label.offsetWidth
    this.label.style.left=clamp(x(4*this.selected)-width/2,6,right+4-width)+'px'
  }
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
    this.draft=[]
    this.change()
    this.paint()
  }
  set(r:Match){
    const reveal=r.phase==='result'&&this.state?.phase==='live'
    this.state=r
    if(reveal&&!this.motion.matches)this.revealAt=performance.now()
    const result=r.phase==='result'
    this.canvas.tabIndex=result||this.drawing?0:-1
    this.canvas.setAttribute('role',result||this.drawing?'application':'img')
    this.canvas.setAttribute('aria-label',result?'SOL/USD and both predictions. Use left and right to inspect the five checkpoints.':
      this.drawing?'Draw from T0 to 20 seconds. Up, down or right advances four seconds.':'Your locked SOL/USD prediction')
    this.resize()
  }
  private resize(){
    const {width:w,height:h}=this.canvas.getBoundingClientRect()
    if(!w||!h)return
    if(w!==this.w||h!==this.h){
      this.w=w;this.h=h
      const dpr=Math.min(devicePixelRatio||1,3)
      this.canvas.width=Math.round(w*dpr)
      this.canvas.height=Math.round(h*dpr)
      this.ctx.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0)
    }
    this.positionLabel()
    this.paint()
  }
  paint=()=>{
    cancelAnimationFrame(this.frame)
    const m=this.state,c=this.ctx,w=this.w,h=this.h
    if(!m||!w||!h)return
    const {left,right,mid,top,base,x,y}=axes(w,h),small=w<600
    const result=m.result,done=!!result,live=m.phase==='live'
    const actual=result?.records[0].actual??m.actual??[]
    const mine=(m.mine??this.draft).map(n=>n/TICKS)
    const rival=result?.locks[1-m.seat].offsets.map(n=>n/TICKS)
    const ms=performance.now(),reveal=clamp((ms-this.revealAt)/900,0,1)
    const focus=x(this.selected*4)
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
    if(done){
      const radius=(right-left)*.094
      const glow=c.createLinearGradient(focus-radius,0,focus+radius,0)
      glow.addColorStop(0,'#ffffff00');glow.addColorStop(.5,'#ffffff10');glow.addColorStop(1,'#ffffff00')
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
      const cx=x(4*i),active=done&&this.selected===i
      draw([[cx,top],[cx,base]],active?'#ffffff59':'#ffffff20',1,[2,5])
      c.fillStyle=active?'#ffffff':actual.length>i?'#cdd6e2':'#8692a4'
      c.fillText(i?'+'+i*4+'s':'T0',cx,h-(h<250?14:21))
    }
    c.save()
    c.beginPath();c.rect(0,0,right+10,h);c.clip()
    const paintLine=(moves:number[],color:string,until=1)=>{
      if(!moves.length)return
      const p:XY[]=[[left,mid],...moves.map((b,i):XY=>[x(i+1),y(b)])]
      if(moves===mine&&this.drawing&&this.last[0]>moves.length)p.push([x(this.last[0]),y(this.last[1]/TICKS)])
      const curve=predictionPath(p,1.3)
      c.save()
      if(until<1){c.beginPath();c.rect(0,0,x(until*20)+2,h);c.clip()}
      c.shadowColor=color+'4d';c.shadowBlur=9
      const overlap=moves===rival&&moves.every((v,i)=>v===mine[i])
      draw(curve,color,small?2.45:2.9,overlap?[5,6]:[])
      c.shadowBlur=0
      for(let i=4;i<=moves.length;i+=4){
        const shared=moves===mine&&rival&&Math.abs(y(moves[i-1])-y(rival[i-1]))<2
        const size=done&&this.selected*4===i?5.4:3.3
        dot(x(i),y(moves[i-1]),color,size+(shared?2.5:0),true)
      }
      if(!done&&!live&&moves===mine)dot(...p.at(-1)!,color,4.6)
      c.restore()
    }
    // Official points come straight from the paired accounts. Live tail
    // uses fresh display ticks only, never persisted or scored.
    const prices=actual.map((p,i):XY=>[x(4*i),y(bps(p,actual[0]))])
    if(live&&actual.length&&m.t0&&this.feed){
      const t0=m.t0
      const last=(actual.length-1)*4
      for(const tick of this.feed.history){
        const t=tick.time/1000-t0
        if(t>last&&t<20&&t<=last+4&&x(t)>prices.at(-1)![0])prices.push([x(t),y(bps(tick.price,actual[0]))])
      }
      const elapsed=clamp(this.feed.now()/1000-t0,0,20)
      draw([[x(elapsed),top],[x(elapsed),base]],'#ffffff66',1)
    }
    if(done){
      const i=this.selected,v=y(bps(actual[i],actual[0]))
      for(const [b,color,k] of [[mine[4*i-1],you,-4],[rival![4*i-1],opponent,4]] as const){
        draw([[focus+k,v],[focus+k,y(b)]],color+'cb',1.8,[2,3])
      }
    }
    if(prices.length>1){
      const fade=c.createLinearGradient(0,mid-30,0,base)
      fade.addColorStop(0,'#c7daff12');fade.addColorStop(1,'#c7daff00')
      c.beginPath();path(c,prices);c.lineTo(prices.at(-1)![0],base);c.lineTo(left,base);c.closePath()
      c.fillStyle=fade;c.fill()
    }
    paintLine(mine,you)
    if(rival)paintLine(rival,opponent,reveal)
    draw(prices,market,small?2:2.35)
    for(let i=0;i<actual.length;i++)dot(...prices[i],market,done&&i===this.selected?4.7:3.4)
    if(live&&prices.length)dot(...prices.at(-1)!,market,4.6)
    if(!actual.length){
      c.shadowColor=you+'66';c.shadowBlur=15
      dot(left,mid,you,6,true)
      dot(left,mid,market,3.8)
    }
    c.restore()
    if(live||reveal<1)this.frame=requestAnimationFrame(this.paint)
  }
}
