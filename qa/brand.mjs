import {chromium} from 'playwright'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
import {addRecipient,receiver,receipt} from './history.mjs'
import {viewports} from './viewports.mjs'
const url=previewUrl(),folder='build/'+(process.env.MATRIX||'local')
mkdirSync(folder+'/brand',{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const audit={url,errors:[],failures:[],assets:[],navbar:[],cards:[]}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
try{
  const c=await browser.newContext({viewport:{width:639,height:780},deviceScaleFactor:2})
  await authorize(c)
  const p=await c.newPage()
  p.setDefaultTimeout(15500)
  // Don't cancel our own history download by navigating to the next Relic.
  const historyReady=()=>p.waitForFunction(()=>performance.getEntriesByType('resource')
    .some(r=>r.name.startsWith(location.origin+'/api/history?')&&r.responseEnd>0))
  p.on('console',m=>{if(m.type()==='error')audit.errors.push(m.text().slice(0,200))})
  p.on('pageerror',e=>audit.errors.push(e.message))
  p.on('requestfailed',r=>{if(new URL(r.url()).origin===new URL(url).origin)audit.failures.push([new URL(r.url()).pathname,r.failure()?.errorText])})
  await p.addInitScript(()=>{
    window.savedHints=[]
    const canvas=CanvasRenderingContext2D.prototype,fill=canvas.fillText,arc=canvas.arc
    const printed=window.printed=new WeakMap()
    const knots=window.knots=new WeakMap()
    const push=(list,canvas,row)=>{
      if(!list.has(canvas))list.set(canvas,[])
      list.get(canvas).push(row)
    }
    canvas.arc=function(x,y,r,...args){
      if(this.canvas.id==='card'&&[12,11].includes(r))push(knots,this.canvas,[x,y,r])
      return arc.call(this,x,y,r,...args)
    }
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.id==='chart'&&/Draw here|NOW/.test(text))window.savedHints.push(text)
      if(this.canvas.id==='card')push(printed,this.canvas,[text,...args])
      return fill.call(this,text,...args)
    }
  })
  await p.goto(url,{waitUntil:'load'})
  for(const name of ['app.js','ui.css','mark.svg','index.html','og.png','favicon.svg','favicon.ico','apple-touch-icon.png']){
    // Use the browser's same-origin route for protected candidate previews.
    // APIRequestContext bypasses the route and can hash a login page.
    const asset=url+(name==='index.html'?'':name)
    // Chromium can suppress favicon events in Playwright. Hash the bytes
    // returned by the browser itself, including /favicon.ico.
    const {status,received,mime}=await p.evaluate(async url=>{
      const res=await fetch(url,{cache:'no-store'})
      const bytes=await crypto.subtle.digest('SHA-256',await res.arrayBuffer())
      return {status:res.status,mime:res.headers.get('content-type'),
        received:[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')}
    },asset)
    assert.equal(status,200)
    const file=readFileSync('dist/'+name),local=hash(file)
    audit.assets.push({name,received,local,equal:received===local})
    assert.equal(received,local,name)
    if(name==='og.png'){
      assert.equal(file.readUInt32BE(16),1200)
      assert.equal(file.readUInt32BE(20),630)
      assert.match(mime,/^image\/png/)
    }
  }
  await p.locator('body[data-ready] #chart').waitFor()
  await p.evaluate(()=>document.fonts.ready)
  assert.equal(await p.title(),'TRACE · SOL/USD')
  assert.deepEqual(await p.locator('link[rel=icon]').evaluateAll(els=>els.map(e=>e.getAttribute('href'))),['/favicon.ico','/favicon.svg'])
  assert.equal(await p.locator('link[rel=apple-touch-icon]').getAttribute('href'),'/apple-touch-icon.png')
  assert.equal(await p.locator('svg#traceMark').getAttribute('viewBox'),'0 0 36 36')
  assert.equal(await p.locator('#traceMark rect').count(),0)
  assert.equal(await p.locator('meta[name=application-name]').getAttribute('content'),'TRACE')
  const meta=await p.evaluate(()=>Object.fromEntries(Array.from(document.querySelectorAll('meta[property^="og:"],meta[name^="twitter:"]'),m=>[m.name||m.getAttribute('property'),m.content])))
  assert.equal(meta['twitter:card'],'summary_large_image')
  assert.equal(meta['og:url'],'https://trace20.vercel.app/')
  for(const prefix of ['og','twitter']){
    assert.match(meta[prefix+':title'],/^TRACE .*20 seconds/)
    assert.match(meta[prefix+':description'],/SOL, BTC, ETH or HYPE/)
    assert.equal(meta[prefix+':image'],meta['og:url']+'og.png?v=reticle')
    assert(meta[prefix+':description']&&meta[prefix+':image:alt'])
  }
  audit.meta=meta
  await p.locator('body[data-enter]').waitFor({state:'detached'})
  const boundaries=[320,639,640,720,721,780,781].map(w=>[w,780])
  for(const [width,height] of [...viewports,...boundaries]){
    await p.setViewportSize({width,height})
    await p.waitForTimeout(140)
    const bar=await p.evaluate(()=>({
      wordmark:!!document.querySelector('.brand span').offsetWidth,
      mark:document.getElementById('traceMark').clientWidth,
      height:document.querySelector('#hud').offsetHeight,
      devnet:!!document.querySelector('#network').offsetWidth,
      leaderboard:!!document.querySelector('#boardLink').offsetWidth,
      guideIcon:!!document.querySelector('#how svg').clientWidth,
      wordSize:getComputedStyle(document.querySelector('.brand')).fontSize,
      weight:getComputedStyle(document.querySelector('.brand')).fontWeight,
      scroll:document.documentElement.scrollWidth
    }))
    assert.equal(bar.scroll,width)
    assert.equal(bar.height,56)
    assert.equal(bar.wordmark,true)
    assert.equal(bar.wordSize,width<640?'15px':'20px')
    assert.equal(bar.devnet,width>=640)
    assert.equal(bar.leaderboard,width>=640)
    assert.equal(bar.guideIcon,width<640)
    assert.equal(bar.mark,width<640?22:26)
    assert.equal(bar.weight,'700')
    const layout=await p.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      const logos=box('#partners'),links=box('#resources')
      return {clearance:box('.header-end').left-box('.brand-group').right,
        dx:links.left-logos.right,dy:links.top-logos.bottom,
        centered:[logos,links].every(r=>Math.abs(r.left+r.right-innerWidth)<1)}
    })
    assert(layout.clearance>=6,JSON.stringify({width,layout}))
    assert(width<640?layout.centered&&layout.dy>=10:layout.dx>=12&&layout.dy===-40,JSON.stringify({width,layout}))
    bar.footer=layout
    await p.locator('#hud').screenshot({path:folder+'/brand/nav-'+width+'.png',scale:'css'})
    await p.locator('.utilities').screenshot({path:folder+'/brand/footer-'+width+'.png',scale:'css'})
    // Narrow windows can also have a mouse. The touch matrix deliberately
    // keeps hover disabled, so exercise each visible target here as well.
    if([360,390,1280].includes(width)){
      bar.hover=[]
      for(const link of await p.locator('#boardLink:visible,#how,#sound,#wallet,#resources a').all()){
        await link.hover()
        const colors=await link.evaluate(async el=>{
          await Promise.all(el.getAnimations().map(anim=>anim.finished))
          const s=getComputedStyle(el),icon=el.querySelector('svg')
          return {name:el.id||el.innerText,hovered:el.matches(':hover'),color:s.color,
            icon:icon?.clientWidth?getComputedStyle(icon).color:s.color,bg:s.backgroundColor,border:s.borderTopColor}
        })
        assert(colors.hovered)
        assert.equal(colors.color,'rgb(248, 250, 252)',colors.name)
        assert.equal(colors.icon,colors.color,colors.name)
        if(colors.name==='wallet'){
          assert.equal(colors.bg,'rgb(25, 29, 40)')
          assert.equal(colors.border,'rgba(255, 255, 255, 0.24)')
        }
        bar.hover.push(colors.name)
      }
      assert.equal(bar.hover.length,width<640?6:7)
      await p.mouse.move(1,1)
      await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    }
    audit.navbar.push({width,viewportHeight:height,...bar})
  }
  const glyph=await p.evaluate(async()=>{
    const img=document.createElement('img')
    img.src='/favicon.svg'
    await img.decode()
    const c=document.createElement('canvas')
    c.width=c.height=16
    c.getContext('2d').drawImage(img,0,0,16,16)
    return c.toDataURL()
  })
  writeFileSync(folder+'/brand/icon-16.png',Buffer.from(glyph.split(',')[1],'base64'))
  // Show all four options as available and check the decoded pixels. A
  // changed data URI, missing gradient or tinted S must fail visibly.
  await p.addInitScript(addRecipient,receiver)
  await p.setViewportSize({width:390,height:844})
  await historyReady()
  await p.reload({waitUntil:'load'})
  await p.locator('body[data-ready] #wallet').click()
  await p.locator('#mine[aria-busy=false]').waitFor()
  assert.equal(await p.locator('.connectors button:enabled').count(),4)
  const colors={Phantom:['ab9ff2'],Solflare:['ffef46','02050a'],Backpack:['e33e3f'],Jupiter:['acf47d','00bef0']}
  audit.walletColors=await p.locator('.connectors img').evaluateAll(async(imgs,palette)=>{
    const result={}
    for(const img of imgs){
      await img.decode()
      const canvas=document.createElement('canvas')
      canvas.height=canvas.width=192
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0,192,192)
      const data=ctx.getImageData(0,0,192,192).data
      const name=img.dataset.wallet
      result[name]=palette[name].filter(hex=>{
        const n=parseInt(hex,16)
        // The cyan stop ends in transparent space beyond the orb. The
        // lowest painted arc reaches ~90% of the lime-to-cyan gradient.
        // Check an interior point on that arc, preserving both exact stops.
        const cyan=hex==='00bef0'
        if(cyan&&!atob(img.src.split(',')[1]).toLowerCase().includes('#00bef0'))return false
        for(let i=0;i<data.length;i+=4){
          if(data[i+3]!==255)continue
          if(cyan){
            if(Math.abs(data[i]-26)<=1&&Math.abs(data[i+1]-198)<=1&&Math.abs(data[i+2]-223)<=1)return true
          }else if(((data[i]<<16)|(data[i+1]<<8)|data[i+2])===n)return true
        }
        return false
      })
    }
    return result
  },colors)
  assert.deepEqual(audit.walletColors,colors)
  await p.locator('.connectors').screenshot({path:folder+'/brand/wallets.png'})
  await p.locator('#close').click()
  await p.locator('dialog[open]').waitFor({state:'detached'})
  await p.setViewportSize({width:1440,height:780})
  await p.locator('#sound').click()
  for(const id of [86,62,77,106]){
    await historyReady()
    await p.goto(url+'?relic='+id,{waitUntil:'load'})
    await p.locator('body[data-state=VIEWING_RELIC]').waitFor()
    await p.waitForTimeout(1200)
    assert.equal(await p.locator('#sound').getAttribute('aria-pressed'),'false')
    assert.deepEqual(await p.evaluate(()=>window.savedHints),[])
    await p.locator('#share').click()
    await p.locator('#download:enabled').waitFor()
    // A real account QR is available first. Measure the specific canvas
    // with the score transaction after asynchronous receipt lookup.
    const card=await p.locator('#card[data-proof*="/tx/"]').evaluate(c=>{
      const ctx=c.getContext('2d')
      const pixel=(x,y)=>[...ctx.getImageData(x,y,1,1).data]
      // Measure white ink on each T, excluding the lime ray and target.
      const ink=x=>{
        const column=ctx.getImageData(x,55,1,90).data
        const rows=Array.from({length:90},(_,i)=>i).filter(i=>column[4*i+2]>=128)
        return {bottom:55+rows.at(-1),height:rows.at(-1)-rows[0]+1}
      }
      return {proof:c.dataset.proof,frame:pixel(17,835),paper:pixel(19,835),node:pixel(94,836),ring:pixel(106,836),
        stem:ink(125),word:ink(180),
        logo:pixel(114,70),core:pixel(150,79),reticle:pixel(139,90),knots:window.knots.get(c),footer:window.printed.get(c).filter(row=>row[2]>=1380)}
    })
    assert.deepEqual(card.frame,[200,255,46,255])
    assert.deepEqual(card.paper,[7,9,13,255])
    assert.deepEqual(card.logo,card.paper)
    assert.deepEqual(card.core,[255,255,255,255])
    assert.deepEqual(card.reticle,[200,255,46,255])
    assert.equal(card.stem.bottom,card.word.bottom)
    assert(card.stem.height>=.85*card.word.height&&card.stem.height<=.9*card.word.height)
    assert.deepEqual(card.node,[248,250,252,255])
    assert.deepEqual(card.ring,[200,255,46,255])
    const r=await receipt(id)
    const y=(price,base)=>836-(198/13.5)*Math.max(-13.5,Math.min(13.5,(price-base)/base*10000))
    assert.deepEqual(card.knots,[1,2,3,4,5].flatMap(i=>[
      [94+186*i,y(r.stroke[i*4-1],r.center),12],[94+186*i,y(r.actual[i],r.actual[0]),11]
    ]))
    assert.match(card.footer[0][0],/^SCORE TX/)
    assert.equal(card.footer[1][0],new URL(url).host)
    assert.equal(card.footer[0][1],card.footer[1][1])
    assert(card.footer[1][2]>card.footer[0][2]+25)
    const pending=p.waitForEvent('download')
    await p.locator('#download').click()
    const download=await pending,name=download.suggestedFilename()
    assert.equal(name,'TRACE-'+String(id).padStart(4,'0')+'.png')
    await download.saveAs(folder+'/brand/'+name)
    audit.cards.push({name,...card})
    await p.waitForTimeout(250)
  }
  assert.deepEqual(audit.errors,[])
  assert.deepEqual(audit.failures,[])
  console.log('Verified eight assets, social metadata, navbar, logo, footer and 40 exact chart knots across four saved Relics.')
}finally{
  writeFileSync(folder+'/preview-assets.json',JSON.stringify(audit,null,2))
  await browser.close()
}
