// The real game, two isolated browsers and the room service in memory.
// Serve only local files and captured observations. No relay or network.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {ledger,sqliteStore} from '../duel/store.mjs'
import {roomService} from '../duel/rooms.mjs'
import {previewPairs} from '../duel/inventory.mjs'
import {CLOCK,ER,FEED,ORACLE} from '../shared/protocol.mjs'
import probes from '../tests/eu-probe.json' with {type:'json'}
import {clipboard} from './duel-share.mjs'

const [root='release/public',dir='build/qa-duel-layout']=process.argv.slice(2)
const before=process.argv.includes('--before')
const engine=process.env.ENGINE==='webkit'?webkit:chromium
const browser=await engine.launch()
const origin='https://trace.test'
const issues=[],rows=[]
mkdirSync(dir,{recursive:true})
async function exercise(width,height,ratio){
  const mobile=width<600,stamp=width+'x'+height+'@'+ratio
  const db=await sqliteStore(':memory:')
  const probe=probes.at(-1),clock=Number(Buffer.from(probe.clock,'base64').readBigInt64LE(32))
  const delta=clock*1000-Date.now(),now=()=>Date.now()+delta
  const room=roomService({update:ledger(db),pool:previewPairs,now})
  async function profile(phone){
    const viewport=phone===mobile?{width,height}:{width:phone?390:1280,height:phone?844:800}
    const ctx=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,
      deviceScaleFactor:phone===mobile?ratio:1,serviceWorkers:'block'})
    const p=await ctx.newPage()
    p.setDefaultTimeout(7500)
    await clipboard(p)
    p.on('pageerror',e=>issues.push(e.message))
    await ctx.routeWebSocket('**/*',()=>{})
    await ctx.addInitScript(delta=>{
      const wall=Date.now.bind(Date)
      Date.now=()=>wall()+delta
    },delta)
    await ctx.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url())
      if(url.origin===ER){
        const {id,method,params}=req.postDataJSON()
        assert(!method.startsWith('send'))
        if(method!=='getMultipleAccounts'||!params[0].includes(CLOCK))return r.abort()
        const value=params[0].map(key=>key===CLOCK?{data:[probe.clock,'base64']}:
          key===FEED?{owner:ORACLE,data:[probe.feed,'base64']}:null)
        return r.fulfill({json:{id,result:{value}}})
      }
      if(url.origin!==origin)return r.abort()
      if(url.pathname==='/api/history')return r.fulfill({json:[]})
      if(url.pathname==='/api/duel'){
        const request=req.postDataJSON()
        const {view,run}=await room(request)
        assert(!run,'No relay in layout checks')
        return r.fulfill({json:{...view,now:now()}})
      }
      const path=url.pathname==='/'?'/index.html':url.pathname
      assert(/^\/(?:fonts\/)?[a-z0-9._-]+$/i.test(path))
      return r.fulfill({path:root+path})
    })
    return p
  }
  const a=await profile(mobile),b=await profile(!mobile)
  const shot=label=>a.screenshot({path:dir+'/'+stamp+'-'+label+'.png',scale:'device'})
  async function geometry(){
    return a.evaluate(()=>{
      const c=document.querySelector('#duelChart'),rect=c.getBoundingClientRect()
      const dpr=window.devicePixelRatio,zoom=visualViewport.scale
      const x=rect.width<600?20:38,mid=(rect.height-(rect.height<250?11:12))/2
      const color=Array.from(c.getContext('2d').getImageData(Math.round(x*dpr),Math.round(mid*dpr),1,1).data)
      const action=document.querySelector('#seal').getBoundingClientRect()
      return {x:rect.left,y:rect.top,w:rect.width,h:rect.height,wPx:c.width,hPx:c.height,
        dpr,zoom,color,fits:document.documentElement.scrollWidth<=innerWidth+1,visible:action.bottom<=innerHeight+1}
    })
  }
  try{
    await a.goto(origin+'/duel.html#new')
    await a.waitForSelector('#roomLink')
    if(!before){
      assert.equal(await a.innerText('#inviteBody'),'Closest line wins.')
      assert(!/5 checkpoints|hidden in the app/.test(await a.innerText('#foyer')))
      assert(!(await a.locator('#myKey,#theirKey').count()))
      await shot('invite')
    }
    await a.click('#copyLink')
    const invite=await a.evaluate(()=>window.textCopied)
    assert.equal(invite,a.url())
    assert(!new URL(invite).search)
    await b.goto(invite)
    await b.waitForSelector('#join:enabled')
    await b.locator('#join').press('Enter')
    await a.waitForSelector('body[data-phase=drawing]')
    await a.evaluate(()=>document.fonts.ready)
    await a.waitForTimeout(330)
    const start=await geometry()
    rows.push({stamp,...start})
    assert(start.fits&&start.visible)
    assert(Math.abs(start.zoom-1)<.01)
    assert(Math.abs(start.wPx-start.w*start.dpr)<=1&&Math.abs(start.hPx-start.h*start.dpr)<=1)
    await shot('draw')
    const chart=a.locator('#duelChart')
    await chart.focus()
    if(!before)assert.equal(await a.textContent('#hint'),'')
    await chart.press('ArrowUp')
    if(!before)assert.equal(await a.textContent('#hint'),'Draw to +20s to lock')
    for(const key of ['Up','Down','Down','Up'])await chart.press('Arrow'+key)
    await a.waitForSelector('#seal:enabled')
    if(!before)assert.equal(await a.textContent('#hint'),'')
    await a.locator('#erase').press('Enter')
    assert(await a.locator('#seal').isDisabled())
    const {x,y,w,h}=start
    const left=mobile?20:38,right=w-(mobile?42:66)
    if(!before){
      await a.mouse.click(x+left,y+h/2)
      assert(await a.locator('#drawCue').isVisible())
      await a.mouse.down()
      await a.mouse.move(x+left+35,y+h/2-12,{steps:4})
      assert.equal(await a.textContent('#hint'),'')
      await chart.dispatchEvent('pointercancel')
      await a.mouse.up()
      assert.equal(await a.textContent('#hint'),'Draw to +20s to lock')
      assert(await a.locator('#seal').isDisabled())
      await a.locator('#erase').press('Enter')
      assert(await a.locator('#drawCue').isVisible())
    }
    const touch=mobile&&engine===chromium?await a.context().newCDPSession(a):null
    for(let i=0;i<=80;i++){
      const t=i/80
      const point={x:x+left+(right-left)*t,y:y+h/2-6-Math.sin(t*7.8)*h*.145-t*h*.10}
      if(touch){
        await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[point]})
      }else{
        await a.mouse.move(point.x,point.y)
        if(!i)await a.mouse.down()
      }
    }
    if(touch){
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await touch.detach()
    }else await a.mouse.up()
    await a.waitForSelector('#seal:enabled')
    await a.locator('#seal').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)))
    const drawn=await geometry()
    await shot('ready')
    if(!before){
      for(const row of [start,drawn]){
        assert(row.color[1]>235&&row.color[2]<100,'Lime-only T0')
        assert(row.fits&&row.visible)
        if(width>=1280&&height>=800)assert(row.h>=340&&row.h<=360,JSON.stringify(row))
      }
      assert.equal(start.h,drawn.h)
      assert.equal(start.y,drawn.y)
    }
    await a.locator('#seal').press('Enter')
    await a.waitForSelector('#drawControls[hidden]',{state:'attached'})
    await shot('locked')
    if(!before){
      assert.equal(await a.innerText('#matchTitle'),'Waiting for rival…')
      assert.equal(await a.textContent('#hint'),'')
      assert(await a.locator('#opponentStatus').isHidden())
      const locked=await geometry()
      assert.equal(start.y,locked.y)
      assert.equal(start.h,locked.h)
    }
    await a.locator('.solo-link').click()
    await a.waitForSelector('body[data-state=idle] #createDuel')
    assert.equal(a.url(),origin+'/')
    assert.equal(await a.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(7, 9, 13)')
    await a.waitForTimeout(880)
    await shot('solo')
    console.log(stamp,start.y,start.h,start.wPx,start.hPx,start.color)
  }finally{await a.context().close();await b.context().close();db.close()}
}
try{
  for(const size of [[1512,757,2],[1280,800,1],[1440,900,1],[1920,1080,1],[360,780,3],[366,596,2],[390,720,2.625],[390,844,2.625]])await exercise(...size)
  assert.deepEqual(issues,[])
}finally{
  writeFileSync(dir+'/metrics.json',JSON.stringify({rows,issues},null,2))
  await browser.close()
}
