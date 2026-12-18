// Offline invite and capacity checks against the real room service. The
// temporary database is empty on every run. No relay or network is present.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {extname} from 'node:path'
import {chromium,webkit} from 'playwright'
import {ledger,sqliteStore} from '../duel/store.mjs'
import {roomService} from '../duel/rooms.mjs'
import {guestInvite} from '../duel/invite.mjs'
import {previewPairs} from '../duel/inventory.mjs'
const dir='build/qa-rc-lobby'
mkdirSync(dir,{recursive:true})
const origin='https://draw-tomorrow-devnet-offline.example.vercel.app'
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'}
for(const engine of [chromium,webkit]){
  const browser=await engine.launch()
  const db=await sqliteStore(':memory:')
  let empty=true,guest=true
  const room=roomService({update:ledger(db),pool:previewPairs,available:async all=>empty?[]:all})
  const errors=[]
  async function player(width,height){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:true,locale:'en-US',colorScheme:'dark'})
    await ctx.routeWebSocket('**/*',()=>{})
    await ctx.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin!==origin)return r.fulfill({json:{error:{message:'Offline rendering test'}}})
      if(path==='/api/history')return r.fulfill({json:[]})
      if(path==='/api/duel'){
        const payload=req.postDataJSON()
        assert.notEqual(payload.action,'lock')
        if(payload.action==='join')await new Promise(ok=>setTimeout(ok,600))
        const {view,run}=await room(payload)
        assert(!run)
        if(guest&&view.phase==='waiting'&&payload.invite)view.guest=guestInvite({
          url:origin+'/?_vercel_share=fixture',purpose:'judging',expiresAt:null},url.host,payload.id)
        return r.fulfill({json:{...view,now:Date.now()}})
      }
      const resource=path==='/'?'/index.html':path
      assert(/^\/[a-z0-9._-]+$/i.test(resource))
      await r.fulfill({body:readFileSync('release/public'+resource),contentType:mime[extname(resource)]})
    })
    await ctx.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
      Object.defineProperty(navigator,'share',{value:async ({url})=>{window.shared=url}})
    })
    const p=await ctx.newPage()
    p.setDefaultTimeout(5200)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,100))})
    return p
  }
  async function check(p,name){
    await p.evaluate(()=>document.fonts.ready)
    await p.waitForTimeout(100)
    const size=await p.evaluate(()=>{
      const view=document.querySelector('#foyer:not([hidden]) .foyer-content, #match:not([hidden]) #playControls')
      const box=view?.getBoundingClientRect()
      const sound=document.querySelector('#sound').getBoundingClientRect()
      return {scroll:document.documentElement.scrollWidth,w:innerWidth,h:innerHeight,
        bottom:box?.bottom,top:box?.top,sound:sound.width}
    })
    await p.screenshot({path:dir+'/'+engine.name()+'-'+size.w+'-'+name+'.png',scale:'css'})
    assert(size.w+1>=size.scroll&&size.sound>=32&&size.top>=0&&size.bottom<=size.h+1,name+' '+JSON.stringify(size))
  }
  try{
    const a=await player(360,780),b=await player(390,844)
    await a.goto(origin+'/duel.html#new')
    await a.waitForSelector('body[data-phase=capacity]')
    await check(a,'capacity')
    assert((await a.locator('#lobbyActions a').getAttribute('href'))==='/')
    empty=false
    await a.locator('#retryRoom').tap()
    await a.waitForSelector('#roomLink')
    const invite=await a.locator('#roomLink').inputValue()
    assert.equal(new URL(invite).searchParams.get('_vercel_share'),'fixture')
    assert.equal(await a.innerText('#inviteBody'),'Closest line wins.')
    assert(!/5 checkpoints|hidden in the app/.test(await a.innerText('#foyer')))
    assert.equal(await a.locator('#myKey,#theirKey').count(),0)
    assert(!/sponsored|pairs available/.test(await a.innerText('#foyer')))
    await a.tap('#copyLink')
    assert.equal(await a.evaluate(()=>window.copied),invite)
    assert.equal((await a.innerText('#copyLink')).trim(),'Copied')
    if(await a.locator('.send-invite').count()){
      await a.tap('.send-invite')
      assert.equal(await a.evaluate(()=>window.shared),invite)
    }
    await b.goto(invite)
    await b.waitForSelector('#join')
    assert.equal(await b.innerText('#inviteBody'),await a.innerText('#inviteBody'))
    assert(await b.locator('#expiry').isVisible())
    for(const [w,h] of [[320,568],[360,780],[393,660],[390,844],[1280,800],[1512,755]]){
      for(const [page,name] of [[a,'waiting'],[b,'invite']]){
        await page.setViewportSize({width:w,height:h})
        await check(page,name)
      }
    }
    await b.setViewportSize({width:393,height:660})
    await b.tap('#join')
    assert.equal(await b.innerText('#join'),'Joining…')
    assert(await b.locator('#join').isDisabled())
    await Promise.all([a,b].map(p=>p.waitForSelector('body[data-phase=drawing]')))
    for(const p of [a,b]){
      await check(p,'drawing')
      assert(await p.locator('#drawCue').isVisible())
      await p.locator('#duelChart').press('ArrowUp')
      assert(!(await p.locator('#drawCue').isVisible()))
      await p.tap('#erase')
      assert(await p.locator('#drawCue').isVisible())
    }
    await Promise.all([a,b].map(p=>p.close()))
    assert.deepEqual(errors,[])
    console.log(engine.name(),'offline lobby, last-pair recovery, guest invitation, drawing and sound passed')
  }finally{db.close();await browser.close()}
}
