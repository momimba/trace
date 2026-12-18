// Read-only market, guide and footer checks. No signatures, posts or writes.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {authorize,previewUrl} from './preview.mjs'
import {ER,POOL,PROGRAM,explorer} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'
import {viewports as cases} from './viewports.mjs'

const engine=process.env.ENGINE||'chromium'
const root=previewUrl()
const out='build/'+(process.env.MATRIX||'local')+'/instant/'+engine
const only=process.argv.slice(2)
const browser=await (engine==='webkit'?webkit:chromium).launch()
const reports=[]
// Observe the actual CSS slide on animation frames. Exercise a full trip
// and retarget it in both directions before the 240ms travel time elapses.
async function switchMotion(){
  const rail=document.querySelector('#markets'),buttons=[...rail.querySelectorAll('button')]
  const box=el=>{const b=el.getBoundingClientRect();return [b.x,b.y,b.width,b.height]}
  const layout=()=>buttons.flatMap(b=>[...box(b),...box(b.querySelector('.asset-badge'))]).join(',')
  const fixed=layout(),stride=box(buttons[1])[0]-box(buttons[0])[0]
  const position=()=>new DOMMatrix(getComputedStyle(rail,'::before').transform).e/stride
  const fixedTargets=buttons.every(b=>getComputedStyle(b).borderTopWidth==='0px')
  const sequence=[[0,1],[360,3],[450,2],[520,0],[610,3],[680,1],[740,2],[820,0]]
  const frames=[]
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const start=await next()
  let time=0,target=0,shift=false,wrong=false
  while(time<1180){
    if(sequence.length&&time>=sequence[0][0]){
      target=sequence.shift()[1]
      buttons[target].click()
    }
    const positionNow=layout()
    if(!shift&&positionNow!==fixed)shift={time,target,fixed,positionNow}
    wrong||=document.body.dataset.asset!==buttons[target].dataset.market||
      rail.querySelector('[aria-pressed=true]')!==buttons[target]
    frames.push([time,position()])
    time=(await next())-start
  }
  const first=frames.filter(([t])=>t<340).map(([,x])=>x)
  const steps=first.slice(1).map((x,i)=>x-first[i])
  const right=frames.map(([,x])=>x)
  return {fixedTargets,shift,wrong,hz:1000*frames.length/time,
    firstStep:steps.find(dx=>dx>.0001),peakStep:Math.max(...steps),moving:steps.filter(dx=>dx>.0001).length,
    backwards:steps.some(dx=>dx<-.001),landed:first.at(-1),min:Math.min(...right),max:Math.max(...right),last:right.at(-1)}
}
function monitor(){
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
  const stats=window.events={subscriptions:[],disconnects:0,blanks:[],active:false,history:0,switches:[],errors:[]}
  const intro=stats.intro={beats:[],frames:[],pulse:[],cls:0}
  // Measure the full duration from the entrance flag. A late first rAF
  // on a cold WebKit process would otherwise shorten the measured intro.
  new MutationObserver(()=>{
    if(document.body?.hasAttribute('data-enter'))intro.start??=performance.now()
    else if(intro.start)intro.end??=performance.now()
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-enter']})
  if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
    new PerformanceObserver(list=>{
      for(const row of list.getEntries())if(!row.hadRecentInput&&!(row.startTime>=intro.end))intro.cls+=row.value
    }).observe({type:'layout-shift',buffered:true})
  }
  document.addEventListener('animationstart',e=>{
    if(!['lock-on','open-left','open-right','unseal','roll'].includes(e.animationName))return
    const style=getComputedStyle(e.target,e.pseudoElement||null)
    intro.beats.push([e.animationName,style.animationDelay,style.animationDuration])
  })
  const watch=ms=>{
    if(document.body?.hasAttribute('data-enter'))intro.frames.push(ms)
    else if(intro.end)return
    requestAnimationFrame(watch)
  }
  requestAnimationFrame(watch)
  const send=WebSocket.prototype.send
  const sockets=new WeakMap()
  WebSocket.prototype.send=function(data){
    const req=JSON.parse(data)
    if(req.method==='accountSubscribe'){
      if(!sockets.has(this)){
        const keys=[]
        sockets.set(this,keys)
        stats.subscriptions.push(keys)
      }
      sockets.get(this).push(req.params[0])
    }
    if(req.method==='accountUnsubscribe')stats.disconnects++
    return send.call(this,data)
  }
  const c=CanvasRenderingContext2D.prototype,fill=c.fillText,stroke=c.stroke
  const clear=c.clearRect,arc=c.arc
  let radius=0
  c.arc=function(x,y,r,...args){
    if(this.canvas.id==='chart')radius=r
    return arc.call(this,x,y,r,...args)
  }
  window.paints=[]
  c.clearRect=function(...args){
    if(this.canvas.classList.contains('guide-plot'))window.paints.push(performance.now())
    return clear.apply(this,args)
  }
  c.fillText=function(s,...args){
    if(this.canvas.id==='chart'&&s==='Draw here')window.hintPosition=args
    if(stats.active&&s.startsWith('Connecting'))stats.blanks.push(s)
    return fill.call(this,s,...args)
  }
  c.stroke=function(...args){
    if(this.canvas.id==='chart'&&radius>=7&&this.strokeStyle==='#c8ff2e')intro.pulse.push([performance.now(),radius])
    radius=0
    if(this.canvas.id==='chart'&&String(this.strokeStyle).toLowerCase()==='#f8fafc'&&[2.1,2.55].some(n=>Math.abs(n-this.lineWidth)<.001)&&this.globalAlpha>=.5){
      stats.history++
      intro.white??=performance.now()
      if(this.canvas.dataset.historyReady==='true')intro.history??=performance.now()
    }
    return stroke.apply(this,args)
  }
  const rect=el=>{
    // The press transform is deliberately local to the hit target.
    if(el.dataset.market)return [el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight]
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height]
  }
  const positions=()=>['#network','#sound','#wallet','#delta','#chart',...['SOL','BTC','ETH','HYPE'].map(t=>'[data-market='+t+']')].map(s=>rect(document.querySelector(s)))
  const text=s=>document.querySelector(s).textContent
  let before
  const check=()=>{
    if(!stats.active)return
    if(!document.querySelector('#network[data-status=LIVE]')||!/^\$\d+\.\d+$/.test(text('#price'))||!text('#delta').endsWith('%'))stats.errors.push('placeholder '+text('#connection')+' '+text('#price'))
    if(JSON.stringify(positions())!==stats.positions)stats.errors.push('geometry '+JSON.stringify(positions()))
  }
  window.begin=()=>{
    stats.positions=JSON.stringify(positions())
    stats.openAtSwitch=stats.subscriptions.length
    stats.active=true
  }
  const sample=()=>{check();requestAnimationFrame(sample)}
  requestAnimationFrame(sample)
  document.addEventListener('pointerdown',check,true)
  document.addEventListener('click',e=>{
    if(!stats.active||!e.target.closest('[data-market]'))return
    const t=performance.now()
    before=stats.history
    const market=e.target.closest('[data-market]').dataset.market
    queueMicrotask(()=>queueMicrotask(()=>{
      // Native click listeners may have their own microtask checkpoints.
      if(document.body.dataset.asset===market)check()
    }))
    const onClick=()=>{
      const ms=performance.now()-t
      check()
      stats.switches.push({market,ms,history:stats.history-before,asset:document.body.dataset.asset,price:text('#price'),percent:text('#delta')})
    }
    window.addEventListener('click',onClick,{once:true})
  },true)
}
// Sample actual backing pixels every animation frame, including the first
// visible dialog frame. Neither a cleared chart nor an empty shell can pass.
function watchProof(){
  const chart=document.querySelector('#chart'),box=chart.getBoundingClientRect()
  const frame=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  const shape=[chart.width,chart.height,box.x,box.y,box.width,box.height,scrollY].join()
  const frames=[]
  let id
  function sample(){
    const now=chart.getBoundingClientRect()
    const layout=[chart.width,chart.height,now.x,now.y,now.width,now.height,scrollY].join()
    const sheet=document.querySelector('#modalRoot dialog[open][data-panel=proof]')
    frame.clearRect(0,0,96,96)
    frame.drawImage(chart,0,0,96,96)
    const data=frame.getImageData(0,0,96,96).data
    let ink=0
    for(let i=3;i<data.length;i+=4)if(data[i]>48)ink++
    frames.push([layout===shape&&chart===document.getElementById('chart'),ink,
      sheet?Number(getComputedStyle(sheet).opacity):null,
      sheet?Number(getComputedStyle(document.getElementById('sheetBody')).opacity):null,
      layout!==shape?[shape,layout]:undefined])
    id=requestAnimationFrame(sample)
  }
  sample()
  window.endProof=()=>{cancelAnimationFrame(id);return frames}
}
async function navigation(p,mobile,dir){
  const nav=await p.evaluate(()=>{
    const node=id=>document.getElementById(id)
    const style=id=>getComputedStyle(node(id))
    const box=id=>node(id).getBoundingClientRect()
    const visible=['home','boardLink','how','sound','network','wallet'].filter(id=>box(id).width)
    return {
      visible,center:visible.map(id=>box(id).y+box(id).height/2),
      heights:visible.map(id=>box(id).height),gaps:visible.slice(1).map((id,i)=>box(id).left-box(visible[i]).right),
      header:[box('hud').height,style('hud').backgroundColor,style('hud').borderBottomColor],
      brand:[node('home').innerText,style('home').fontFamily,style('home').fontWeight,style('home').fontSize],
      controls:['boardLink','how','sound'].map(id=>[style(id).color,style(id).fontSize,style(id).fontWeight,style(id).borderWidth,style(id).transitionDuration]),
      speaker:node('sound').querySelector('svg').clientWidth,
      wallet:[node('wallet').innerText,style('wallet').paddingLeft,style('wallet').backgroundColor,style('wallet').borderTopColor,style('wallet').fontSize,style('wallet').fontWeight],
      network:[style('network').paddingLeft,style('network').backgroundColor,style('network').borderTopColor,style('network').color,
        node('network').tabIndex,node('network').firstElementChild.offsetWidth,getComputedStyle(node('network').firstElementChild).backgroundColor]
    }
  })
  assert.deepEqual(nav.header,[56,'rgb(7, 9, 13)','rgba(255, 255, 255, 0.06)'])
  assert.deepEqual(nav.brand,['TRACE','Sora','700',mobile?'15px':'20px'])
  assert.deepEqual(nav.visible,mobile?['home','how','sound','wallet']:['home','boardLink','how','sound','network','wallet'])
  assert(nav.center.every(y=>Math.abs(y-27.5)<.51)&&nav.heights.slice(1).every(h=>h===(mobile?32:36)),JSON.stringify(nav))
  assert(nav.gaps.every(g=>g>=7.99))
  if(mobile)assert.deepEqual(nav.gaps.slice(-2),[8,8])
  else assert.deepEqual(nav.gaps.slice(0,2),[28,28])
  for(const control of nav.controls)assert.deepEqual(control,['rgb(139, 149, 165)','13.5px','500','0px','0.15s'])
  assert.equal(nav.speaker,16)
  assert.deepEqual(nav.wallet,['Wallet',mobile?'14px':'16px','rgb(19, 22, 30)','rgba(255, 255, 255, 0.12)','13px','600'])
  if(!mobile)assert.deepEqual(nav.network,['14px','rgba(255, 255, 255, 0.02)','rgba(255, 255, 255, 0.1)','rgb(203, 213, 225)',-1,6,'rgb(34, 197, 94)'])
  const toggle=p.locator('#sound')
  const sound=await toggle.innerHTML()
  for(const on of [false,true]){
    if(mobile)await toggle.tap()
    else await toggle.click()
    await p.mouse.move(2,2)
    await toggle.evaluate(e=>Promise.all(e.getAnimations().map(a=>a.finished)))
    assert.equal(await toggle.getAttribute('aria-pressed'),String(on))
    assert.equal(await toggle.innerHTML()===sound,on)
    assert.equal(await toggle.evaluate(e=>getComputedStyle(e.firstElementChild).stroke),'rgb(139, 149, 165)')
    if(!on)await p.locator('#hud').screenshot({path:dir+'/muted.png',scale:'css'})
  }
  if(!mobile){
    for(const id of ['boardLink','how','sound','wallet']){
      const el=p.locator('#'+id)
      await el.hover()
      const colors=await el.evaluate(async e=>{
        await Promise.all(e.getAnimations().map(a=>a.finished))
        const s=getComputedStyle(e)
        return [s.color,s.backgroundColor,s.borderTopColor]
      })
      assert.equal(colors[0],'rgb(248, 250, 252)',id+' hover')
      if(id==='wallet')assert.deepEqual(colors.slice(1),['rgb(25, 29, 40)','rgba(255, 255, 255, 0.24)'])
    }
    const url=p.url()
    await p.locator('#boardLink').click()
    await p.waitForFunction(()=>Math.abs(document.getElementById('leaderboard').getBoundingClientRect().top-24)<1)
    assert.equal(await p.evaluate(()=>document.activeElement.id),'boardHeading')
    assert.equal(p.url(),url)
    // Let the compositor finish the last fractional scroll step before
    // returning to the top and starting the independent portal test.
    await p.evaluate(async()=>{
      const frame=()=>new Promise(r=>requestAnimationFrame(r))
      await frame()
      await frame()
      scrollTo({top:0,behavior:'instant'})
      await frame()
      await frame()
    })
    assert.equal(await p.evaluate(()=>scrollY),0)
  }
  return nav
}
try{
  for(const [width,height] of cases){
    const size=width+'x'+height
    if(only.length&&!only.includes(size))continue
    const dir=out+'/'+size
    mkdirSync(dir,{recursive:true})
    const mobile=width<640
    const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,locale:'en-US',colorScheme:'dark',deviceScaleFactor:mobile?2:1})
    await authorize(ctx)
    const p=await ctx.newPage()
    p.setDefaultTimeout(15500)
    const errors=[],scans=[],row={size,errors,scans}
    reports.push(row)
    p.on('request',req=>{
      if(req.method()!=='POST'||req.url()!==new URL(ER).href)return
      const {method,params}=req.postDataJSON()
      if(method==='getMultipleAccounts'&&params[0].includes(POOL[0].address))scans.push(params[1].commitment)
    })
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(monitor)
    if(process.env.DELAY_HISTORY==='1'){
      // Reproduce a fast first quote and a cold history endpoint. Keep
      // the actual prices and subscriptions untouched.
      await p.addInitScript(()=>{
        const request=window.fetch
        window.fetch=async(...args)=>{
          const response=request(...args)
          if(args[0]==='/api/history?asset=all'){
            while(!document.querySelector('#network[data-status=LIVE]'))await new Promise(r=>requestAnimationFrame(r))
            await new Promise(r=>setTimeout(r,510))
          }
          return response
        }
      })
    }
    const id=s=>p.locator('#'+s)
    const press=loc=>mobile?loc.tap():loc.click()
    const tap=s=>press(id(s))
    const closed=()=>p.locator('dialog').waitFor({state:'detached'})
    const copy=async(button,value)=>{
      await id(button).evaluate(el=>{
        const label=el.innerHTML
        let start=0,toast=false
        window.copied=window.feedback=null
        const check=new MutationObserver(()=>{
          toast||=!document.getElementById('toast').hidden
          if(el.hasAttribute('data-copied'))start||=performance.now()
          else if(start){
            check.disconnect()
            window.feedback={ms:performance.now()-start,restored:el.innerHTML===label,toast}
          }
        })
        check.observe(document.body,{attributes:true,childList:true,subtree:true})
      })
      await tap(button)
      await p.locator('#'+button+'[data-copied] svg').waitFor()
      assert.equal(await id(button).innerText(),'Copied')
      assert.equal(await p.evaluate(()=>window.copied),value)
      await p.waitForFunction(()=>window.feedback)
      const {ms,toast,restored}=await p.evaluate(()=>window.feedback)
      assert(!toast&&restored&&ms>=1990&&ms<2150)
      return ms
    }
    const cadence=async step=>{
      const sample=await p.evaluate(async()=>{
        const c=[...document.querySelectorAll('.guide-plot')].find(el=>el.clientWidth)
        const dpr=c.width/c.clientWidth
        window.paints=[]
        await new Promise(resolve=>setTimeout(resolve,1250))
        const f=window.paints
        const gaps=f.slice(1).map((v,i)=>v-f[i]).sort((a,b)=>a-b)
        return {count:f.length,hz:1000*(f.length-1)/(f.at(-1)-f[0]),p50:gaps[Math.floor(gaps.length*.5)],p95:gaps[Math.floor(gaps.length*.95)],dpr}
      })
      row[step]=sample
      assert(sample.hz>=53&&sample.p50<19&&sample.dpr===(mobile?2:1),step+' '+JSON.stringify(sample))
    }
    const shot=async label=>{
      await p.waitForTimeout(280)
      const capture=await p.screenshot({path:dir+'/'+label+'.png',scale:'css'})
      const layout=await p.evaluate(()=>{
        const sheet=document.querySelector('dialog[open]')
        const rect=sheet?.getBoundingClientRect()
        const copy=sheet?.querySelector('#guideText')
        const lines=copy?Math.round(copy.offsetHeight/parseFloat(getComputedStyle(copy).lineHeight)):0
        return [document.documentElement.scrollWidth-innerWidth,
          sheet?sheet.scrollWidth-sheet.clientWidth:0,sheet?sheet.scrollHeight-sheet.clientHeight:0,
          copy&&lines>2?lines:0,
          copy?document.querySelector('#content').scrollWidth-document.querySelector('#content').clientWidth:0,
          rect?Math.round(rect.left+rect.width/2-innerWidth/2):0,
          rect?Math.round(sheet.dataset.panel==='wallet'&&innerWidth<=720?
            rect.bottom-innerHeight:rect.top+rect.height/2-innerHeight/2):0]
      })
      assert(layout.every(n=>Math.abs(n)<=1),label+' layout '+layout)
      return capture
    }
    try{
      await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
      await p.locator('body[data-ready] #chart[data-history-ready=true]').waitFor({timeout:26000})
      await p.locator('.leader').first().waitFor()
      await p.evaluate(()=>document.fonts.ready)
      assert.equal(await p.locator('dialog,#howHeading,.how').count(),0)
      assert.equal(await p.locator('#how span').isVisible(),!mobile)
      assert.equal(await p.locator('#how').evaluate(el=>el.offsetTop===document.querySelector('#sound').offsetTop),true)
      await p.waitForFunction(()=>window.events.intro.end)
      const initial=await shot('initial')
      // Check the composited screenshot. A recorded fillText call and even
      // a backing-store read can succeed while WebKit only shows the arrow.
      row.hintInk=await p.evaluate(async png=>{
        const [x,y]=window.hintPosition
        const box=document.getElementById('chart').getBoundingClientRect()
        const image=new Image()
        image.src='data:image/png;base64,'+png
        await image.decode()
        const ctx=document.createElement('canvas').getContext('2d')
        ctx.drawImage(image,Math.round(box.left+x)-27,Math.round(box.top+y)-9,54,18,0,0,54,18)
        const pixels=ctx.getImageData(0,0,54,18).data
        let lime=0
        for(let i=0;i<pixels.length;i+=4)if(pixels[i]>145&&pixels[i+1]>175&&pixels[i+2]<110)lime++
        return lime
      },initial.toString('base64'))
      assert(row.hintInk>70,'Missing Draw here text at the end of the sweep')
      row.entrance=await p.evaluate(()=>window.events.intro)
      const {beats,frames,pulse,start,end,cls}=row.entrance
      for(const [name,delay,duration] of [['lock-on',0,.26],['open-left',.16,.36],['open-right',.16,.36],['unseal',.22,.3]]){
        assert(beats.some(([n,d,t])=>n===name&&parseFloat(d)===delay&&parseFloat(t)===duration),JSON.stringify(beats))
      }
      assert(pulse.length>=7&&pulse.every(([,r],i)=>!i||r>=pulse[i-1][1])&&pulse.at(-1)[1]>23)
      const ms=end-start
      row.sweep={ms,hz:1000*(frames.length-1)/(frames.at(-1)-frames[0]),sonar:pulse[0][0]-start,cls}
      assert.equal(cls,0)
      assert(ms>=820&&ms<1000&&row.sweep.hz>=50&&Math.abs(row.sweep.sonar-520)<55,JSON.stringify(row.sweep))
      row.status=await id('connection').textContent()
      assert.equal(row.status,'Devnet')
      assert.equal(await p.locator('#hud .chip,button#network,.brand-group #network,#network svg').count(),0)
      assert.equal(await id('network').getAttribute('title'),'Solana Devnet · MagicBlock EU')
      row.nav=await navigation(p,mobile,dir)
      await p.evaluate(watchProof)
      await tap('proof')
      await p.locator('[data-panel="proof"]').waitFor()
      assert.equal(await id('modalTitle').textContent(),'MagicBlock ER')
      assert((await id('content').innerText()).includes('EU ER · Devnet'))
      assert.match(await id('recentER').textContent(),/^\d+ ms median/)
      await p.waitForTimeout(210)
      row.proofFrames=await p.evaluate(()=>window.endProof())
      assert(row.proofFrames.every(([same,ink,opacity,body])=>same&&ink>20&&(opacity===null||body===1)))
      assert(row.proofFrames.some(([, ,o])=>o>0&&o<1)&&row.proofFrames.at(-1)[2]===1)
      await p.screenshot({path:dir+'/proof.png',scale:'css'})
      row.proofCopy=await copy('copyProgram',PROGRAM)
      await tap('close')
      await closed()
      await tap('wallet')
      await p.locator('dialog[data-panel=wallet]').waitFor()
      assert.equal(await id('walletNetwork').isVisible(),mobile)
      if(mobile)assert.equal(await id('walletNetwork').innerText(),'Devnet')
      await shot('wallet')
      row.walletCopy=await copy('copy',await id('wallet').getAttribute('data-address'))
      await tap('walletHelp')
      await p.locator('#walletInfo:not([inert])').waitFor()
      assert.equal(await id('walletHelp').getAttribute('aria-expanded'),'true')
      // Touch browsers can hit-test the generated click after pointerup.
      // A moving Back control then hands the click to the sheet instead.
      row.walletBack=await id('infoClose').evaluate(async button=>{
        const samples=[],start=performance.now()
        do{
          const r=button.getBoundingClientRect()
          const x=r.left+r.width/2,y=r.top+r.height/2
          samples.push([x,y,document.elementFromPoint(x,y)?.closest('button')===button])
          await new Promise(requestAnimationFrame)
        }while(performance.now()-start<225)
        return {samples:samples.length,hit:samples.every(s=>s[2]),
          movement:Math.max(...samples.map(([x,y])=>Math.hypot(x-samples[0][0],y-samples[0][1])))}
      })
      assert(row.walletBack.hit&&row.walletBack.movement<.1,JSON.stringify(row.walletBack))
      await shot('wallet-info')
      assert(await id('walletInfo').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await tap('infoClose')
      assert.equal(await id('walletHelp').getAttribute('aria-expanded'),'false')
      await tap('close')
      await closed()
      if(!mobile){
        const inactive=p.locator('[data-market=BTC]')
        await inactive.hover()
        await p.waitForTimeout(170)
        row.hover=await inactive.evaluate(e=>[getComputedStyle(e,'::before').backgroundColor,getComputedStyle(e).color])
        assert.deepEqual(row.hover,['rgba(255, 255, 255, 0.06)','rgb(248, 250, 252)'])
        const hitbox=await inactive.boundingBox()
        await p.mouse.down()
        await p.waitForTimeout(110)
        row.scale=await inactive.evaluate(e=>new DOMMatrix(getComputedStyle(e.querySelector('.asset-badge')).transform).a)
        assert(Math.abs(row.scale-.96)<.001)
        assert.deepEqual(await inactive.boundingBox(),hitbox)
        await p.mouse.move(3,3)
        await p.mouse.up()
        // The separate press test scales only the badge. Measure the
        // switch from rest, never midway through the release transition.
        await p.waitForFunction(()=>getComputedStyle(document.querySelector('[data-market=BTC] .asset-badge')).transform==='none')
      }
      row.slide=await p.evaluate(switchMotion)
      const {fixedTargets,shift,wrong,firstStep,peakStep,moving,backwards,landed,min,max,last}=row.slide
      assert(fixedTargets&&!shift&&!wrong&&!backwards,JSON.stringify(row.slide))
      assert(firstStep<.15&&peakStep<.34&&moving>=10,JSON.stringify(row.slide))
      assert(Math.abs(landed-1)<.001&&min>=-.001&&max<=3.001&&Math.abs(last)<.001,JSON.stringify(row.slide))
      // Price readiness also works over HTTP. Establish the initial socket
      // before measuring whether a rapid switch opens a *second* connection.
      await p.waitForFunction(()=>window.events.subscriptions.at(-1)?.length===4&&
        document.querySelector('#network[data-status="LIVE"][data-transport="WebSocket"]')&&
        !document.querySelector('[data-market][data-paused]'),null,{timeout:30000})
      await p.evaluate(()=>window.begin())
      for(let cycle=0;cycle<2;cycle++){
        for(const m of ['BTC','ETH','HYPE','SOL'])await press(p.locator('[data-market='+m+']'))
      }
      await p.waitForTimeout(280)
      row.motion=await p.evaluate(()=>{
        const e=window.events
        e.active=false
        const style=getComputedStyle(document.querySelector('#markets'),'::before')
        return {...e,transition:style.transitionDuration,easing:style.transitionTimingFunction,weights:[...document.querySelectorAll('#markets .asset-badge')].map(s=>getComputedStyle(s).fontWeight)}
      })
      assert.equal(row.motion.disconnects,0)
      // Reconnecting before the switch test can legitimately resubscribe.
      // Each connection must subscribe exactly once to every market, and
      // switching must neither unsubscribe nor create another connection.
      assert(row.motion.openAtSwitch>0)
      assert.equal(row.motion.subscriptions.length,row.motion.openAtSwitch)
      for(const keys of row.motion.subscriptions)assert.deepEqual(keys.toSorted(),MARKETS.map(m=>m.feed).sort())
      assert.deepEqual(row.motion.errors,[])
      assert.deepEqual(row.motion.blanks,[])
      assert.equal(row.motion.switches.length,8)
      for(const s of row.motion.switches){
        assert.equal(s.asset,s.market)
        assert(s.history>0,'missing new history '+JSON.stringify(s))
        assert(s.ms<16,'switch handler too slow '+JSON.stringify(s))
      }
      assert.equal(row.motion.transition,'0.24s')
      assert.deepEqual(row.motion.weights,['600','600','600','600'])
      // Rapid switching checks the hit boxes. Also wait for a separate,
      // visibly different live price in each market, excluding placeholders.
      row.ticks=[]
      const bounds=()=>id('chart').boundingBox()
      const fixed=await bounds()
      for(const ticker of ['BTC','ETH','HYPE','SOL']){
        await press(p.locator('[data-market='+ticker+']'))
        await p.locator('body[data-asset='+ticker+'][data-ready]').waitFor()
        const first=await id('price').textContent()
        assert.match(first,/^\$\d+\.\d+$/)
        const next=await p.waitForFunction(value=>{
          const current=document.getElementById('price').textContent
          return current!==value&&/^\$\d+\.\d+$/.test(current)&&current
        },first,{timeout:35000})
        row.ticks.push({ticker,first,second:await next.jsonValue()})
        assert.deepEqual(await bounds(),fixed)
      }
      await p.emulateMedia({reducedMotion:'reduce'})
      const instant=await p.evaluate(()=>{
        const group=document.querySelector('#markets')
        const x=()=>new DOMMatrix(getComputedStyle(group,'::before').transform).e
        const end=group.lastElementChild.offsetLeft
        group.lastElementChild.click()
        const right=x()
        group.firstElementChild.click()
        return Math.abs(right-end)<1&&x()===0
      })
      assert(instant,'Reduced motion should select immediately')
      await p.emulateMedia({reducedMotion:'no-preference'})
      await tap('how')
      await shot('breakout')
      await cadence('step1')
      const canvas=p.locator('.guide-drawing .guide-plot')
      const pixels=()=>canvas.evaluate(c=>c.toDataURL())
      let previous=await pixels()
      for(const [index,name] of [[1,'reversal'],[2,'dip']]){
        await press(p.locator('#guideControls .guide-drawing button').nth(index))
        await shot(name)
        const current=await pixels()
        assert(previous!==current,'preset did not change curve')
        previous=current
      }
      const box=await canvas.boundingBox()
      await p.mouse.move(box.x+box.width*.3,box.y+106)
      await p.mouse.down()
      await p.mouse.move(box.x+box.width*.95,box.y+74,{steps:10})
      await p.mouse.up()
      assert.equal(await p.locator('#guideControls .guide-drawing [aria-pressed=true]').count(),0)
      await press(p.locator('#guideControls .guide-drawing button').first())
      await tap('guideNext')
      const field=id('guideError')
      await p.waitForTimeout(210)
      await cadence('step2')
      row.grades=[]
      for(const [error,value,grade] of [[.4,'96.7%','SNIPER'],[2.7,'77.5%','CLEAN'],[4.9,'59.2%','SHAKY'],[11.5,'4.2%','REKT']]){
        await field.fill(String(error))
        const data=await p.locator('#guideStage .guide-scoring').evaluate(el=>[el.querySelector('.guide-score').textContent,el.querySelector('.guide-stamp').textContent])
        assert.deepEqual(data,[value,grade])
        row.grades.push(data)
        await shot(grade)
      }
      await field.press('Home')
      await field.press('ArrowRight')
      assert.equal(await id('guideBps').textContent(),'0.5 bps')
      await field.fill('2.7')
      await tap('guideNext')
      await shot('relic')
      assert.equal(await id('guideAction').textContent(),'Share')
      assert.equal(await p.locator('.guide-ticket .guide-score').textContent(),'77.5%')
      assert.equal(await p.locator('.guide-ticket .guide-stamp').textContent(),'CLEAN')
      await press(p.locator('#guideControls button').filter({hasText:'Transfer to wallet'}))
      await shot('preview-transfer')
      assert.equal(await id('guideAction').textContent(),'Transfer')
      assert.equal(await id('guideAction').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(59, 244, 197)')
      await tap('guideBack')
      assert.equal(await field.inputValue(),'2.7')
      await tap('guideNext')
      await tap('guideNext')
      await closed()
      assert.equal(await p.evaluate(()=>document.activeElement?.id),'chart')
      await tap('how')
      assert.equal(await id('guideTitle').textContent(),'Trace 20 seconds')
      await p.keyboard.press('Escape')
      await closed()
      await tap('how')
      await p.waitForTimeout(190)
      await p.mouse.click(4,4)
      await closed()
      await id('protocol').evaluate(el=>el.scrollIntoView())
      await shot('rail')
      row.rail=await p.locator('.kpis').evaluate(el=>{
        const style=getComputedStyle(el)
        return {columns:style.gridTemplateColumns.split(' ').length,top:style.borderTopWidth,bottom:style.borderBottomWidth,
          divider:getComputedStyle(el.children[1]).borderLeftWidth,latency:getComputedStyle(document.querySelector('#latency')).color,
          best:getComputedStyle(document.querySelector('#topScore')).color,values:[...el.querySelectorAll('dd:not(.sr-only)')].map(e=>e.innerText)}
      })
      assert.equal(row.rail.columns,width<=780?2:4)
      assert.equal(row.rail.top+row.rail.bottom+row.rail.divider,'1px1px1px')
      assert.equal(row.rail.latency,'rgb(59, 244, 197)')
      assert.equal(row.rail.best,'rgb(200, 255, 46)')
      assert.match(row.rail.values[1],/^\d+(\.\d)?%$/)
      assert.match(row.rail.values[2],/^\d+ ms$/)
      await tap('refreshBoard')
      await p.locator('#refreshBoard:enabled').waitFor()
      assert(scans.length>=2&&scans.every(v=>v==='finalized'),'Standings read at '+scans.join(', '))
      const best=await p.locator('.leader').first().getAttribute('data-relic')
      const tab=async id=>{
        await tap(id)
        await p.locator('#leaderboard').evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-20))
        await shot(id)
        return p.locator('.leader').evaluateAll(rows=>rows.map(r=>{
          const {x,y,width,height}=r.querySelector('.position').getBoundingClientRect()
          const b=r.getBoundingClientRect()
          return [x,width,y+height/2-b.y-b.height/2,parseFloat(getComputedStyle(r,'::before').width)||0]
        }))
      }
      row.top=await tab('topSnipers')
      row.recent=await tab('recentRelics')
      assert.deepEqual(row.top.slice(0,3).map(r=>r[3]),[2,1,1])
      for(const r of row.top.concat(row.recent))assert.deepEqual(r.slice(0,3),[row.top[0][0],36,0])
      await p.locator('footer').evaluate(el=>el.scrollIntoView())
      await shot('footer')
      row.resources=await p.locator('#resources a').evaluateAll(nodes=>nodes.map(a=>{
        const s=getComputedStyle(a),icon=a.querySelector('svg'),v=getComputedStyle(icon)
        const text=[a.innerText,s.fontSize,s.fontFamily.replace(/['"]/g,''),s.fontWeight,s.letterSpacing]
        return {text,style:[s.borderWidth,s.borderRadius,s.gap,s.color,s.transitionDuration,getComputedStyle(a.parentNode).gap],
          icon:[icon.clientWidth,icon.clientHeight,v.strokeWidth,v.color]}
      }))
      for(const [i,r] of row.resources.entries()){
        assert.deepEqual(r.text,[['Contract','EU Rollup','GitHub'][i],'13px','Instrument Sans','500','normal'])
        assert.deepEqual(r.style,['0px','0px','6px','rgb(107, 114, 128)','0.15s','24px'])
        assert.deepEqual(r.icon,[14,14,'1.5px','rgb(107, 114, 128)'])
      }
      if(!mobile){
        for(const link of await p.locator('#resources a').all()){
          // Check the visible hit target without locator.hover() scrolling
          // the footer to a different position in desktop WebKit.
          const box=await link.boundingBox()
          await p.mouse.move(box.x+box.width/2,box.y+box.height/2,{steps:4})
          await link.evaluate(async el=>{
            if(!el.matches(':hover'))throw Error('Missed footer link '+el.innerText)
            await Promise.all(el.getAnimations().map(a=>a.finished))
          })
          assert.deepEqual(await link.evaluate(a=>[a,a.firstElementChild].map(el=>getComputedStyle(el).color)),
            ['rgb(248, 250, 252)','rgb(248, 250, 252)'])
        }
      }
      row.links=await p.locator('footer a').evaluateAll(anchors=>anchors.map(a=>[a.href,a.offsetTop,a.target,a.rel]))
      assert.deepEqual(row.links.map(x=>x[0]),['https://solana.com/','https://magicblock.gg/','https://www.pyth.network/',explorer(PROGRAM,'address',true),explorer(PROGRAM,'address'),'https://github.com/momimba/trace'])
      assert(row.links.every(a=>a[2]==='_blank'&&a[3]==='noopener noreferrer'))
      row.centers=await p.locator('footer a').evaluateAll(nodes=>nodes.map(el=>el.offsetTop+el.offsetHeight/2))
      assert.equal(new Set(row.centers).size,mobile?2:1)
      row.signature=await id('signature').evaluate(s=>{
        const b=s.getBoundingClientRect(),t=s.querySelector('#letters').getBBox()
        return {width:b.width,bottom:b.bottom,ink:[t.x,t.width]}
      })
      assert.equal(row.signature.width,width)
      assert(Math.abs(row.signature.bottom-height)<=1)
      if(!mobile){
        await p.mouse.move(width*.21,height-80)
        await p.locator('#signature[data-lit]').waitFor()
        await p.waitForTimeout(200)
        const first=await id('beam').getAttribute('gradientTransform')
        await p.mouse.move(width*.74,height-85,{steps:10})
        await shot('lit')
        const second=await id('beam').getAttribute('gradientTransform')
        assert(first&&second&&first!==second)
        row.spotlight=[first,second]
      }
      await tap('topRelic')
      await p.locator('[data-state=VIEWING_RELIC]').waitFor()
      assert.deepEqual(await p.evaluate(()=>window.events.intro),row.entrance,'Entrance replayed')
      assert.equal(new URL(p.url()).searchParams.get('relic'),best)
      assert.deepEqual(errors,[])
      row.pass=true
      console.log(engine,size,'PASS',Math.max(...row.motion.switches.map(s=>s.ms)).toFixed(2)+' ms max switch',row.step1.hz.toFixed(1),row.step2.hz.toFixed(1),'fps')
    }catch(e){
      row.failure=e.stack?.slice(0,750)
      console.error(engine,size,'FAIL',row.failure,errors)
      await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
      process.exitCode=1
    }finally{
      writeFileSync(out+'/checks.json',JSON.stringify(reports,null,2)+'\n')
      await ctx.close()
    }
  }
}finally{await browser.close()}
