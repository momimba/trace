import assert from 'node:assert/strict'

// Browser-side instrumentation only. Times are local to the page unless
// explicitly identified as server timestamps. No wallet or prices logged.
export async function watchTiming(page){
  await page.addInitScript(()=>{
    const d=window.duelTiming={arrivals:[],edges:[],confirmed:{},pending:{},presented:{},frames:{},hints:[],bounds:[]}
    const clock=()=>performance.now()
    const parse=Response.prototype.json
    Response.prototype.json=async function(...args){
      const value=await parse.apply(this,args)
      if(this.url.endsWith('/api/duel')&&['live','result'].includes(value.phase)){
        const n=value.actual?.length??value.result.records[0].accepted
        d.arrivals.push({n,phase:value.phase,at:clock(),epoch:Date.now(),sent:value.now,
          verified:Number(this.headers.get('x-trace-verified-ms'))||undefined,t0:value.t0??value.result.records[0].t0})
      }
      return value
    }
    const canvas=CanvasRenderingContext2D.prototype,fillRect=canvas.fillRect,stroke=canvas.stroke
    // Measure the time beam, even if a stale price leaves the market
    // head stationary. The beam itself is never held for a confirmation.
    canvas.fillRect=function(x,y,width,height){
      if(this.canvas.id==='duelChart'&&width===18&&document.body.dataset.phase==='live'){
        const w=this.canvas.getBoundingClientRect().width
        const elapsed=20000*(x+9-(w<600?20:38))/(w-(w<600?62:104))
        if(elapsed>80&&elapsed<19920)d.edges.push(clock()-elapsed)
      }
      return fillRect.call(this,x,y,width,height)
    }
    canvas.stroke=function(...args){
      if(this.canvas.id==='duelChart'&&this.strokeStyle==='#38bdf8'&&!d.cyan)
        d.cyan=clock()
      return stroke.apply(this,args)
    }
    // Chromium reports presentation of each verified text element. The
    // second rAF is a conservative fallback on engines without Element Timing.
    if(PerformanceObserver.supportedEntryTypes.includes('element'))
      new PerformanceObserver(rows=>{
        for(const e of rows.getEntries())
          if(e.identifier.startsWith('hit-')&&e.renderTime)d.presented[e.identifier.slice(4)]??=e.renderTime
      }).observe({type:'element',buffered:true})
    const afterFrame=fn=>requestAnimationFrame(()=>requestAnimationFrame(()=>fn(clock())))
    const watch=new MutationObserver(()=>{
      const body=document.body
      if(!body)return
      const t=clock()
      if(body.dataset.phase==='live'){
        const hint=document.getElementById('hint').textContent
        if(d.hints.at(-1)!==hint)d.hints.push(hint)
        document.querySelectorAll('#progressDots>span').forEach((el,j)=>{
          const i=j+1
          if(el.classList.contains('pending'))d.pending[i]??=t
          if(el.classList.contains('received')&&!d.confirmed[i]){
            d.confirmed[i]=t
            el.setAttribute('elementtiming','hit-'+i)
            afterFrame(ms=>{d.frames[i]=ms})
          }
        })
      }
      if(body.dataset.tracing)d.sweep??=t
      if(body.dataset.winner)d.verdict??=t
    })
    watch.observe(document,{subtree:true,attributes:true,childList:true,
      attributeFilter:['class','data-tracing','data-winner','data-checkpoint']})
    function bounds(){
      const phase=document.body?.dataset.phase
      if(phase==='result'||phase==='live'){
        const r=document.getElementById('duelChart').getBoundingClientRect()
        const box=[phase==='live'?'live':document.body.dataset.tracing?'cyan':'land',r.top,r.width,r.height]
        if(String(d.bounds.at(-1))!==String(box))d.bounds.push(box)
      }
      requestAnimationFrame(bounds)
    }
    requestAnimationFrame(bounds)
  })
}

export async function readTiming(page){
  return page.evaluate(()=>{
    const d=window.duelTiming
    const base=d.edges.sort((a,b)=>a-b)[Math.floor(d.edges.length/2)]
    const ms=x=>Number.isFinite(x)?+x.toFixed(1):null
    const points=[]
    for(let i=1;i<=5;i++){
      const target=base+4000*i
      const entry=d.arrivals.find(x=>x.n===i+1)
      if(!entry)continue
      const mark=performance.getEntriesByName('duel-accepted-'+i)[0]?.startTime
      const paint=d.presented[i]??d.frames[i]
      const utc=(entry.t0+i*4)*1000
      points.push({i,utc,serverVerified:ms(entry.verified-utc),serverSent:ms(entry.sent-utc),
        receivedWall:entry.epoch-utc,crossingWall:ms(entry.epoch-entry.at+target-utc),
        received:ms(entry.at-target),accepted:ms(mark-target),dom:ms(d.confirmed[i]-target),
        paint:ms(paint-target),pending:ms(d.pending[i]-target),acceptToPaint:ms(paint-mark),
        method:d.presented[i]?'element':d.frames[i]?'two frames':'none'})
    }
    return {points,requests:d.arrivals.length,frames:d.edges.length,hints:d.hints,bounds:d.bounds,
      resultReceived:ms(d.arrivals.find(x=>x.phase==='result')?.at-base-20000),
      cyan:ms(d.cyan-base-20000),verdict:ms(d.verdict-base-20000),sweep:ms(d.verdict-d.sweep)}
  })
}

// The server and beam clocks are independent. Compare intervals only
// within each clock. Chromium quantizes element paint times to 4 ms.
export function checkTiming(t){
  assert.deepEqual(t.points.map(p=>p.i),[1,2,3,4,5])
  for(const p of t.points){
    assert(Number.isFinite(p.serverVerified)&&p.serverSent>=p.serverVerified)
    assert(Number.isFinite(p.pending)&&p.pending>=-20&&p.pending<110&&p.pending<=p.received)
    assert(Number.isFinite(p.received)&&Number.isFinite(p.accepted)&&p.accepted>=p.received)
    assert(Number.isFinite(p.paint)&&Number.isFinite(p.acceptToPaint)&&p.acceptToPaint>=-4&&p.acceptToPaint<100,
      'Check '+p.i+' took '+p.acceptToPaint+' ms to paint')
  }
  assert(t.hints.includes('Verifying final checkpoint…'))
  assert.deepEqual(t.bounds.map(b=>b[0]),['live','cyan','land'])
  assert.equal(new Set(t.bounds.map(b=>String(b.slice(1)))).size,1,'Plot moved')
  assert(t.resultReceived>=0&&t.cyan>=t.resultReceived&&t.verdict>t.cyan)
}
