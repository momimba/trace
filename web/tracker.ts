import type {RecordState} from './play'
import type {Sounds} from './sound'
import {clamp} from './plot'

const motion=matchMedia('(prefers-reduced-motion: reduce)')
const set=(el:HTMLElement,s:string)=>{if(el.textContent!==s)el.textContent=s}
const percent=(n:number)=>(n/100).toFixed(2)+'%'
export const tier=(score:number)=>score>=8500?'SNIPER':score>=7000?'CLEAN':score>=4500?'SHAKY':'REKT'

// The values supplied here are the integers from the ER account. Only the
// presented digits ease between successive readings. They never feed a score.
export class Digits{
  private start=0
  private from=0
  private to=0
  constructor(private el:HTMLElement,private duration:number){}
  target(value:number,ms:number,snap=false){
    this.from=snap?value:this.value(ms);this.to=value;this.start=ms
    this.el.setAttribute('aria-label',percent(value))
    this.el.dataset.verified=percent(value)
  }
  private value(ms:number){
    const t=motion.matches?1:clamp((ms-this.start)/this.duration,0,1)
    return Math.round(this.to-(this.to-this.from)*(1-t)**3)
  }
  draw(ms:number){
    set(this.el,percent(this.value(ms)))
    return ms-this.start>=this.duration||motion.matches
  }
}

export const liveDock='<div class="tracker"><div class="stats">'+
  '<div><small>Time left</small><strong id="remaining">00:20</strong></div>'+
  '<div class="tickset"><span class="plasma" aria-hidden="true"></span>'+
  '<div id="segments" aria-hidden="true">'+('<i><b></b></i>'.repeat(5))+'</div>'+
  '<span id="counter" aria-live="polite">0 / 5 ER</span></div>'+
  '<div><small>Accuracy</small><b id="accuracy">—</b></div></div></div>'

// Animate ten tiny pixels from the newly confirmed segment, never from
// the moving fill. A detached dock owns no timers or animation loop.
function sparkle(bar:HTMLElement){
  if(motion.matches)return
  for(let i=0;i<10;i++){
    const pixel=document.createElement('span')
    pixel.className='spark'
    const angle=(i+.28)*Math.PI/5
    const reach=12+(i*7)%13
    pixel.style.setProperty('--dx',(Math.cos(angle)*reach).toFixed(1)+'px')
    pixel.style.setProperty('--dy',(Math.sin(angle)*reach-6).toFixed(1)+'px')
    pixel.addEventListener('animationend',()=>pixel.remove(),{once:true})
    bar.append(pixel)
  }
}

export class Tracker{
  private readonly time=document.getElementById('remaining')!
  private readonly counter=document.getElementById('counter')!
  private readonly value=document.getElementById('accuracy')!
  private readonly digits=new Digits(this.value,180)
  private readonly capsule=document.querySelector<HTMLElement>('.tickset')!
  private readonly bars=Array.from(document.querySelectorAll<HTMLElement>('#segments i'))
  private accepted=-1
  constructor(private sounds:Sounds){}
  paint(r:RecordState,wall:number,ms:number){
    const elapsed=wall/1000-r.t0
    const count=Math.max(0,r.accepted-1)
    const secs=Math.ceil(clamp(20-elapsed,0,20))
    set(this.time,'00:'+String(secs).padStart(2,'0'))
    this.time.classList.toggle('urgent',elapsed>=15)
    if(r.accepted!==this.accepted){
      const previous=Math.max(0,this.accepted-1)
      const progressed=this.accepted>=0&&count>previous
      if(progressed)this.sounds.tick()
      this.accepted=r.accepted
      this.capsule.classList.toggle('complete',count===5)
      set(this.counter,count+' / 5 ER')
      this.bars.forEach((bar,i)=>{
        bar.classList.toggle('hit',i<count)
        bar.classList.toggle('active',i===count)
        bar.classList.toggle('flash',progressed&&i===count-1)
        bar.firstElementChild!.setAttribute('style','transform:scaleX('+(i<count?'1':'0')+')')
        if(progressed&&i>=previous&&i<count)sparkle(bar)
      })
      if(r.score!==65535){
        const first=!this.value.dataset.verified
        this.value.dataset.rank=tier(r.score)
        this.digits.target(r.score,ms,first)
        if(first&&progressed&&!motion.matches)this.value.animate(
          [{transform:'scale(.94)'},{transform:'scale(1.055)',offset:.42},{transform:'scale(1)'}],
          {duration:150,easing:'ease-out'})
      }
    }
    if(count<5){
      const amount=clamp(elapsed/4-count,0,.98)
      const fill=motion.matches?Math.floor(amount*4)/4:amount
      const bar=this.bars[count].firstElementChild as HTMLElement
      bar.style.transform='scaleX('+fill.toFixed(5)+')'
    }
    if(r.score!==65535)this.digits.draw(ms)
  }
}
