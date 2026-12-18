import {chromium,devices,webkit} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {explorer} from '../shared/protocol.mjs'

// A clipboard within the page avoids overwriting the user's system clipboard.
export async function clipboard(p){
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async text=>{window.textCopied=text},
      write:async items=>{window.imageCopied=await items[0].getType('image/png')}
    }})
  })
}

export async function checkShare(p,dir,name,slot){
  const button=p.locator('#shareDuel')
  await p.waitForSelector('#shareDuel:enabled',{timeout:49000})
  const renderMs=await button.evaluate(el=>{
    const start=performance.now()
    el.click()
    return performance.now()-start
  })
  const modal=p.locator('#duelShare')
  await modal.waitFor()
  await p.waitForTimeout(300)
  const dest=dir+'/'+name
  assert.equal(await p.textContent('#shareStatus'),'')
  assert(!/attach|verified|off-chain/i.test(await modal.innerText()))
  const proof=explorer(slot.address,'address',true)
  const x=new URL(await p.locator('#postCard').getAttribute('href'))
  assert.equal(x.origin,'https://twitter.com')
  assert.equal(x.searchParams.get('url'),proof)
  const draft=x.searchParams.get('text')
  assert(draft.includes('https://trace20.vercel.app/'))
  const result=await p.getAttribute('body','data-winner')
  assert(draft.startsWith(result==='draw'?'We drew':result==='you'?'I won':'I lost'))
  if(result!=='draw')assert(draft.includes((await p.innerText('#matchTitle')).split(' by ')[1]))
  assert(!x.href.includes('_vercel_')&&!x.href.includes('duel.html'))
  const bounds=await modal.evaluate(d=>{
    const c=d.querySelector('canvas'),s=c.getBoundingClientRect()
    return {extra:d.scrollWidth-d.clientWidth,bottom:d.scrollHeight-d.clientHeight,card:[c.width,c.height],
      right:s.right,viewport:innerWidth}
  })
  await p.screenshot({path:dest+'-modal.png',scale:'css'})
  assert(bounds.right<=bounds.viewport&&bounds.extra<=1&&bounds.bottom<=1,JSON.stringify(bounds))
  assert.deepEqual(bounds.card,[1200,1500])
  const file=await Promise.all([p.waitForEvent('download'),p.locator('#saveCard').click()]).then(a=>a[0])
  assert(file.suggestedFilename().endsWith('-'+slot.id+'.png'))
  await file.saveAs(dest+'.png')
  await p.locator('#copyCard').click()
  await p.locator('#copyCard').filter({hasText:'Copied'}).waitFor()
  assert.equal(await p.evaluate(()=>window.imageCopied.type),'image/png')
  const sha=await p.evaluate(async()=>{
    const bytes=await window.imageCopied.arrayBuffer()
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')
  })
  const bytes=readFileSync(dest+'.png')
  assert.equal(sha,createHash('sha256').update(bytes).digest('hex'))
  assert.equal(await p.locator('#toast:visible').count(),0)
  // Exercise the post-choice hint without opening X or publishing anything.
  await p.locator('#postCard').evaluate(a=>a.addEventListener('click',e=>e.preventDefault(),{once:true}))
  await p.locator('#postCard').press('Enter')
  assert.match(await p.innerText('#shareStatus'),/attach.*png/i)
  assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1))
  await p.locator('#closeShare').click()
  assert.equal(await modal.isVisible(),false)
  const stats={name,proof,renderMs,bytes:bytes.length,sha}
  console.log(name,renderMs.toFixed(1)+'ms',bytes.length,'bytes, copy and download match')
  assert(renderMs<400,'Synchronous card took '+renderMs+'ms')
  return stats
}

// Hold the clipboard promise open so a touch alone cannot pass as a copy.
async function checkAndroidCopy(p){
  await p.evaluate(ua=>{
    Object.defineProperty(navigator,'userAgent',{value:ua})
    navigator.clipboard.write=()=>new Promise(resolve=>{window.finishCopy=resolve})
  },devices['Pixel 7'].userAgent)
  await p.locator('#shareDuel').tap()
  const copy=p.locator('#copyCard')
  const resting=await copy.boundingBox()
  const fill=()=>copy.evaluate(el=>getComputedStyle(el).backgroundColor)
  const idle=await fill()
  await copy.dispatchEvent('pointerdown',{pointerType:'touch',isPrimary:true,button:0})
  assert.notEqual(await fill(),idle)
  await copy.dispatchEvent('pointercancel',{pointerType:'touch',isPrimary:true})
  assert.equal(await fill(),idle)
  await copy.tap()
  assert.equal(await copy.innerText(),'Copy image')
  assert(await copy.isDisabled())
  await p.evaluate(()=>window.finishCopy())
  await copy.filter({hasText:'Copied'}).waitFor({timeout:800})
  assert.deepEqual(await copy.boundingBox(),resting)
  assert.equal(await p.innerText('#shareStatus'),'')
  assert.equal(await p.locator('#toast:visible').count(),0)
  await p.waitForTimeout(1100)
  assert.equal(await copy.innerText(),'Copied')
  await p.locator('#copyCard:enabled').waitFor({timeout:800})
  assert.equal(await copy.innerText(),'Copy image')
  for(const denied of [true,false]){
    await p.evaluate(denied=>{
      navigator.clipboard.write=denied?async()=>{throw new DOMException('Denied','NotAllowedError')}:undefined
    },denied)
    await copy.tap()
    assert.equal(await copy.innerText(),'Copy image')
    assert.equal(await p.innerText('#shareStatus'),'Couldn’t copy. Download PNG instead.')
    assert.deepEqual(await copy.boundingBox(),resting)
    assert(await p.locator('#saveCard[href]').isVisible())
  }
  await p.locator('#closeShare').tap()
}

if(import.meta.main){
  const dir=process.argv[2]??'build/qa-rc-share'
  mkdirSync(dir,{recursive:true})
  const rows=[]
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    const p=await browser.newPage({reducedMotion:'reduce',isMobile:true,hasTouch:true})
    const errors=[]
    await clipboard(p)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected request')})
    try{
      await p.goto(pathToFileURL('build/duel-review.html').href)
      await p.waitForSelector('body[data-capture="rc"]')
      const c=JSON.parse(readFileSync('qa/duel-evidence/rc-receipt.json'))
      for(const [w,h,seat] of [[1280,800,0],[1440,900,1],[360,780,1],[390,844,0],[320,568,1]]){
        await p.setViewportSize({width:w,height:h})
        await p.selectOption('#perspective',String(seat))
        await p.waitForTimeout(240)
        const name=engine.name()+'-'+w+(seat?'-won':'-lost')
        rows.push(await checkShare(p,dir,name,c.slots[seat]))
        await p.locator('#showProof').click()
        await p.locator('#proofBody summary').press('Enter')
        const btn=p.locator('.proof-player [data-copy]').first()
        await btn.click()
        await btn.filter({hasText:'Copied'}).waitFor()
        assert.equal(await p.evaluate(()=>window.textCopied),c.scope.wallets[seat])
        assert(await p.locator('#duelProof').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
        await p.screenshot({path:dir+'/'+name+'-proof.png',scale:'css'})
        await p.locator('#hideProof').click()
      }
      if(engine===chromium)await checkAndroidCopy(p)
      assert.deepEqual(errors,[])
    }finally{await browser.close()}
  }
  writeFileSync(dir+'/results.json',JSON.stringify(rows,null,2))
}
