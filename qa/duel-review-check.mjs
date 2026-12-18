import {chromium,webkit} from 'playwright'
import {mkdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {checkProofLayout} from './duel-frames.mjs'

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
        assert(title.includes(c.ranking.winner===null?'Draw':seat===c.ranking.winner?'won':'lost'))
        assert.equal(await p.innerText('#checks [aria-pressed=true] span'),'+'+decisive*4+'s')
        for(const v of points){
          await p.locator('#checks button').nth(v.i-1).click()
          const label=await p.textContent('#pointSummary')
          assert(label.includes('Error at +'+4*v.i+'s')&&label.includes('Lead through +'+4*v.i+'s'))
          const pill=p.locator('#checks button').nth(v.i-1)
          assert.equal(await pill.innerText(),'+'+4*v.i+'s')
          const who=v.closest===null?'Equal checkpoint error':seat===v.closest?'You were closer':'Opponent was closer'
          assert((await pill.getAttribute('aria-label')).includes(who))
          assert(label.includes(v.leader===null?'Level':(v.leader===seat?'You':'Opponent')+' by '+marginText(v.margin)))
        }
        await p.click('#showProof')
        assert.equal(await p.locator('#proofBody details[open]').count(),0)
        assert.equal(await p.innerText('#proofBody summary'),'Raw round data')
        const format=n=>Math.abs(n)>0&&Math.abs(n)<.005?'<0.01 bps':Math.abs(n).toFixed(2)+' bps'
        assert.equal(await p.innerText('.proof-margin strong'),format(c.ranking.margin))
        const players=[c.ranking.players[seat],c.ranking.players[1-seat]]
        const cells=await p.locator('.error-grid tbody td').allTextContents()
        assert.deepEqual(cells.slice(4),[...players.map(p=>format(p.mean)),
          ...points.flatMap(({i})=>players.map(p=>format(p.deltas[i-1])))])
        assert((await p.innerText('#proofBody')).includes('Accuracy'))
        await p.locator('#proofBody summary').press('Enter')
        const raw=await p.innerText('#proofBody details')
        assert(raw.includes(String(c.ranking.margin))&&raw.includes(c.ranking.denominator))
        for(const v of players)assert(raw.includes(String(v.mean))&&raw.includes(v.numerator)&&
          v.deltas.every(d=>raw.includes(String(Math.abs(d)))))
        assert(raw.includes(c.scope.id)&&c.scope.wallets.every(w=>raw.includes(w)))
        const links=await p.locator('#proofBody a').evaluateAll(as=>as.map(a=>a.href))
        for(const t of [...c.txs,...c.receipts.flatMap(r=>[r.commit,r.snapshot,r.delegation])])
          assert(links.some(link=>link.includes(t.transaction.signatures[0])))
        await p.click('#hideProof')
      }
    }
    const decisive=await p.locator('#round option').evaluateAll(options=>options.find(o=>o.textContent==='Candidate')?.value??'0')
    await p.selectOption('#round',decisive)
    const active=await p.getAttribute('body','data-capture')
    const {slots}=JSON.parse(readFileSync('qa/duel-evidence/'+active+'-receipt.json'))
    for(const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1280,800],[1440,900]]){
      await p.setViewportSize({width,height})
      await p.waitForTimeout(145)
      await shot(width)
      const info=await p.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect()
        return {width:document.documentElement.scrollWidth,bottom:rect('breakdown').bottom,height:innerHeight,
          plot:rect('duelChart').height,tap:rect('showProof').height,
          proof:rect('showProof').bottom,lines:rect('matchTitle').height/parseFloat(getComputedStyle(document.getElementById('matchTitle')).lineHeight)}
      })
      assert(info.width<=width+1&&info.proof<=height&&info.plot>=220&&info.tap>=44&&info.lines<1.1,JSON.stringify(info))
      if(height>=780)assert(info.bottom<=height+1,JSON.stringify(info))
      assert.equal(await p.locator('#meanErrors th[scope="row"]').count(),1)
      await p.click('#showProof')
      await checkProofLayout(p,[slots[1].id,slots[0].id])
      assert(await p.locator('#duelProof').evaluate(x=>x.scrollWidth<=x.clientWidth+1))
      await p.click('#hideProof')
    }
    assert.deepEqual(failures,[])
    console.log(engine.name(),count,'verified replays, both perspectives, 5 buttons and 6 viewports, no network')
  }catch(e){await shot('issue');console.log(failures);throw e}
  finally{await browser.close()}
}
