// One clock for the curtain, the trace and the pencil. A late oracle
// response can fill in the chart, but cannot start a second entrance.
export const historyStart=340,contact=520,settled=850

export class SignalLock {
  private start?:number
  private readonly listeners=new AbortController()
  private readonly reels=document.getElementById('reels')!
  private readonly quote=document.getElementById('quoteText')!
  private readonly aperture=document.getElementById('aperture')!
  private rollingAt?:number
  private last=''

  constructor(motion:MediaQueryList,finish:()=>void){
    const options={signal:this.listeners.signal,capture:true,passive:true}
    for(const action of ['pointerdown','keydown','wheel','click','touchstart','pagehide']){
      window.addEventListener(action,finish,options)
    }
    motion.addEventListener('change',finish,options)
    document.addEventListener('visibilitychange',finish,options)
    // A cold WebView can defer rendering for longer than the entire intro.
    // Arm input immediately, then start CSS and canvas on the first paint.
    requestAnimationFrame(()=>{
      if(this.listeners.signal.aborted)return
      this.start=performance.now()
      document.body.setAttribute('data-enter','')
    })
  }
  align(x:number,y:number){
    // The paint mask and canvas share the surface's local coordinate space.
    this.aperture.style.setProperty('--now-x',x+'px')
    this.aperture.style.setProperty('--now-y',y+'px')
  }
  finish(){
    this.listeners.abort()
    this.reels.replaceChildren()
    document.body.removeAttribute('data-enter')
  }
  frame(ms:number){
    if(this.start===undefined)return 0
    const age=Math.max(0,ms-this.start)
    if(age>=160&&age<settled)this.roll(age)
    return age
  }
  private roll(age:number){
    const value=this.quote.textContent!
    if(!/^\$\d+\.\d+$/.test(value))return
    const start=this.rollingAt??=age
    const duration=Math.min(260,settled-start)
    if(age-start>=duration||duration<100){
      if(this.reels.childElementCount)this.reels.replaceChildren()
      return
    }
    if(value===this.last)return
    this.last=value
    // The real quote holds the width and is the only accessible text.
    // Retarget individual tapes on incoming ticks without restarting them.
    for(const [index,char] of [...value].entries()){
      let reel=this.reels.children[index] as HTMLElement|undefined
      if(!reel){
        reel=document.createElement('i')
        reel.style.setProperty('--duration',duration*(.7+.3*index/(value.length-1))+'ms')
        this.reels.append(reel)
      }
      const digit=/\d/.test(char)
      reel.toggleAttribute('data-roll',digit)
      reel.dataset.strip=digit?[0,1,2,3].map(step=>(Number(char)+step)%10).join('\n'):char
    }
    while(this.reels.childElementCount>value.length)this.reels.lastElementChild!.remove()
  }
}
