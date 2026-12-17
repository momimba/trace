// Read-only market, guide and footer checks. No signatures, posts or writes.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {authorize,previewUrl} from './preview.mjs'
import {PROGRAM,explorer} from '../shared/protocol.mjs'
import {MARKETS} from '../shared/markets.mjs'

const engine=process.env.ENGINE||'chromium'
const root=previewUrl()
const out='build/'+(process.env.MATRIX||'local')+'/instant/'+engine
const cases=[[390,844],[360,780],[390,720],[1280,800],[1440,900]]
const only=process.argv.slice(2)
const browser=await (engine==='webkit'?webkit:chromium).launch()
const reports=[]
function monitor(){
  const stats=window.events={subscriptions:[],disconnects:0,blanks:[],active:false,history:0,switches:[],errors:[]}
  const send=WebSocket.prototype.send
  WebSocket.prototype.send=function(data){
    const req=JSON.parse(data)
    if(req.method==='accountSubscribe')stats.subscriptions.push(req.params[0])
    if(req.method==='accountUnsubscribe')stats.disconnects++
    return send.call(this,data)
  }
  const c=CanvasRenderingContext2D.prototype,fill=c.fillText,stroke=c.stroke
  c.fillText=function(s,...args){
    if(stats.active&&s.startsWith('Connecting'))stats.blanks.push(s)
    return fill.call(this,s,...args)
  }
  c.stroke=function(...args){
    if(this.canvas.id==='chart'&&String(this.strokeStyle).toLowerCase()==='#f8fafc'&&[2.1,2.55].some(n=>Math.abs(n-this.lineWidth)<.001)&&this.globalAlpha>=.5)
      stats.history++
    return stroke.apply(this,args)
  }
  const rect=el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height]
  }
  const positions=()=>['#network','#sound','#wallet','#delta','#chart',...['SOL','BTC','ETH','HYPE'].map(t=>'[data-market='+t+']')].map(s=>rect(document.querySelector(s)))
  const text=s=>document.querySelector(s).textContent
  let before
  const check=()=>{
    if(!stats.active)return
    if(text('#connection')!=='ER LIVE'||!/^\$\d+\.\d+$/.test(text('#price'))||!text('#delta').endsWith('%'))stats.errors.push('placeholder '+text('#connection')+' '+text('#price'))
    if(JSON.stringify(positions())!==stats.positions)stats.errors.push('geometry '+JSON.stringify(positions()))
  }
  window.begin=()=>{
    stats.positions=JSON.stringify(positions())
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
    const errors=[],row={size,errors}
    reports.push(row)
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(monitor)
    const id=s=>p.locator('#'+s)
    const press=loc=>mobile?loc.tap():loc.click()
    const tap=s=>press(id(s))
    const closed=()=>p.locator('dialog').waitFor({state:'detached'})
    const shot=async label=>{
      await p.waitForTimeout(280)
      await p.screenshot({path:dir+'/'+label+'.png',scale:'css'})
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
          rect?Math.round(rect.top+rect.height/2-innerHeight/2):0]
      })
      assert(layout.every(n=>Math.abs(n)<=1),label+' layout '+layout)
    }
    try{
      await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
      await p.locator('body[data-ready] #chart[data-history-ready=true]').waitFor({timeout:26000})
      await p.locator('.leader').first().waitFor()
      await p.evaluate(()=>document.fonts.ready)
      assert.equal(await p.locator('dialog,#howHeading,.how').count(),0)
      assert.equal(await p.locator('#how span').isVisible(),!mobile)
      assert.equal(await p.locator('#how').evaluate(el=>el.offsetTop===document.querySelector('#sound').offsetTop),true)
      await shot('initial')
      await p.evaluate(()=>window.begin())
      for(let cycle=0;cycle<2;cycle++){
        for(const m of ['BTC','ETH','HYPE','SOL'])await press(p.locator('[data-market='+m+']'))
      }
      await p.waitForTimeout(220)
      row.motion=await p.evaluate(()=>{
        const e=window.events
        e.active=false
        const style=getComputedStyle(document.querySelector('#markets'),'::before')
        return {...e,transition:style.transitionDuration,easing:style.transitionTimingFunction,weights:[...document.querySelectorAll('#markets .asset-badge')].map(s=>getComputedStyle(s).fontWeight)}
      })
      assert.equal(row.motion.disconnects,0)
      assert.deepEqual(row.motion.subscriptions.sort(),MARKETS.map(m=>m.feed).sort())
      assert.deepEqual(row.motion.errors,[])
      assert.deepEqual(row.motion.blanks,[])
      assert.equal(row.motion.switches.length,8)
      for(const s of row.motion.switches){
        assert.equal(s.asset,s.market)
        assert(s.history>0,'missing new history '+JSON.stringify(s))
        assert(s.ms<16,'switch handler too slow '+JSON.stringify(s))
      }
      assert.equal(row.motion.transition,'0.18s')
      assert.deepEqual(row.motion.weights,['600','600','600','600'])
      await tap('how')
      await shot('breakout')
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
      assert.equal(await p.locator('.guide-ticket .guide-score').textContent(),'77.5%')
      assert.equal(await p.locator('.guide-ticket .guide-stamp').textContent(),'CLEAN')
      await press(p.locator('#guideControls button').filter({hasText:'Transfer to wallet'}))
      await shot('preview-transfer')
      assert.equal(await id('guideAction').textContent(),'Wallet')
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
      row.links=await p.locator('footer a').evaluateAll(anchors=>anchors.map(a=>[a.href,a.offsetTop,a.target,a.rel]))
      assert.deepEqual(row.links.map(x=>x[0]),['https://solana.com/','https://magicblock.gg/','https://www.pyth.network/',explorer(PROGRAM,'address',true),explorer(PROGRAM,'address'),'https://github.com/momimba/trace'])
      assert(row.links.every(a=>a[2]==='_blank'&&a[3]==='noopener noreferrer'))
      assert.equal(new Set(row.links.map(a=>a[1])).size,mobile?2:1)
      assert.deepEqual(errors,[])
      row.pass=true
      console.log(engine,size,'PASS',Math.max(...row.motion.switches.map(s=>s.ms)).toFixed(2)+' ms max switch')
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
