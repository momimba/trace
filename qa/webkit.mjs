import {webkit,devices} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
const root=previewUrl(),out='build/'+(process.env.MATRIX||'wk')+'/webkit'
mkdirSync(out,{recursive:true})
const browser=await webkit.launch()
const results=[]
try{
  for(const height of [844,720]){
    const ctx=await browser.newContext({...devices['iPhone 15 Pro'],viewport:{width:390,height},reducedMotion:height===720?'reduce':'no-preference'})
    await authorize(ctx)
    const p=await ctx.newPage(),errors=[]
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
    p.on('pageerror',e=>errors.push(e.message))
    const row={height,errors,captures:[]}
    results.push(row)
    p.setDefaultTimeout(15500)
    const capture=async (name)=>{
      await p.evaluate(()=>document.fonts.ready)
      await p.waitForTimeout(260)
      const data=await p.evaluate(()=>{
        const doc=document.documentElement
        const rect=id=>{const el=document.querySelector(id);if(!el)return null
           const {x,y,right,bottom}=el.getBoundingClientRect();return [x,y,right,bottom]}
        return {width:innerWidth,height:innerHeight,w:doc.scrollWidth,h:document.getElementById('arena').scrollHeight,chart:rect('#chart'),
          dock:rect('#dock'),dialog:rect('dialog[open]'),live:document.querySelector('#network').title,
          device:document.querySelector('#wallet').dataset.address}
      })
      row.captures.push({name,...data})
      await p.screenshot({path:out+'/'+height+'-'+name+'.png',scale:'css'})
      console.log(height,name,data.w,data.h,data.live)
      assert.equal(data.w,390)
      assert.equal(data.h,height)
      assert(data.dock[3]<=height)
      assert(!data.dialog||data.dialog[3]<=height)
    }
    try{
      await p.goto(root,{waitUntil:'domcontentloaded'})
      await p.locator('body[data-ready] #chart').waitFor()
      await p.locator('#chart[data-history-ready=true]').waitFor({timeout:26000})
      await capture('idle')
      const canvas=p.locator('#chart')
      await canvas.focus()
      for(const key of ['ArrowUp','ArrowDown','ArrowUp','ArrowUp','ArrowRight'])await p.keyboard.press(key)
      await p.locator('#lock:enabled').waitFor()
      await capture('draw')
      await p.locator('#clear').tap()
      await p.locator('#wallet').tap()
      const address=await p.locator('#address').textContent()
      assert(row.captures.every(a=>a.device===address))
      await capture('wallet')
      await p.locator('#close').tap()
      await p.goto(root+'?relic='+(process.env.RELIC||'3'),{waitUntil:'domcontentloaded'})
      await p.locator('#resultScore').waitFor()
      assert.equal(await p.locator('#wallet').getAttribute('data-address'),address)
      await capture('receipt')
      await p.locator('#proof').tap()
      await p.locator('.tx-row a').filter({hasText:/^Score ·/}).first().waitFor()
      await capture('proof')
      await p.locator('#close').tap()
      await p.locator('#share').tap()
      await p.locator('#card[data-proof]').waitFor()
      await capture('card')
      await p.locator('#close').tap()
      await p.locator('#again').tap()
      await p.locator('body[data-ready] #chart').waitFor()
      assert.deepEqual(errors,[])
      row.pass=true
    }catch(e){
      console.log('FAIL',e.message.slice(0,500),errors)
      await p.screenshot({path:out+'/'+height+'-error.png',scale:'css'})
      row.pass=false
      process.exitCode=1
    }finally{await ctx.close()}
  }
}finally{
  writeFileSync(out+'/audit.json',JSON.stringify(results,null,2))
  await browser.close()
}
