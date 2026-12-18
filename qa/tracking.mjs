import {strict as assert} from 'node:assert'
import {trajectory} from '../shared/scoring.mjs'

// Observe rendered frames and native Web Audio events, without supplying
// wallet, market or clock values. Discard frames after the reveal settles.
export function observeTracking(){
  const stats=window.liveStats={frames:[],reveal:[],dock:[],sounds:[],pills:[],heads:[],glow:{},aura:[],deltas:[],labels:[],grid:{},sheen:[],tethers:[]}
  const create=AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator=function(...args){
    stats.sounds.push({phase:document.body?.dataset.state,t:performance.now()})
    return create.apply(this,args)
  }
  const canvas=CanvasRenderingContext2D.prototype,arc=canvas.arc,write=canvas.fillText,stroke=canvas.stroke
  let style
  canvas.stroke=function(...args){
    if(this.canvas.id==='chart'&&document.body?.dataset.state==='live'){
      if(Math.abs(this.lineWidth-1.35)<.001&&this.strokeStyle instanceof CanvasGradient)
        stats.sheen.push(performance.now())
      if(Math.abs(this.lineWidth-2.2)<.001)stats.tethers.push([performance.now(),this.strokeStyle])
    }
    if(this.canvas.id==='chart'&&this.lineWidth===1&&String(this.fillStyle).startsWith('rgba(10, 14, 20,'))
      style=[this.fillStyle,this.strokeStyle,this.lineWidth]
    return stroke.apply(this,args)
  }
  canvas.arc=function(x,y,r,...args){
    if(this.canvas.id==='chart'&&r===5.5&&document.body?.dataset.state==='live')stats.heads.push([x,y,performance.now()])
    return arc.call(this,x,y,r,...args)
  }
  canvas.fillText=function(s,...args){
    if(this.canvas.id==='chart'&&document.body?.dataset.state==='live'&&/^\+\d+s$/.test(s))
      stats.grid[parseInt(s)/4]=args[0]
    if(this.canvas.id==='chart'&&/^[+-]?\d+\.\d+ bps$/.test(s)){
      const hits=document.querySelectorAll('#segments .hit').length
      stats.pills[hits-1]=s
      stats.deltas.push([document.body.dataset.state,hits,this.globalAlpha,style,performance.now(),this.fillStyle])
      style=undefined
    }
    return write.call(this,s,...args)
  }
  const $=id=>document.getElementById(id)
  function sample(t){
    if($('counter')){
      const hits=document.querySelectorAll('#segments .hit').length
      const active=document.querySelector('#segments .active b')
      const fraction=active?parseFloat(active.style.transform.slice(7))||0:0
      if(hits&&!stats.glow[hits]){
        const pulse=document.querySelector('.tickset').getAnimations().find(a=>a.effect.getTiming().duration===220)
        if(pulse)stats.glow[hits]=pulse.effect.getTiming().duration
      }
      if(stats.frames.length%30===0||hits===5){
        const edge=document.querySelector('.plasma')
        stats.aura.push([hits,getComputedStyle(edge,'::before').transform,Number(getComputedStyle(edge).opacity)])
        stats.labels.push($('duration').textContent)
      }
      stats.frames.push([t,hits,fraction,$('counter').textContent,$('accuracy').textContent,
        $('accuracy').dataset.verified||'',document.querySelectorAll('#segments .flash').length])
    }
    if($('resultScore')){
      const grade=getComputedStyle($('grade'))
      stats.reveal.push([t,$('resultScore').textContent,grade.transform,grade.visibility,getComputedStyle($('resultScore')).color])
      stats.dock.push([scrollY,...['transfer','share','again','chart','resultScore'].flatMap(id=>{
        const el=$(id)
        return el?[el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight]:[null]
      })])
      if(t-stats.reveal[0][0]>520)return
    }
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
}

export function checkTracking(stats,record){
  const {frames,reveal,sounds,heads,pills,glow,aura,deltas,labels,grid,sheen,tethers}=stats
  assert(frames.length>170&&heads.length>150)
  assert(reveal.length>4)
  if(stats.dock){
    assert.equal(stats.dock[0].length,21,'missing an action on the first frame')
    assert.equal(stats.dock[0][0],0)
    for(const frame of stats.dock)assert.deepEqual(frame,stats.dock[0],'result geometry changed')
  }
  const rates=[]
  for(let i=0;i<6;i++){
    const group=frames.filter(f=>f[1]===i)
    assert(group.length>1&&group.every(f=>f[3]===i+' / 5 ER'),'counter '+i)
    if(i>0){
      assert(group.some(f=>f[6]===1),'commit flash '+i)
      assert(group.at(-1)[4]===group.at(-1)[5],'accuracy did not reach ER at '+i)
      if(i===5)assert(group.every(f=>f[4]===f[5]),'late score roll on the last hit')
    }
    if(i===5)break
    const distinct=new Set(group.map(f=>f[2])).size
    assert(distinct>=35&&group.every(f=>f[2]>=0&&f[2]<1),'active segment '+i)
    rates.push(distinct)
  }
  const target=(record.score/100).toFixed(2)+'%'
  const end=reveal.find(([t,s])=>s===target)
  assert(end&&reveal.at(-1)[1]===target)
  const resultValues=new Set(reveal.map(f=>f[1])).size
  assert.equal(resultValues,1,'result changed after the finalized read')
  assert(new Set(reveal.map(f=>f[2])).size>=4,'stamp animation')
  const firstStamp=reveal.find(f=>f[3]==='visible')
  assert(firstStamp&&firstStamp[1]===target&&firstStamp[0]>=end[0])
  assert(reveal.every(f=>f[4]===firstStamp[4]&&(f[3]==='hidden'||f[1]===target)),'stamp or tier changed prematurely')
  const locked=sounds.filter(s=>s.phase==='ready').length
  const ticks=sounds.filter(s=>s.phase==='live').length
  const chimes=sounds.filter(s=>s.phase==='result').length
  assert.equal(locked,2)
  assert.equal(ticks,5)
  assert(labels.includes('TRACKING'))
  assert(new Set(aura.filter(([hits])=>hits<5).map(([,transform])=>transform)).size>=20,'stationary glow')
  assert.equal(aura.at(-1)[2],0,'glow did not settle')
  const crossings=[]
  const verified=trajectory(record)
  for(let i=1;i<=5;i++){
    assert.equal(glow[i],220,'capsule glow '+i)
    const at=heads.findIndex(([x])=>x>=grid[i])
    assert(at>1&&at<heads.length-1,'missing crossing '+i)
    const near=heads.slice(at-2,at+3)
    assert(near.every(([x],j)=>!j||x>near[j-1][0]),'stalled at '+i)
    const ms=heads[at][2],lit=sheen.filter(t=>t>=ms-20&&t<ms+175)
    assert(lit.length>1,'missing sheen at '+i)
    assert.match(pills[i-1],/^[+-]?\d+\.\d bps$/)
    assert.equal(parseFloat(pills[i-1]),Number(verified.deltas[i-1].toFixed(1))||0)
    const strike=deltas.find(([,count])=>count===i)
    const beams=tethers.filter(([t])=>t>=strike[4]-10&&t<strike[4]+230)
    assert(beams.length>1&&beams[0][1]===strike[5],'missing beam or color mismatch')
    crossings.push({at:i*4,ms,shineFrames:lit.length,tetherFrames:beams.length,delta:pills[i-1],receiptLagMs:strike[4]-ms})
    const alpha=deltas.filter(([,hits])=>hits===i).map(([, ,a])=>a)
    // A fast final read replaces the live plot before its 340ms fade ends.
    const replaced=i===5&&reveal[0][0]-strike[4]<340
    assert(alpha[0]===1&&(replaced||alpha.at(-1)<.25),'instant delta and exit '+i)
  }
  assert(deltas.every(([phase])=>phase==='live'),'delta on a settled receipt')
  for(const [,,,style] of deltas)assert.deepEqual(style,['rgba(10, 14, 20, 0.95)','rgba(255, 255, 255, 0.16)',1])
  const first=frames.find(f=>f[1]===1)
  assert.equal(first[4],'0.00%')
  assert.equal(chimes,({REKT:1,SHAKY:0,CLEAN:3,SNIPER:4})[record.grade])
  assert(pills.length>0)
  const moved=heads.slice(1).filter(([x],i)=>x!==heads[i][0]).length
  assert(moved>60)
  const gaps=frames.slice(1).map(([t],i)=>t-frames[i][0]).sort((a,b)=>a-b)
  return {rates,frames:frames.length,heads:heads.length,moved,pills,glow,crossings,finalAura:aura.at(-1)[2],
    stampMs:firstStamp[0]-reveal[0][0],
    p95FrameMs:+gaps[Math.floor(gaps.length*.95)].toFixed(2),maxFrameMs:+gaps.at(-1).toFixed(2),
    hz:Math.round((frames.length-1)*10000/(frames.at(-1)[0]-frames[0][0]))/10,
    resultValues,settledMs:Math.round(end[0]-reveal[0][0]),locked,ticks,chimes}
}
