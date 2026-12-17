import {strict as assert} from 'node:assert'

// Observe rendered frames and native Web Audio events, without supplying
// wallet, market or clock values. Discard frames after the reveal settles.
export function observeTracking(){
  const stats=window.liveStats={frames:[],reveal:[],dock:[],sounds:[],pills:[],heads:[],sparks:{},aura:[],deltas:[],labels:[]}
  const create=AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator=function(...args){
    stats.sounds.push({phase:document.body?.dataset.state,t:performance.now()})
    return create.apply(this,args)
  }
  const canvas=CanvasRenderingContext2D.prototype,arc=canvas.arc,write=canvas.fillText,stroke=canvas.stroke
  let style
  canvas.stroke=function(...args){
    if(this.canvas.id==='chart'&&this.lineWidth===1&&String(this.fillStyle).startsWith('rgba(10, 14, 20,'))
      style=[this.fillStyle,this.strokeStyle,this.lineWidth]
    return stroke.apply(this,args)
  }
  canvas.arc=function(x,y,r,...args){
    if(r===5.5&&document.body?.dataset.state==='live')stats.heads.push([x,y])
    return arc.call(this,x,y,r,...args)
  }
  canvas.fillText=function(s,...args){
    if(this.canvas.id==='chart'&&/^-?\+?\d+\.\d bps$/.test(s)){
      if(stats.pills.at(-1)!==s)stats.pills.push(s)
      stats.deltas.push([document.body.dataset.state,document.querySelectorAll('#segments .hit').length,this.globalAlpha,style])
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
      const pixels=document.querySelectorAll('#segments .flash .spark')
      if(pixels.length&&!stats.sparks[hits])stats.sparks[hits]=[pixels.length,getComputedStyle(pixels[0]).animationDuration]
      if(stats.frames.length%30===0||hits===5){
        const edge=document.querySelector('.plasma')
        stats.aura.push([hits,getComputedStyle(edge,'::before').transform,Number(getComputedStyle(edge).opacity)])
        stats.labels.push($('duration').textContent)
      }
      stats.frames.push([t,hits,fraction,$('counter').textContent,$('accuracy').textContent,
        $('accuracy').dataset.verified||'',document.querySelectorAll('#segments .flash').length])
    }
    if($('resultScore')){
      stats.reveal.push([t,$('resultScore').textContent,getComputedStyle($('grade')).transform])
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
  const {frames,reveal,sounds,heads,pills,sparks,aura,deltas,labels}=stats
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
    }
    if(i===5)break
    const distinct=new Set(group.map(f=>f[2])).size
    assert(distinct>=35&&group.every(f=>f[2]>=0&&f[2]<1),'active segment '+i)
    rates.push(distinct)
  }
  const target=(record.score/100).toFixed(2)+'%'
  const end=reveal.find(([t,s])=>s===target)
  assert(end&&reveal.at(-1)[1]===target)
  assert(reveal.every((f,i)=>!i||parseFloat(f[1])>=parseFloat(reveal[i-1][1])))
  const resultValues=new Set(reveal.map(f=>f[1])).size
  assert(resultValues>=Math.min(5,record.score+1))
  assert(new Set(reveal.map(f=>f[2])).size>=4,'stamp animation')
  const locked=sounds.filter(s=>s.phase==='ready').length
  const ticks=sounds.filter(s=>s.phase==='live').length
  const chimes=sounds.filter(s=>s.phase==='result').length
  assert.equal(locked,2)
  assert.equal(ticks,5)
  assert(labels.includes('TRACKING'))
  assert(new Set(aura.filter(([hits])=>hits<5).map(([,transform])=>transform)).size>=20,'stationary glow')
  assert.equal(aura.at(-1)[2],0,'glow did not settle')
  for(let i=1;i<=5;i++){
    assert.deepEqual(sparks[i],[10,'0.3s'],'spark burst '+i)
    const alpha=deltas.filter(([,hits])=>hits===i).map(([, ,a])=>a)
    assert(alpha[0]===1&&alpha.at(-1)<.25,'instant delta and exit '+i)
  }
  assert(deltas.every(([phase])=>phase==='live'),'delta on a settled receipt')
  for(const [,,,style] of deltas)assert.deepEqual(style,['rgba(10, 14, 20, 0.95)','rgba(255, 255, 255, 0.16)',1])
  const first=frames.find(f=>f[1]===1)
  assert.equal(first[4],first[5],'first verified value flashed an intermediate score')
  assert.equal(chimes,({REKT:1,SHAKY:0,CLEAN:3,SNIPER:4})[record.grade])
  assert(pills.length>0)
  const moved=heads.slice(1).filter(([x],i)=>x!==heads[i][0]).length
  assert(moved>60)
  const gaps=frames.slice(1).map(([t],i)=>t-frames[i][0]).sort((a,b)=>a-b)
  return {rates,frames:frames.length,heads:heads.length,moved,pills,sparks,finalAura:aura.at(-1)[2],
    p95FrameMs:+gaps[Math.floor(gaps.length*.95)].toFixed(2),maxFrameMs:+gaps.at(-1).toFixed(2),
    hz:Math.round((frames.length-1)*10000/(frames.at(-1)[0]-frames[0][0]))/10,
    resultValues,settledMs:Math.round(end[0]-reveal[0][0]),locked,ticks,chimes}
}
