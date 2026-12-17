// Hold the first real receipt until a second selection has already painted.
// The checks also record the untouched, pointer-only view of each choice.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
import {addRecipient,receiver} from './history.mjs'
const folder='build/'+(process.env.MATRIX||'local')
const rows=JSON.parse(readFileSync(folder+'/matrix.json'))
const browser=await chromium.launch({channel:'chrome'})
const audit=[]
try{
  for(const {label,saved,device} of rows){
    assert.equal(saved.length,2)
    const [width,height]=label.split('x').map(Number)
    const mobile=device==='touch'
    const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
    await authorize(ctx)
    const p=await ctx.newPage(),errors=[]
    p.setDefaultTimeout(15500)
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(addRecipient,receiver)
    await p.addInitScript(address=>{
      const original=window.fetch
      const hold=new Promise(resolve=>window.releaseReceipt=resolve)
      window.fetch=async(...args)=>{
        const res=await original(...args)
        if(args[1]?.body?.includes?.('getSignaturesForAddress')&&args[1].body.includes(address)){
          window.holding=true
          await hold
          window.delivered=true
        }
        return res
      }
      window.wrong=[]
      window.watch=false
      const check=()=>{
        if(window.watch){
          const selected=document.querySelector('.ticket-id span')?.innerText
          const score=document.querySelector('#resultScore')?.textContent
          if(document.body.dataset.state!=='VIEWING_RELIC'||!window.match.includes(selected)||!window.match.includes(score))
            window.wrong.push([document.body.dataset.state,selected,score])
        }
        requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    },saved[0].reportedSlot)
    const press=async id=>mobile?p.locator('#'+id).tap():p.locator('#'+id).click()
    const gone=()=>p.locator('dialog[open]').waitFor({state:'detached'})
    await p.goto(previewUrl(),{waitUntil:'load',timeout:33000})
    await p.locator('#wallet[data-address]').waitFor()
    await press('wallet')
    await press('ext0')
    await gone()
    for(const [i,s] of saved.entries()){
      await press('wallet')
      if(i)assert.equal(await p.locator('#mine').getAttribute('aria-busy'),'false')
      const row=p.locator('#rc'+s.id)
      await row.waitFor()
      await row.evaluate((el,expected)=>el.addEventListener('click',()=>{
        window.watch=true
        window.match=expected
      },{capture:true,once:true}),s.expected)
      await press('rc'+s.id)
      await gone()
      if(!i)await p.waitForFunction(()=>window.holding)
      else{
        await p.evaluate(()=>window.releaseReceipt())
        await p.waitForFunction(()=>window.delivered)
        await p.waitForTimeout(600)
      }
      assert.equal(await p.locator('#resultScore').textContent(),s.initial.score)
      assert.equal(await p.locator('#grade').innerText(),s.initial.grade)
      assert.equal(await p.locator('#chart').getAttribute('data-stroke'),s.initial.stroke)
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
      if(!mobile)await p.mouse.move(2,2)
      await p.screenshot({path:folder+'/'+label+'/view-'+i+'.png',scale:'css'})
    }
    await press('proof')
    const score=p.locator('.tx-row a').filter({hasText:/^Score ·/}).first()
    await score.waitFor()
    assert.equal(await score.getAttribute('href'),saved[1].proofLink)
    assert.equal(await p.locator('#valueRelic').textContent(),saved[1].reportedSlot)
    const staleFrames=await p.evaluate(()=>window.wrong)
    assert.deepEqual(staleFrames,[])
    assert.deepEqual(errors,[])
    audit.push({label,from:saved[0].id,to:saved[1].id,delayedResponse:true,staleFrames,errors})
    console.log(label,saved[0].id,'to',saved[1].id,'held the old proof until after the second selection, 0 stale frames')
    await ctx.close()
  }
}finally{
  writeFileSync(folder+'/race.json',JSON.stringify(audit,null,2))
  await browser.close()
}
