// Observe actual Wallet layout at display cadence. Use a read-only Wallet
// Standard fixture with our devnet QA recipient's public address. Never sign,
// supply price data or modify the returned ownership records.
import {chromium,webkit} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
const receiver=JSON.parse(readFileSync('phase1/evidence/probe-1.json')).receiver
const before=!!process.env.BASELINE,engine=process.env.ENGINE||'chromium'
const out='build/'+(process.env.MATRIX||'local')+'/dialogs/'+engine
mkdirSync(out,{recursive:true})
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'})
const cases=before?[[1227,751,false]]:[[1227,751,false],[390,720,false],[360,780,true]]
const results=[]
try{
 for(const [w,h,reduce] of cases){
  const mobile=w<700
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,
    deviceScaleFactor:mobile?2:1,reducedMotion:reduce?'reduce':'no-preference'})
  await authorize(ctx)
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(15500)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  const press=async id=>mobile?p.locator('#'+id).tap():p.locator('#'+id).click()
  const capture=async name=>p.screenshot({path:out+'/'+w+'-'+name+'.png',scale:'css'})
  const result={w,h,reduce,errors,checks:[]}
  results.push(result)
  await p.addInitScript(address=>{
    const chains=['solana:devnet']
    window.addEventListener('wallet-standard:app-ready',e=>e.detail.register({
      name:'Phantom',version:'1.0.0',chains,features:{
        'standard:connect':{connect:async()=>({accounts:[{address,chains}]})},
        'solana:signMessage':{signMessage:async()=>{throw Error('Read-only test')}}
      }}))
    const fetchData=window.fetch
    window.fetch=async(...args)=>{
      const response=await fetchData(...args)
      if(String(args[1]?.body).includes('getMultipleAccounts'))
        await new Promise(resolve=>setTimeout(resolve,560))
      return response
    }
    window.samples=[]
    const observe=()=>{
      const el=document.querySelector('dialog[open]')
      if(el){
        const {x,y,width,height}=el.getBoundingClientRect()
        const shell=getComputedStyle(el),body=getComputedStyle(document.getElementById('sheetBody'))
        if(shell.backgroundColor!=='rgb(11, 15, 22)')throw Error('Unexpected modal background')
        // Proof composites as one surface so its background cannot cover
        // the chart before the text appears. Wallet fades its content.
        if(el.dataset.panel==='proof'?body.opacity!=='1':shell.opacity!=='1')throw Error('Unexpected fade layer')
        window.samples.push({t:performance.now(),x,y,width,height,center:x+width/2,layoutTop:el.offsetTop,opacity:shell.opacity*body.opacity,
          backdrop:+getComputedStyle(el,'::backdrop').opacity,
          close:document.querySelector('#close').getBoundingClientRect().top,
          rows:document.querySelectorAll('#mine button').length})
      }
      requestAnimationFrame(observe)
    }
    requestAnimationFrame(observe)
  },receiver)
  const trace=async(name,open,ready,close)=>{
    await p.evaluate(()=>{window.samples=[]})
    await open()
    await p.locator('#sheet[open]').waitFor()
    await ready?.()
    await p.waitForFunction(()=>window.samples.filter(f=>f.opacity===1&&f.t-window.samples[0].t>=205).length>=6)
    const settled=await p.evaluate(()=>window.samples.length)
    await capture(name)
    await close()
    await p.locator('#sheet[open]').waitFor({state:'detached'})
    const frames=await p.evaluate(()=>window.samples)
    const atRest=frames.slice(0,settled).filter(f=>f.opacity===1&&f.t-frames[0].t>=205)
    const extremes=(a,k)=>Math.max(...a.map(v=>v[k]))-Math.min(...a.map(v=>v[k]))
    const fade=frames.slice(0,settled).filter(f=>f.opacity>0&&f.opacity<1)
    const exit=frames.slice(settled).filter(f=>f.opacity>0&&f.opacity<1)
    const row={name,n:frames.length,entered:fade.length,exited:exit.length,layoutShift:extremes(frames,'layoutTop'),
      topMovement:extremes(atRest,'y'),heightChange:extremes(atRest,'height'),horizontal:extremes(frames,'center'),
      closeMovement:extremes(atRest,'close'),rows:frames.at(-1)?.rows,
      backdropFrames:frames.filter(f=>f.backdrop>0&&f.backdrop<1).length,
      focus:await p.evaluate(()=>document.activeElement?.id)}
    result.checks.push(row)
    writeFileSync(out+'/'+w+'-'+name+'.json',JSON.stringify(frames))
    console.log(w,JSON.stringify(row))
    if(before)return
    if(name==='reopened')assert(frames.every(frame=>frame.rows>=5),'lost cached Relics on reopen')
    assert(atRest.length>=2)
    assert.equal(row.layoutShift,0)
    assert(row.topMovement<.51&&row.heightChange<.51&&row.closeMovement<.51&&row.horizontal<.51,'panel moved while loading')
    if(reduce)assert.equal(fade.length+exit.length+row.backdropFrames,0)
    else{
      assert(fade.length>=3&&exit.length>=2&&row.backdropFrames>=3,'missing dialog or backdrop animation')
      for(let i=1;i<fade.length;i++)assert(fade[i].opacity>=fade[i-1].opacity-.001&&fade[i].y<=fade[i-1].y+.01,'entry reversed')
      for(let i=1;i<exit.length;i++)assert(exit[i].opacity<=exit[i-1].opacity+.001&&exit[i].y>=exit[i-1].y-.01,'exit reversed')
    }
    assert.equal(row.focus,name==='proof'?'proof':'wallet')
  }
  try{
    await p.goto(previewUrl(),{waitUntil:'domcontentloaded',timeout:33000})
    await p.locator('body[data-ready] #chart').waitFor()
    await p.evaluate(()=>document.fonts.ready)
    await press('wallet')
    await p.locator('#mine').getByText(/No Relics/i).waitFor()
    await capture('empty')
    await press('ext0')
    await p.locator('#sheet[open]').waitFor({state:'detached'})
    assert.equal(await p.locator('#wallet').getAttribute('data-address'),receiver)
    await trace('wallet',()=>press('wallet'),async()=>{
      await p.waitForTimeout(300)
      await capture('loading')
      await p.locator('#mine button').first().waitFor()
      assert(await p.locator('#mine button').count()>=5)
    },()=>press('close'))
    if(!before){
      await trace('proof',()=>press('proof'),null,()=>p.keyboard.press('Escape'))
      await trace('reopened',()=>press('wallet'),async()=>{
        await p.locator('#mine button').first().waitFor()
        const box=await p.locator('#mine').evaluate(e=>{
          e.scrollTop=e.scrollHeight
          return {last:e.lastElementChild.getBoundingClientRect().bottom,end:e.getBoundingClientRect().bottom,
            outer:document.querySelector('dialog').scrollHeight-document.querySelector('dialog').clientHeight}
        })
        result.scroll=box
        assert(box.last<=box.end+1&&box.end<=h+1&&box.outer<=1)
      },()=>p.mouse.click(15,15))
      await p.locator('#wallet').focus()
      await p.keyboard.press('Enter')
      await p.waitForTimeout(45)
      await p.keyboard.press('Escape')
      await p.locator('#sheet[open]').waitFor({state:'detached'})
      await press('proof')
      await p.waitForTimeout(950)
      assert.equal(await p.locator('#modalTitle').textContent(),'MagicBlock ER')
      await press('close')
      await p.locator('#sheet[open]').waitFor({state:'detached'})
      if(!mobile&&process.argv.includes('--stress')){
        // Vary the phase of the click within one display interval. On
        // WebKit an exit could briefly jump from ~0.02 opacity back to 0.8.
        result.repeated=await p.evaluate(async()=>{
          const stats={closed:0,entryReversals:0,exitReversals:0}
          for(let i=0;i<55;i++){
            window.samples=[]
            document.getElementById('proof').click()
            await Promise.resolve()
            const sheet=document.getElementById('sheet')
            await Promise.allSettled(sheet.getAnimations().map(a=>a.finished))
            await new Promise(resolve=>setTimeout(resolve,5+i%15))
            for(let j=1;j<window.samples.length;j++){
              if(window.samples[j].opacity<window.samples[j-1].opacity-.001)stats.entryReversals++
            }
            const start=performance.now()
            let last=1
            document.getElementById('close').click()
            while(sheet.isConnected){
              if(performance.now()-start>1000)throw Error('Closed dialog was not removed')
              await new Promise(resolve=>requestAnimationFrame(resolve))
              if(!sheet.isConnected)break
              const opacity=Number(getComputedStyle(sheet).opacity)
              if(opacity>last+.001)stats.exitReversals++
              last=opacity
            }
            stats.closed++
          }
          return stats
        })
        console.log(engine,'repeated dialogs',result.repeated)
        assert.deepEqual(result.repeated,{closed:55,entryReversals:0,exitReversals:0})
      }
      assert.deepEqual(errors,[])
    }
  }finally{await ctx.close();writeFileSync(out+'/checks.json',JSON.stringify(results,null,2)+'\n')}
 }
}finally{await browser.close()}
