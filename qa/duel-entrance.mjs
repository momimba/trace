// Signed-out access check. Only create a waiting invitation, never reserve
// a pair or touch a solo slot. Viewports share no browser storage.
import assert from 'node:assert/strict'
import {players,pause,visit,guest,hosted} from './duel-browser-helpers.mjs'
import {clipboard} from './duel-share.mjs'
assert(guest&&hosted&&process.argv.includes('--preview'))
const {a,b,browser,errors}=await players('build/qa-rc-entrance')
const engine=browser.browserType().name()
try{
  await clipboard(b.p)
  for(const ctx of [a,b]){
    ctx.p.on('console',msg=>{if(msg.type()==='error')errors.push('console '+new URL(ctx.p.url()).pathname)})
    ctx.p.on('request',req=>{
      if(!req.url().endsWith('/api/duel'))return
      assert(['create','state'].includes(req.postDataJSON().action))
    })
    await visit(ctx.p)
    await ctx.p.locator('body[data-ready][data-state=idle] #createDuel').waitFor()
    await ctx.p.locator('#drawPrompt').waitFor()
    await ctx.p.evaluate(()=>document.fonts.ready)
    await pause(900)
    const widths=ctx===a?[[1280,800]]:[[390,844],[320,568],[360,780]]
    for(const [width,height] of widths){
      await ctx.p.setViewportSize({width,height})
      await pause(270)
      await ctx.shot(engine+'-landing')
      const layout=await ctx.p.evaluate(()=>{
        const draw=document.querySelector('#drawPrompt').getBoundingClientRect()
        const link=document.querySelector('#createDuel').getBoundingClientRect()
        return {width:innerWidth,height:innerHeight,bottom:link.bottom,top:link.top,draw:draw.bottom,
          reachable:!!document.elementFromPoint(link.x+link.width/2,link.y+link.height/2)?.closest('#createDuel')}
      })
      console.log(engine,layout)
      assert(layout.reachable&&layout.top>=layout.draw-1,'Entry should follow the draw prompt')
      await ctx.check('signed-out landing')
    }
  }
  await b.p.tap('#createDuel')
  await b.at('waiting')
  await b.p.locator('#guestNote').filter({hasText:'judging preview'}).waitFor()
  await b.check('mobile host')
  await b.shot(engine+'-host')
  await b.p.tap('#copyLink')
  await b.p.locator('#copyLink').filter({hasText:'Copied'}).waitFor()
  const url=await b.p.evaluate(()=>window.textCopied)
  assert(url&&new URL(url).searchParams.has('_vercel_share'))
  const count=await b.p.innerText('#pairCount')
  await a.context.clearCookies()
  await visit(a.p,url)
  await a.at('invite')
  assert.equal(await a.p.innerText('#pairCount'),count)
  await a.check('invited browser')
  await a.shot(engine+'-invited')
  assert.deepEqual(errors,[])
  console.log('Signed-out creator and invited device passed.',count)
}finally{await browser.close()}
