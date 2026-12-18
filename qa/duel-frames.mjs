import {chromium,webkit} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'

// Observe actual canvas paints and DOM changes. No time overrides or data
// injection. The hooks exist only in the two QA browser contexts.
export async function watch(p){
  await p.addInitScript(()=>{
    const f=window.paints={frames:[],lit:[],pills:[],cyanEarly:false,head:0,turns:0,markers:[],rings:0}
    const ctx=CanvasRenderingContext2D.prototype
    const wrap=(name,action)=>{
      const original=ctx[name]
      ctx[name]=function(...args){
        if(this.canvas.id==='duelChart')action(this,...args)
        return original.apply(this,args)
      }
    }
    const phase=()=>document.body.dataset.phase
    let x,y
    wrap('clearRect',()=>{if(phase()==='live')f.frames.push(performance.now())})
    wrap('arc',(c,cx,cy,r)=>{
      if(phase()==='live'&&r===3.4)f.anchor??=[cx,cy]
      if(phase()==='live'&&r===5.1){
        if(cx!==x||cy!==y)f.turns++
        x=cx;y=cy;f.head++
      }
      if(phase()==='live'&&r>19&&r<=28)f.rings++
    })
    wrap('fillText',(c,label)=>{
      if(!/^[+-]?<?\d+\.\d{2} bps$/.test(label))return
      const point=Number(c.canvas.dataset.checkpoint)
      if(!f.pills.some(a=>a.point===point))f.pills.push({point,label,at:performance.now()})
    })
    wrap('stroke',c=>{
      if(c.strokeStyle==='#38bdf8'&&phase()!=='result')f.cyanEarly=true
    })
    const seen=new MutationObserver(()=>{
      if(!document.body)return
      const t=performance.now(),b=document.body.dataset
      const marker=Number(document.querySelector('#duelChart')?.dataset.checkpoint)
      if(marker&&f.markers.at(-1)!==marker)f.markers.push(marker)
      if(b.tracing){
        if(!f.start){f.start=t;f.runs=1}
        if(f.finish)f.runs++
        const points=document.querySelectorAll('#checks button.lit').length
        if(f.lit.at(-1)?.[0]!==points)f.lit.push([points,t-f.start])
        if(/won by|lost by|^draw$/i.test(document.querySelector('#matchTitle').innerText))f.earlyVerdict=true
      }
      if(b.winner&&f.start&&!f.finish){
        f.finish=t
        f.lit.push([document.querySelectorAll('#checks button.lit').length,t-f.start])
      }
    })
    seen.observe(document,{subtree:true,attributes:true,childList:true,attributeFilter:['data-tracing','data-winner','data-checkpoint','class']})
  })
}

export async function measure(p){
  return p.evaluate(()=>{
    const {frames,finish,start,...data}=window.paints
    const diffs=frames.slice(1).map((t,i)=>t-frames[i]).filter(n=>n>4).sort((a,b)=>a-b)
    const seconds=(frames.at(-1)-frames[0])/1000
    return {...data,revealMs:finish&&start?finish-start:0,seconds,
      drawFrames:diffs.length,avgFps:seconds?diffs.length/seconds:0,median:diffs[Math.floor(diffs.length/2)],p95:diffs[Math.floor(.95*diffs.length)]}
  })
}
export function checkReveal(f){
  assert.equal(f.runs,1)
  assert(!f.earlyVerdict&&!f.cyanEarly)
  assert(f.revealMs>=610&&f.revealMs<845,'Observed sweep '+f.revealMs+'ms')
  assert.equal(f.lit.at(-1)[0],5)
  assert(f.lit.length>=4&&f.lit.every(([n],i)=>i===0||n>f.lit[i-1][0]))
}

// Measure the actual text runs and SVGs, including when a browser wraps
// the proof onto one player per row. A fitting dialog alone misses overlaps.
export async function checkProofLayout(p,ids){
  const rows=await p.locator('.record-id').evaluateAll(nodes=>nodes.map(node=>{
    const link=node.querySelector('a'),icon=link.querySelector('svg').getBoundingClientRect()
    const name=node.querySelector('b').getBoundingClientRect()
    const range=document.createRange()
    range.selectNodeContents(link.firstChild)
    const text=range.getBoundingClientRect(),box=node.parentNode.getBoundingClientRect()
    const sheet=node.closest('dialog').getBoundingClientRect()
    return {id:link.textContent,gap:icon.left-text.right,aligned:icon.top<text.bottom&&icon.bottom>text.top,
      inside:icon.right<=box.right+1&&text.left>=box.left-1&&box.right<=sheet.right+1&&box.left>=sheet.left-1,
      separated:name.right+8<=text.left||name.bottom+2<=text.top,
      top:box.top,bottom:box.bottom,left:box.left,right:box.right}
  }))
  assert.deepEqual(rows.map(r=>r.id),ids.map(id=>'ER #'+id))
  for(const row of rows)assert(row.gap>=4&&row.aligned&&row.inside&&row.separated,JSON.stringify(row))
  const [a,b]=rows
  assert(p.viewportSize().width<=390?a.bottom+8<=b.top:a.right+12<=b.left||a.bottom+8<=b.top,JSON.stringify(rows))
  return rows
}

if(import.meta.main){
  const dir='build/qa-rc-frames'
  mkdirSync(dir,{recursive:true})
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    try{
      for(const reduced of [false,true]){
        const p=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:reduced?'reduce':'no-preference'})
        const errors=[]
        p.on('pageerror',e=>errors.push(e.message))
        p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected request')})
        await watch(p)
        await p.goto(pathToFileURL('build/duel-review.html').href)
        await p.waitForSelector('body[data-winner=you]')
        const f=await measure(p)
        console.log(engine.name(),reduced?'reduced':'full',f.revealMs,'ms',f.lit)
        if(reduced)assert.equal(f.revealMs,0)
        else checkReveal(f)
        assert.equal(await p.locator('#checks [aria-pressed=true] span').innerText(),'+12s')
        await p.locator('#checks button').nth(3).hover()
        await p.waitForTimeout(270)
        assert.equal(await p.locator('#checks [aria-pressed=true] span').innerText(),'+16s')
        await p.locator('#duelChart').press('ArrowLeft')
        assert.equal(await p.locator('#checks [aria-pressed=true] span').innerText(),'+12s')
        const detail=await p.innerText('#pointSummary')
        assert(detail.includes('Lead through +12s')&&detail.includes('Error at +12s'))
        await p.waitForTimeout(230)
        assert.equal((await measure(p)).runs,f.runs)
        assert.deepEqual(errors,[])
        await p.close()
      }
    }finally{await browser.close()}
  }
}
