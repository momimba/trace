// Read-only. Drop selected reads, never replace chain data or allow a write.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {POOL,ER,read} from '../shared/protocol.mjs'
import {previewUrl,authorize} from './preview.mjs'

const engine=process.env.ENGINE||'chromium',root=previewUrl()
const out='build/'+(process.env.MATRIX||'finish')+'/recovery/'+engine
mkdirSync(out,{recursive:true})
const slot=POOL.find(s=>s.id===145),receipt=await read(slot)
assert.equal(receipt.status,'SCORED')
const browser=await (engine==='webkit'?webkit:chromium).launch()
const report={engine,relic:slot.id,errors:[],submissions:0,retries:[]}
try{
  const ctx=await browser.newContext({viewport:{width:390,height:720},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  await authorize(ctx)
  const p=await ctx.newPage()
  p.setDefaultTimeout(15500)
  p.on('pageerror',e=>report.errors.push(e.message))
  const blocked=[]
  await p.exposeFunction('refused',method=>blocked.push(method))
  await p.addInitScript(({address,er})=>{
    const fetch=window.fetch.bind(window)
    window.fetch=async (url,options)=>{
      if(url===er&&options?.body){
        const {method,params}=JSON.parse(options.body)
        if(method==='sendTransaction'||method==='getLatestBlockhash'||
          (!sessionStorage.getItem('resume')&&
           (method==='getAccountInfo'&&params[0]===address||
            method==='getMultipleAccounts'&&params[0].includes(address)))){
          await window.refused(method)
          throw Error('ER temporarily unavailable')
        }
      }
      return fetch(url,options)
    }
    window.open=()=>null
    Object.defineProperty(navigator,'clipboard',{value:{
      async writeText(){throw Error('Clipboard disabled')},
      async write(){throw Error('Clipboard disabled')}
    }})
    document.execCommand=()=>false
  },{address:slot.address,er:ER})
  const el=id=>p.locator('#'+id)
  const state=s=>p.locator('body[data-state="'+s+'"]').waitFor()
  const close=async()=>{await el('close').tap();await p.locator('dialog[open]').waitFor({state:'detached'})}
  const permalink=root+'?relic='+slot.id
  await p.goto(permalink)
  await state('unknown')
  assert.equal(p.url(),permalink)
  assert.equal(await el('resultScore').count(),0)
  assert(blocked.includes('getAccountInfo'))
  report.blockedAccountReads=blocked.length
  await p.evaluate(()=>sessionStorage.setItem('resume','1'))
  await el('retry').tap()
  await state('VIEWING_RELIC')
  assert.equal(p.url(),permalink)
  report.score=await el('resultScore').textContent()
  assert.equal(report.score,(receipt.score/100).toFixed(2)+'%')
  assert.deepEqual(await p.locator('#dock .actions>*').allTextContents(),['Share','Live chart'])
  await el('proof').tap()
  const copy=p.locator('.tx-row .copy-tx').first()
  await copy.waitFor()
  const tx=await copy.getAttribute('data-signature')
  await copy.tap()
  const manual=p.locator('.manual-tx')
  await manual.waitFor()
  assert.equal(await manual.inputValue(),tx)
  report.manualCopy=await manual.evaluate(t=>t.readOnly&&t.selectionStart===0&&t.selectionEnd===t.value.length)
  assert(report.manualCopy)
  assert.equal(p.url(),permalink)
  await close()
  await el('share').tap()
  await p.locator('#post:enabled').tap()
  await el('copyNote').waitFor()
  const start=Date.now()
  assert.match(await el('copyNote').innerText(),/Use Save PNG/)
  assert(await el('copyImage').isVisible())
  const pos=await el('copyImage').boundingBox()
  await el('copyNote').waitFor({state:'hidden',timeout:7800})
  report.feedbackMs=Date.now()-start
  assert(report.feedbackMs>5400)
  assert.deepEqual(await el('copyImage').boundingBox(),pos)
  await close()
  await el('home').tap()
  await p.locator('body[data-ready][data-state=idle]').waitFor()
  assert.equal(p.url(),root)
  await el('chart').focus()
  for(let n=0;n<5;n++)await p.keyboard.press('ArrowRight')
  await state('ready')
  const box=await el('chart').boundingBox()
  for(let run=0;run<3;run++){
    const before=blocked.length
    await p.locator('#lock:enabled').tap()
    await p.locator('#toast:not([hidden])').filter({hasText:'ER temporarily unavailable'}).waitFor()
    await state('ready')
    assert.deepEqual(await el('chart').boundingBox(),box)
    const retry=await p.evaluate(()=>({scrollY,pending:sessionStorage.getItem('pending'),overflow:document.documentElement.scrollWidth-innerWidth}))
    assert.deepEqual(retry,{scrollY:0,pending:null,overflow:0})
    const reads=blocked.slice(before).filter(m=>m==='getLatestBlockhash').length
    assert(reads>0)
    report.retries.push({...retry,reads})
  }
  report.submissions=blocked.filter(m=>m==='sendTransaction').length
  assert.equal(report.submissions,0)
  assert.deepEqual(report.errors,[])
  console.log(engine,'Recovered the same Relic, selected the full TX, kept Copy image in place and retried three times without sending.')
}finally{
  writeFileSync(out+'/checks.json',JSON.stringify(report,null,2)+'\n')
  await browser.close()
}
