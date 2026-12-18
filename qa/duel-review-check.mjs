import {chromium,webkit} from 'playwright'
import {mkdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'

const dir='build/qa-review'
mkdirSync(dir,{recursive:true})
const url=pathToFileURL(process.argv[2]??'build/duel-review.html').href
for(const engine of [chromium,webkit]){
  const browser=await engine.launch()
  const p=await browser.newPage({isMobile:true,hasTouch:true,colorScheme:'light',reducedMotion:'reduce'})
  p.setDefaultTimeout(4500)
  const failures=[]
  p.on('pageerror',e=>failures.push([e.message,p.viewportSize()]))
  p.on('request',req=>{if(/^https?:/.test(req.url()))failures.push('unexpected network request')})
  const shot=name=>p.screenshot({path:dir+'/'+engine.name()+'-'+name+'.png',scale:'css'})
  try{
    await p.goto(url)
    await p.waitForSelector('body[data-capture]')
    await p.evaluate(()=>document.fonts.ready)
    const count=await p.locator('#round option').count()
    for(let i=0;i<count;i++){
      await p.selectOption('#round',String(i))
      const id=await p.getAttribute('body','data-capture')
      const c=JSON.parse(readFileSync('qa/duel-evidence/'+id+'-receipt.json'))
      const {focus:decisive,points}=compareCheckpoints(c)
      for(const seat of [0,1]){
        await p.selectOption('#perspective',String(seat))
        const title=await p.innerText('#matchTitle')
        assert(title.includes(c.ranking.winner===null?'Exact draw':seat===c.ranking.winner?'won':'lost'))
        assert.equal(await p.innerText('#checks [aria-pressed=true] span'),'+'+decisive*4+'s')
        for(const v of points){
          await p.locator('#checks button').nth(v.i-1).click()
          const label=await p.innerText('#runningLead')
          assert(label.includes(v.leader===null?'Level':(v.leader===seat?'You':'Opponent')+' by '+marginText(v.margin)))
        }
        await p.click('#showProof')
        assert((await p.innerText('#proofBody')).includes(c.scope.id))
        const links=await p.locator('#proofBody a').evaluateAll(as=>as.map(a=>a.href))
        for(const t of [...c.txs,...c.receipts.flatMap(r=>[r.commit,r.snapshot,r.delegation])])
          assert(links.some(link=>link.includes(t.transaction.signatures[0])))
        await p.click('#hideProof')
      }
    }
    const decisive=await p.locator('#round option').evaluateAll(options=>options.find(o=>o.textContent==='Candidate')?.value??'0')
    await p.selectOption('#round',decisive)
    for(const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1280,800],[1440,900]]){
      await p.setViewportSize({width,height})
      await p.waitForTimeout(145)
      await shot(width)
      const info=await p.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect()
        return {width:document.documentElement.scrollWidth,bottom:rect('breakdown').bottom,height:innerHeight,
          plot:rect('duelChart').height,lead:rect('runningLead').right-rect('duelChart').right,
          proof:rect('showProof').bottom,lines:rect('matchTitle').height/parseFloat(getComputedStyle(document.getElementById('matchTitle')).lineHeight)}
      })
      assert(info.width<=width+1&&info.proof<=height&&info.plot>=220&&info.lead<0&&info.lines<1.1,JSON.stringify(info))
      if(height>=780)assert(info.bottom<=height+1,JSON.stringify(info))
      assert.equal(await p.locator('#meanErrors th[scope="row"]').count(),2)
      await p.click('#showProof')
      assert(await p.locator('#duelProof').evaluate(x=>x.scrollWidth<=x.clientWidth+1))
      await p.click('#hideProof')
    }
    assert.deepEqual(failures,[])
    console.log(engine.name(),count,'verified replays, both perspectives, 5 buttons and 6 viewports, no network')
  }catch(e){await shot('issue');console.log(failures);throw e}
  finally{await browser.close()}
}
