// Local, read-only reveal replays. Use actual completed, committed ER
// accounts. Never include a replay entry point in dist/ or release/.
import {strict as assert} from 'node:assert'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium,webkit} from 'playwright'
import {POOL,ER,read} from '../shared/protocol.mjs'
import {addRecipient} from './history.mjs'
const engine=process.env.ENGINE||'chromium'
const root=process.env.QA_URL||'http://127.0.0.1:4317/'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const out='build/'+(process.env.MATRIX||'local')+'/awards/'+engine
mkdirSync(out,{recursive:true})
const replay=`
  window.replayResult=async id=>{
    await board.refresh()
    const row=(await scan(true)).find(r=>r.slot.id===id)
    const {record}=row
    check(record.status==='SCORED'&&record.owner===owner.address&&record.creator===record.owner)
    check(record.committed>record.transfers)
    player.game={...row,signatures:{},observed:record.roundMs}
    update(player.game)
    return [document.querySelector('#grade').textContent,document.querySelector('#milestone:not([hidden])')?.textContent]
  }
`
const testBuild=await build({stdin:{contents:readFileSync('web/app.ts','utf8')+replay,loader:'ts',resolveDir:'web'},
  format:'esm',target:['safari17','chrome116'],loader:{'.svg':'base64'},bundle:true,write:false})
const browser=await (engine==='webkit'?webkit:chromium).launch()
const results=[]
try{
  for(const [id,label] of [[107,'TOP 10 SNIPER'],[128,'NEW BEST']]){
    const record=await read(POOL[id-1])
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1})
    p.setDefaultTimeout(15500)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route(root+'app.js',r=>r.fulfill({body:testBuild.outputFiles[0].text,contentType:'text/javascript'}))
    await p.route('**/*',r=>{
      const req=r.request()
      if(req.method()==='POST'&&(!req.url().startsWith(ER)||!JSON.parse(req.postData()).method.startsWith('get'))){
        errors.push('Unexpected write')
        return r.abort()
      }
      return r.fallback()
    })
    await p.addInitScript(addRecipient,record.creator)
    await p.addInitScript(()=>localStorage.setItem('trace.devnet.provider','phantom'))
    await p.goto(root,{waitUntil:'domcontentloaded'})
    await p.locator('body[data-ready] #wallet[data-address="'+record.creator+'"]').waitFor()
    await p.evaluate(()=>document.fonts.ready)
    for(const [width,height] of [[390,844],[360,780],[390,720],[1280,800],[1440,900]]){
      await p.setViewportSize({width,height})
      await p.locator('body[data-state=idle] #chart').waitFor()
      assert.deepEqual(await p.evaluate(id=>window.replayResult(id),id),[record.grade,label])
      const pill=p.locator('#milestone')
      await pill.waitFor()
      await p.waitForTimeout(820)
      assert.equal(await pill.textContent(),label)
      assert.equal(await p.locator('#resultScore').textContent(),(record.score/100).toFixed(2)+'%')
      const metrics=await p.evaluate(()=>{
        const bounds=selector=>document.querySelector(selector).getBoundingClientRect()
        const marker=bounds('#milestone'),stamp=bounds('#grade'),score=bounds('#resultScore')
        const ticket=bounds('#ticketHead')
        return {overflow:document.documentElement.scrollWidth-innerWidth,
          before:marker.left-score.right,after:stamp.left-marker.right,
          inside:marker.top>=ticket.top&&marker.bottom<=ticket.bottom&&stamp.right<=ticket.right,
          controls:document.querySelectorAll('#dock .actions button').length}
      })
      assert(metrics.overflow===0&&metrics.before>0&&metrics.after>0&&metrics.inside&&metrics.controls===3,JSON.stringify({id,width,metrics}))
      results.push({id,label,width,height,...metrics})
      if(width===360||width===1280)await p.locator('#ticketHead').screenshot({path:out+'/'+id+'-'+width+'.png'})
      await p.locator('#home').click()
      await p.locator('body[data-state=idle] #chart').waitFor()
      assert.equal(p.url(),root)
      assert.equal(await p.locator('#milestone').count(),0)
    }
    assert.deepEqual(errors,[])
    await p.close()
  }
  console.log(engine,results.length,'committed result replays passed')
}finally{
  await browser.close()
  writeFileSync(out+'/checks.json',JSON.stringify(results,null,2)+'\n')
}
