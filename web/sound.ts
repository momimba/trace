import {icon} from './marks'

// Create the audio graph on a trusted gesture only. Small, short gain
// envelopes keep the cues quiet. Gameplay also works with no audio support.
export class Sounds{
  private ctx?:AudioContext
  private muted=false
  private notes=new Set<OscillatorNode>()
  constructor(private button:HTMLElement){
    try{this.muted=localStorage.getItem('trace-muted')==='1'}catch{}
    this.sync()
    for(const kind of ['pointerdown','keydown']){
      window.addEventListener(kind,e=>{
        if(e.isTrusted&&!button.contains(e.target as Node))this.unlock()
      },{capture:true,passive:true})
    }
    button.onclick=()=>{
      this.muted=!this.muted
      this.sync()
      try{localStorage.setItem('trace-muted',this.muted?'1':'0')}catch{}
      if(!this.muted){this.unlock();this.tick()}
      else {
        for(const note of this.notes)note.stop()
        this.notes.clear()
        if(this.ctx?.state==='running')void this.ctx.suspend().catch(()=>{})
      }
    }
  }
  private sync(){
    this.button.innerHTML=icon(this.muted?'muted':'sound',16)
    this.button.title=this.muted?'Unmute sounds':'Mute sounds'
    this.button.setAttribute('aria-label',this.button.title)
    this.button.setAttribute('aria-pressed',String(!this.muted))
  }
  private unlock(){
    if(this.muted||!window.AudioContext)return
    try{
      this.ctx??=new AudioContext({latencyHint:'interactive'})
      if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{})
    }catch{}
  }
  private tone(hz:number,end:number,duration:number,level:number,delay=0){
    const c=this.ctx
    if(!c||this.muted||document.hidden||c.state==='closed')return
    const osc=c.createOscillator(),gain=c.createGain(),at=c.currentTime+delay
    osc.frequency.setValueAtTime(hz,at)
    osc.frequency.exponentialRampToValueAtTime(end,at+duration)
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(level,at+.005)
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration)
    osc.connect(gain);gain.connect(c.destination)
    this.notes.add(osc)
    osc.onended=()=>{this.notes.delete(osc);osc.disconnect();gain.disconnect()}
    osc.start(at);osc.stop(at+duration+.01)
  }
  tick(){this.tone(1050,840,.078,.042)}
  lock(){this.tone(390,120,.086,.079);this.tone(640,420,.084,.05,.058)}
  result(grade:string){
    if(grade==='SNIPER'||grade==='CLEAN'){
      const notes=grade==='SNIPER'?[659,831,988,1319]:[523,659,784]
      notes.forEach((f,i)=>this.tone(f,f,.34,.034,i*.045))
    }
    if(grade==='REKT')this.tone(186,56,.41,.074)
  }
}
