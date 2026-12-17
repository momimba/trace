// Read-only visual regression suite. Exercise the real UI and ownership scan,
// with one read-only account, one rejection and one late Wallet Standard reply.
// Signed rounds, positive clipboard tests and frame cadence live in matrix.mjs.
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {previewUrl,authorize} from './preview.mjs'
import {receiver} from './history.mjs'

const root=previewUrl(),engine=process.env.ENGINE||'chromium'
const out='build/'+(process.env.MATRIX||'local')+'/polish/'+engine
const viewports=[[390,844],[360,780],[390,720],[1280,800],[1440,900]]
const only=process.argv.slice(2)
// Pin the downloaded originals independently of both the bundle and the
// working tree. See web/wallets/README.md for the source of each file.
const brandAssets={
  Phantom:'ff36b01655fd521f06dc677545f83bb31a6dbbfaf7fc8582b6419f22a54658a4',
  Solflare:'792b1985a75726b03655429e8debfa49c63452c44a18c487ba22ef1eeb072afe',
  Backpack:'6f0c325af04c526d8971ffa68f38c0928aac5cf0d93c6df21678218fe6d7720d',
  Jupiter:'36198236d8b6cfea00f3aa1341fed4d9a11edd6a20192de3ac12bf51407e2007'
}
for(const [name,sha] of Object.entries(brandAssets)){
  const svg=readFileSync('web/wallets/'+name.toLowerCase()+'.svg')
  assert.equal(createHash('sha256').update(svg).digest('hex'),sha,name+' differs from the original SVG')
}
const browser=await (engine==='webkit'?webkit:chromium).launch()
const checks=[]
function observe(address){
  const chains=['solana:devnet']
  window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(...['Phantom','Solflare','Backpack'].map(name=>({
    name,version:'1.0.0',chains,features:{
      'standard:connect':{connect:async()=>{
        if(name==='Phantom')throw Error('Request cancelled.')
        if(name==='Backpack')return new Promise((_,reject)=>{window.rejectWallet=()=>reject(Error('Request cancelled.'))})
        return {accounts:[{address,chains}]}
      }},
      'solana:signMessage':{signMessage:async()=>{throw Error('Read-only test')}}
    }
  }))))
  window.open=url=>{window.composer=url;return null}
  const blocked=async()=>{throw new DOMException('Denied','NotAllowedError')}
  Object.defineProperty(navigator,'clipboard',{value:{readText:blocked,write:blocked}})
  const canvas=CanvasRenderingContext2D.prototype,draw=canvas.fillRect
  window.dust=[]
  canvas.fillRect=function(x,y,w,h){
    if(this.canvas.id==='chart'&&w<=3&&w===h&&this.fillStyle.toLowerCase()==='#c8ff2e')
      window.dust.push([performance.now(),w,this.globalAlpha,document.body.dataset.state])
    return draw.call(this,x,y,w,h)
  }
  window.exit=[]
  document.addEventListener('transitionrun',e=>{
    if(e.target.id==='sheet'&&e.target.hasAttribute('data-selecting')){
      window.exit.push(getComputedStyle(e.target).transitionDuration)
    }
  })
}
const dimensions=()=>{
  const visible=s=>[...document.querySelectorAll(s)].filter(el=>el.getClientRects().length&&!el.closest('[inert]'))
  const rect=el=>el.getBoundingClientRect()
  const outside=visible('main,#hud,#chart,#dock,dialog[open],.connectors,#walletInfo,.transfer-summary,#copyNote,#card,#ticketHead')
    .filter(el=>rect(el).left<-.5||rect(el).right>innerWidth+.5||el.scrollWidth>el.clientWidth+1)
    .map(el=>el.id||el.className)
  const overlaps=[]
  for(const s of ['.header-end>*','.quote>*','.numbers>*','.market>*','.ticket-id>*','.result-mark>*','#ticketHead>*',
    '.wallet-tools>*','.connectors>*','.transfer-summary>*','#dock .actions>*','#content .actions>*','#card,#copyNote']){
    const items=visible(s)
    for(const [i,el] of items.entries())for(const other of items.slice(i+1)){
      const a=rect(el),b=rect(other)
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5)overlaps.push(s)
    }
  }
  const arena=document.querySelector('#arena')
  if(document.querySelector('#protocol').offsetTop!==innerHeight||document.documentElement.scrollHeight<=innerHeight)outside.push('protocol fold')
  return {outside,overlaps,scrollWidth:document.documentElement.scrollWidth,scrollHeight:arena.scrollHeight}
}
try{
 for(const [width,height] of viewports){
  const label=width+'x'+height,mobile=width<=600,dir=out+'/'+label
  if(only.length&&!only.includes(label))continue
  mkdirSync(dir,{recursive:true})
  const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
  await authorize(ctx)
  const p=await ctx.newPage(),errors=[],warnings=[],captures=[]
  const row={label,errors,warnings,captures}
  checks.push(row)
  p.setDefaultTimeout(15500)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200));if(m.type()==='warning')warnings.push(m.text().slice(0,200))})
  await p.addInitScript(observe,receiver)
  const loc=id=>p.locator('#'+id)
  const press=id=>mobile?loc(id).tap():loc(id).click()
  const gone=()=>p.locator('dialog[open]').waitFor({state:'detached'})
  const capture=async name=>{
    await p.waitForTimeout(245)
    const result=await p.evaluate(dimensions)
    captures.push({name,...result})
    await p.screenshot({path:dir+'/'+name+'.png',scale:'css'})
    assert.deepEqual(result,{outside:[],overlaps:[],scrollWidth:width,scrollHeight:height},name+' '+JSON.stringify(result))
    assert.doesNotMatch(await p.locator('body').innerText(),/5(?:\/5)? checkpoints|Devnet fees covered|5 points ready|Line locked|20s round|Solana devnet · (?:Round fees|Fees) covered|Explorer may ask|Paste the address into the field/i)
  }
  try{
    await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
    await p.locator('body[data-ready] #chart').waitFor()
    await p.evaluate(()=>document.fonts.ready)
    await capture('idle')
    assert.equal(await loc('duration').innerText(),'20s')
    assert.equal(await p.locator('.prompt').evaluate(el=>getComputedStyle(el,'::before').animationName),'sheen')
    const sound=async()=>loc('sound').evaluate(el=>getComputedStyle(el).color)
    const on=await sound()
    await press('sound')
    await p.waitForTimeout(220)
    const off=await sound()
    assert.equal(on,'rgb(200, 255, 46)')
    assert.equal(off,'rgb(170, 181, 197)')
    row.sound={on,off}
    const draw=async()=>{
      await loc('chart').focus()
      for(const key of ['ArrowUp','ArrowDown','ArrowDown','ArrowRight','ArrowUp'])await p.keyboard.press(key)
      await p.locator('#lock:enabled').waitFor()
    }
    await draw()
    assert.equal(await loc('duration').innerText(),'Scale locked')
    assert.equal(await loc('tip').isVisible(),false)
    await capture('ready')
    await press('clear')
    await p.locator('body[data-state=idle]').waitFor()
    assert.equal(await loc('chart').getAttribute('data-stroke'),null)
    await p.screenshot({path:dir+'/dissolve.png',scale:'css'})
    await p.waitForTimeout(330)
    const dust=await p.evaluate(()=>window.dust)
    const duration=Math.round(dust.at(-1)?.[0]-dust[0]?.[0])
    assert(dust.length>100&&duration>=175&&duration<285&&dust.at(-1)[2]<.45,'dissolve '+duration+'ms')
    row.dissolveMs=duration
    await draw()
    await p.evaluate(()=>{window.dust=[]})
    await press('clear')
    await loc('chart').focus()
    await p.keyboard.press('ArrowUp')
    await p.waitForTimeout(340)
    assert.equal(await p.evaluate(()=>document.body.dataset.state),'drawing')
    assert.equal(await p.evaluate(()=>window.dust.some(row=>row[3]==='drawing')),true,'redraw during dissolve')
    await press('clear')
    await press('wallet')
    await p.locator('#mine[aria-busy=false]').waitFor()
    const address=await loc('address').innerText()
    const marks=await p.locator('.connectors img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
      await img.decode()
      return [img.dataset.wallet,img.getAttribute('src')]
    })))
    assert.deepEqual(marks.map(([name])=>name),Object.keys(brandAssets))
    for(const [name,src] of marks){
      const asset=readFileSync('web/wallets/'+name.toLowerCase()+'.svg','base64')
      assert.equal(src,'data:image/svg+xml;base64,'+asset)
    }
    row.marks=marks.map(([name])=>name)
    await capture('wallet')
    const initial=await loc('sheet').boundingBox()
    await press('walletHelp')
    await capture('info')
    assert.deepEqual(await loc('sheet').boundingBox(),initial)
    assert.deepEqual(await p.locator('#walletInfo h3').allTextContents(),['Instant Device Wallet','Round Fees Covered','Keep Your Relics'])
    assert(await loc('sheetBody').getAttribute('inert')!==null)
    assert.equal(await p.evaluate(()=>document.activeElement.id),'infoTitle')
    await p.keyboard.press('Tab')
    assert.equal(await p.evaluate(()=>document.activeElement.id),'infoClose')
    await press('infoClose')
    await loc('walletInfo').waitFor({state:'hidden'})
    assert.equal(await p.evaluate(()=>document.activeElement.id),'walletHelp')
    assert.equal(await loc('address').innerText(),address)
    await press('walletHelp')
    await loc('walletInfo').waitFor()
    await p.keyboard.press('Escape')
    await loc('walletInfo').waitFor({state:'hidden'})
    assert.equal(await loc('sheet').isVisible(),true)
    await press('ext0')
    await loc('modalError').waitFor()
    const t=Date.now()
    assert.equal(await loc('modalError').innerText(),'Request cancelled.')
    await capture('cancelled')
    await loc('modalError').waitFor({state:'detached',timeout:3600})
    row.dismissMs=Date.now()-t
    assert(row.dismissMs>2650&&row.dismissMs<3350)
    await press('ext0')
    await loc('modalError').waitFor()
    await press('close')
    await gone()
    assert.equal(await loc('modalError').count(),0)
    await press('wallet')
    await press('ext2')
    await press('close')
    await gone()
    await press('wallet')
    await p.evaluate(()=>window.rejectWallet())
    await p.waitForTimeout(100)
    assert.equal(await loc('modalError').count(),0)
    assert.equal(await loc('toast').isVisible(),false)
    await press('ext1')
    await gone()
    await press('wallet')
    await p.locator('#mine .relic-row').first().waitFor()
    const first=p.locator('#mine .relic-row').first()
    const id=await first.getAttribute('id'),expected=await first.getAttribute('aria-label')
    await press(id)
    await gone()
    row.exit=await p.evaluate(()=>window.exit)
    assert(row.exit.some(s=>s.split(',').every(t=>parseFloat(t)===.1)),'wallet selection exit '+row.exit)
    await capture('relic')
    assert(expected.includes(await loc('resultScore').innerText()))
    assert.equal(await loc('resultMeta').count(),0)
    const stacked=await p.evaluate(()=>{
      const a=document.querySelector('.result-unit').getBoundingClientRect(),b=document.querySelector('#resultScore').getBoundingClientRect()
      return a.height>0&&a.bottom<=b.top&&Math.abs(a.left-b.left)<1
    })
    if(mobile)assert(stacked)
    else assert.equal(await p.locator('.ticket-id code').evaluate(el=>getComputedStyle(el).color),'rgb(130, 143, 163)')
    await press('transfer')
    await capture('transfer')
    const badge=await p.locator('.transfer-summary b').getAttribute('data-rank')
    assert(expected.includes(badge))
    await press('paste')
    assert.equal(await loc('pasteHint').innerText(),'Clipboard blocked — tap field to paste manually.')
    assert.equal(await loc('modalError').count(),0)
    assert.equal(await loc('pasteHint').evaluate(e=>getComputedStyle(e).color),'rgb(167, 175, 187)')
    await capture('blocked')
    await loc('destination').fill('bad')
    await press('review')
    await loc('modalError').waitFor()
    assert.equal(await loc('pasteHint').innerText(),'')
    await press('close')
    await gone()
    await press('proof')
    await p.getByText('ER receipts verify via devnet-eu.magicblock.app',{exact:true}).waitFor()
    await press('close')
    await gone()
    await press('share')
    await p.locator('#post:enabled').waitFor()
    await capture('share')
    const card=await loc('card').boundingBox()
    await press('post')
    await p.waitForFunction(()=>window.composer)
    await capture('x-fallback')
    assert.deepEqual(await loc('card').boundingBox(),card)
    const note=await loc('copyNote').boundingBox()
    row.artworkGap=note.y-card.y-card.height
    assert(row.artworkGap>0)
    assert.match(await loc('copyNote').innerText(),/Save PNG/)
    assert.equal(await p.locator('#copyNote a').getAttribute('href'),await p.evaluate(()=>window.composer))
    await press('close')
    await gone()
    await press('again')
    await p.emulateMedia({reducedMotion:'reduce'})
    await draw()
    await p.evaluate(()=>{window.dust=[]})
    await press('clear')
    await p.waitForTimeout(300)
    assert.equal(await p.evaluate(()=>window.dust.length),0)
    assert.equal(await p.locator('.prompt').evaluate(el=>getComputedStyle(el,'::before').animationName),'none')
    await press('wallet')
    await press('disconnect')
    await gone()
    await press('wallet')
    await press('walletHelp')
    assert.equal(await loc('walletInfo').evaluate(el=>el.getAnimations().length),0)
    await press('infoClose')
    await press('close')
    await gone()
    assert.deepEqual(errors,[])
    row.pass=true
    console.log(engine,label,'PASS',captures.length,'screens, dissolve',duration,'ms, dismiss',row.dismissMs,'ms, artwork gap',row.artworkGap)
  }catch(err){
    row.pass=false
    row.failure=err.stack.slice(0,600)
    console.error(engine,label,row.failure,errors)
    await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
    process.exitCode=1
  }finally{await ctx.close();writeFileSync(out+'/checks.json',JSON.stringify(checks,null,2)) }
 }
}finally{await browser.close()}
