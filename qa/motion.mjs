// Observe browser paint calls on a live market stream. The chart and network
// are untouched. Capture only times and displayed geometry, no wallet data.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {point} from '../shared/protocol.mjs'
import {authorize,previewUrl} from './preview.mjs'
const name=process.argv[2]||'profile'
const browser=await chromium.launch({channel:'chrome'})
const w=Number(process.argv[3]||390),h=w===390?844:800
const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600,deviceScaleFactor:w<600?2:1})
await authorize(ctx)
const p=await ctx.newPage(),out='build/'+(process.env.MATRIX?process.env.MATRIX+'/':'')+'motion'
mkdirSync(out,{recursive:true})
const seen=[],errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,120))})
p.on('websocket',s=>s.on('framereceived',({payload})=>{
 try{
  const v=point(JSON.parse(payload).params.result.value)
  seen.push({at:Date.now(),price:v.price,slot:v.slot})
 }catch{}
}))
await p.addInitScript(()=>{
  const proto=CanvasRenderingContext2D.prototype
  const frames=[],raf=[]
  function time(t){raf.push(t);requestAnimationFrame(time)}
  requestAnimationFrame(time)
  let frame,path
  const observe=(name,read)=>{
    const original=proto[name]
    proto[name]=function(...args){
      if(this.canvas.id==='chart')read(this,args)
      return original.apply(this,args)
    }
  }
  observe('clearRect',()=>{frame={t:performance.now(),phase:document.body.dataset.state,begin:0};frames.push(frame)})
  observe('moveTo',(_,a)=>{path=[a]})
  observe('lineTo',(_,a)=>{path?.push(a)})
  observe('bezierCurveTo',(_,a)=>{path?.push(a.slice(-2))})
  observe('stroke',c=>{
    if(frame&&path?.length>5&&c.strokeStyle==='#f8fafc'&&c.lineWidth>=2&&path[0][0]<50){
      frame.origin=path[0]
      frame.vertices=path.length
      frame.mid=path[Math.floor(path.length/2)]
    }
  })
  observe('arc',(_,a)=>{if(frame&&a[2]===5.5)frame.head=a.slice(0,2)})
  window.motionTrace={frames,raf}
})
const stats=values=>{
  const sort=[...values].sort((a,b)=>a-b)
  const pct=p=>Math.round((sort[Math.floor(p*(sort.length-1))]??0)*1000)/1000
  return {n:values.length,median:pct(.5),p90:pct(.9),p99:pct(.99),max:pct(1)}
}
const diffs=a=>a.slice(1).map((v,i)=>v-a[i])
try{
  await p.goto(previewUrl(),{waitUntil:'domcontentloaded',timeout:33000})
  await p.locator('body[data-ready] #chart').waitFor({timeout:15000})
  await p.locator('#chart[data-history-ready=true]').waitFor({timeout:27000})
  if(process.env.LIVE){
    await p.locator('#chart').focus()
    for(const key of ['ArrowUp','ArrowDown','ArrowUp','ArrowRight','ArrowDown'])await p.keyboard.press(key)
    await p.locator('#lock').click()
    await p.locator('body[data-state=live]').waitFor({timeout:20000})
    await p.waitForTimeout(3200)
  }
  await p.evaluate(()=>{window.motionTrace.frames.length=0;window.motionTrace.raf.length=0})
  seen.length=0
  await p.waitForTimeout(Number(process.env.DURATION||12000))
  const {frames,raf}=await p.evaluate(()=>window.motionTrace)
  const trace=frames.filter(f=>f.origin&&f.head)
  const fps=times=>Math.round((times.length-1)*10000/(times.at(-1)-times[0]))/10
  const dx=diffs(trace.map(s=>process.env.LIVE?s.head[0]:s.origin[0]))
  const dy=diffs(trace.map(s=>process.env.LIVE?s.head[1]:s.origin[1]))
  const result={name,viewport:[w,h],frames:frames.length,browserHz:fps(raf),chartFps:fps(frames.map(f=>f.t)),
    timesMs:stats(diffs(frames.map(f=>f.t))),historyVertices:stats(trace.map(f=>f.vertices)),
    changedXPercent:Math.round(1000*dx.filter(v=>Math.abs(v)>.0001).length/dx.length)/10,
    absDx:stats(dx.map(Math.abs)),absDy:stats(dy.map(Math.abs)),
    wsIntervalMs:stats(diffs(seen.map(x=>x.at))),priceChanges:diffs(seen.map(x=>x.price)).filter(n=>n).length,errors}
  console.log(JSON.stringify(result))
  writeFileSync(out+'/'+name+'.json',JSON.stringify({result,frames,raf,seen}))
  assert.deepEqual(errors,[])
  assert(trace.length>100)
  if(process.env.LIVE){
    await p.locator('body[data-state=result]').waitFor({timeout:19500})
    await p.waitForTimeout(500)
    console.log(new URL(p.url()).search,await p.locator('#resultScore').textContent())
  }
}finally{await browser.close()}
