import type {RecordState} from './play'
import type {Sounds} from './sound'
import {clamp} from './plot'
import {gradeFor as tier} from '../shared/scoring.mjs'

const motion=matchMedia('(prefers-reduced-motion: reduce)')
const set=(el:HTMLElement,s:string)=>{if(el.textContent!==s)el.textContent=s}
const percent=(n:number)=>(n/100).toFixed(2)+'%'
export {tier}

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
    if(t===1||this.from===this.to)return this.to
    const value=this.to-(this.to-this.from)*(1-t)**3
    return this.from<this.to?Math.floor(value):Math.ceil(value)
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
      if(progressed){
        this.sounds.tick()
        if(!motion.matches)this.capsule.animate([
          {boxShadow:'-6px 0 21px #c8ff2e45,6px 0 21px #3bf4c544,inset 0 0 0 1px #afffcd99'},
          {boxShadow:'-6px 0 25px #c8ff2e00,6px 0 25px #3bf4c500,inset 0 0 0 1px #3bf4c540'}
        ],{duration:220,easing:'ease-out'})
      }
      this.accepted=r.accepted
      this.capsule.classList.toggle('complete',count===5)
      set(this.counter,count+' / 5 ER')
      this.bars.forEach((bar,i)=>{
        bar.classList.toggle('hit',i<count)
        bar.classList.toggle('active',i===count)
        bar.classList.toggle('flash',progressed&&i===count-1)
        bar.firstElementChild!.setAttribute('style','transform:scaleX('+(i<count?'1':'0')+')')
      })
      if(r.score!==65535){
        this.value.dataset.rank=tier(r.score)
        // The last hit can hand off to Result before a 180ms roll ends.
        // Keep both views on the same recorded score from that hit onward.
        this.digits.target(r.score,ms,!progressed||r.status==='SCORED')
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
