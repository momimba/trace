import {players,pause,root,hosted} from './duel-browser-helpers.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const lock=process.argv.includes('--miss')
const label=lock?'miss':'expiry'
const dir='build/qa-'+(hosted?new URL(root).hostname.split('-')[3]+'-':'')+label
const {a,b,errors,browser,invite}=await players(dir)
try{
  const url=await invite(label,lock)
  const started=Date.now()
  console.log('Opened',label,url.split('#')[1])
  if(lock){
    await pause(500)
    await a.shot('draw')
    await b.shot('draw')
    for(const key of ['Up','Up','Down','Down','Down'])await b.p.locator('#duelChart').press('Arrow'+key)
    await pause(240)
    await b.shot('ready')
    await b.p.locator('#seal').tap()
    await b.p.getByRole('heading',{name:'Waiting for opponent…'}).waitFor()
    await b.shot('locked')
    await b.p.reload({waitUntil:'domcontentloaded'})
    await b.p.getByRole('heading',{name:'Waiting for opponent…'}).waitFor()
    assert(await b.p.locator('#seal').isHidden())
    await a.shot('their-lock')
    await a.p.waitForSelector('body[data-phase="expired"]',{timeout:57000})
    await b.at('expired')
  }else{
    await a.p.waitForSelector('body[data-phase="expired"]',{timeout:315000})
    await b.at('expired')
  }
  const elapsed=Date.now()-started
  assert(elapsed>(lock?39000:290000))
  for(const ctx of [a,b]){
    await ctx.check(label)
    await ctx.shot(label+'-expired')
    assert((await ctx.p.locator('#inviteTitle').textContent()).includes(lock?'lock ran out':'expired'))
  }
  await b.p.locator('#newRoom').tap()
  await b.at('waiting')
  assert.notEqual(new URL(b.p.url()).hash,new URL(url).hash)
  assert.equal(errors.length,0,JSON.stringify(errors))
  writeFileSync(dir+'/measurements.json',JSON.stringify({root,engine:browser.browserType().name(),label,
    elapsedMs:elapsed,expiredBoth:true,newRoom:true},null,2)+'\n')
  console.log('Verified',label,elapsed,'ms and fresh room recovery')
}finally{await browser.close()}
