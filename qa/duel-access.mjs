// Signed-out access only. Always stop before Join and never lock a solo line.
// A staged build may need Vercel member access. The public check cannot
// receive any headers, cookies, URL parameters or preview bypass from QA.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,devices,webkit} from 'playwright'
import {clipboard} from './duel-share.mjs'
const [mode,site]=process.argv.slice(2)
const publicSite=mode==='public'
const origin='https://trace20.vercel.app'
assert(['public','staged','qa'].includes(mode))
if(publicSite){
  assert.equal(site,origin)
  assert(!process.env.VERCEL_OIDC_TOKEN&&!process.env.QA_GUEST&&!process.env.PREVIEW_AUTH)
}else{
  assert.equal(site,process.env.TRACE_DEPLOYMENT_ORIGIN)
  assert.match(site,/^https:\/\/draw-tomorrow-devnet-[a-z0-9]+-[a-z0-9-]+\.vercel\.app$/)
}
const token=publicSite?undefined:process.env.VERCEL_OIDC_TOKEN
if(!publicSite)assert(token)
for(const key of Object.keys(process.env)){
  if(key.startsWith('VERCEL_')||key.startsWith('BLOB_'))delete process.env[key]
}
const engine=process.env.ENGINE==='webkit'?webkit:chromium
const phoneEngine=process.env.ENGINE==='cross'?webkit:engine
const pairing=engine===phoneEngine?engine.name():engine.name()+'-to-'+phoneEngine.name()
const dir='build/qa-access/'+new URL(site).hostname+'-'+pairing
mkdirSync(dir,{recursive:true})
const browser=await engine.launch()
const phoneBrowser=engine===phoneEngine?browser:await phoneEngine.launch()
const errors=[],actions=new Set(),wallets=new WeakMap()
const shot=(p,name)=>p.screenshot({path:dir+'/'+name+'.png',scale:'css',
  style:'#roomLink{color:transparent!important;text-shadow:none!important}'})
async function profile(width,height){
  const mobile=width<500
  const android=mobile&&phoneEngine===chromium
  const context=await (mobile?phoneBrowser:browser).newContext({...(android?devices['Pixel 7']:{}),
    viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    deviceScaleFactor:mobile?2:1,locale:'en-US',serviceWorkers:'block'})
  assert.deepEqual(await context.cookies(),[])
  const p=await context.newPage()
  p.setDefaultTimeout(28000)
  await clipboard(p)
  p.on('pageerror',e=>errors.push(e.message.slice(0,120)))
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url())
    if(req.isNavigationRequest()){
      assert.equal(u.origin,site)
      assert(!req.redirectedFrom(),'Unexpected navigation redirect')
      if(publicSite){
        const headers=await req.allHeaders()
        assert(!headers.authorization&&!headers['x-vercel-trusted-oidc-idp-token']&&!headers['x-vercel-protection-bypass'])
      }
    }
    if(u.origin===site){
      assert(!u.search.includes('_vercel_'))
      if(req.method()==='POST'){
        const {action,wallet}=req.postDataJSON()
        if(u.pathname!=='/api/duel'||!['create','state'].includes(action)){
          errors.push('Refused a gameplay action')
          return route.abort()
        }
        wallets.set(p,wallet)
        actions.add(action)
      }
      if(token){
        const res=await route.fetch({headers:{...req.headers(),'x-vercel-trusted-oidc-idp-token':token},
          maxRedirects:0,timeout:22000}).catch(()=>null)
        if(!res)return route.abort()
        return route.fulfill({response:res})
      }
    }else if(req.method()==='POST'&&/sendTransaction|sendRawTransaction/.test(req.postData()??'')){
      errors.push('Refused a transaction')
      return route.abort()
    }
    return route.continue()
  })
  return p
}
async function landing(p){
  const resp=await p.goto(site+'/',{waitUntil:'domcontentloaded'})
  assert(resp.ok()&&p.url()===site+'/')
  await p.waitForSelector('body[data-ready][data-state=idle] #drawPrompt')
  await p.locator('#createDuel').waitFor()
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(740)
  assert.equal(await p.getAttribute('#createDuel','href'),'/duel.html#new')
  assert.equal(await p.innerText('#createDuel'),'Create duel')
  const box=await p.evaluate(()=>{
    const link=document.querySelector('#createDuel'),a=link.getBoundingClientRect()
    const draw=document.getElementById('drawPrompt').getBoundingClientRect()
    return {below:a.top>=draw.bottom-1,visible:a.bottom<=innerHeight+1,
      hit:link.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)),
      fits:document.documentElement.scrollWidth<=innerWidth+1}
  })
  assert(Object.values(box).every(Boolean),JSON.stringify(box))
  await shot(p,p.viewportSize().width+'-landing')
  // Exercise the real feed and drawing controls without submitting a line.
  for(const key of ['Up','Down','Down','Up','Up'])await p.locator('#chart').press('Arrow'+key)
  await p.waitForSelector('body[data-state=ready] #lock:enabled')
  assert(await p.locator('#createDuel').isHidden())
  await p.click('#clear')
  await p.waitForSelector('body[data-state=idle] #createDuel')
  return {...box,drewAndCleared:true}
}
const a=await profile(1440,900),b=await profile(360,780),c=await profile(1280,800)
try{
  const desktop=await landing(a)
  await a.click('#createDuel')
  await a.waitForSelector('#roomLink')
  await a.click('#copyLink')
  await a.locator('#copyLink').filter({hasText:'Copied'}).waitFor()
  const url=await a.evaluate(()=>window.textCopied)
  assert.equal(url,a.url())
  const invite=new URL(url)
  assert(invite.origin===site&&invite.pathname==='/duel.html'&&!invite.search&&/^#[a-f0-9]{32}$/.test(invite.hash))
  assert.equal(await a.inputValue('#roomLink'),url)
  assert.equal(await a.innerText('#inviteBody'),'Closest line wins.')
  assert(await a.locator('#expiry').isVisible())
  await shot(a,'host')
  // Both independent profiles start at the actual URL copied by the host.
  for(const p of [b,c]){
    const resp=await p.goto(url,{waitUntil:'domcontentloaded'})
    assert(resp.status()===200&&p.url()===url&&!resp.request().redirectedFrom())
    await p.waitForSelector('#join:enabled')
    assert.equal(await p.innerText('#inviteTitle'),'You’re invited')
    assert(await p.locator('#expiry').isVisible())
    assert(await p.locator('#guestNote').isHidden())
    assert(wallets.get(p)&&wallets.get(a)&&wallets.get(p)!==wallets.get(a))
    assert.equal(await p.locator('#myKey,#theirKey').count(),0)
    assert(await p.locator('#join').evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
    await shot(p,p.viewportSize().width+'-invited')
  }
  if(phoneEngine===chromium)assert(await b.evaluate(()=>navigator.userAgent.includes('Android')&&navigator.maxTouchPoints>0))
  if(publicSite)assert(await a.locator('#guestNote').isHidden())
  for(const [w,h] of [[393,660],[320,568],[390,844],[360,780]]){
    await b.setViewportSize({width:w,height:h})
    await b.waitForTimeout(260)
    assert(await b.evaluate(()=>{
      const join=document.querySelector('#join'),r=join.getBoundingClientRect()
      return r.bottom<=innerHeight&&join.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&
        document.documentElement.scrollWidth<=innerWidth+1
    }))
    await shot(b,w+'-invited')
  }
  const mobile=await landing(b)
  assert.deepEqual(errors,[])
  assert.deepEqual([...actions].sort(),['create','state'])
  const status={tested:new Date().toISOString(),mode,engine:pairing,desktop,mobile,inviteProfiles:2,
    cleanInvite:true,joinVisible:true,actions:[...actions].sort()}
  writeFileSync(dir+'/access.json',JSON.stringify(status,null,2)+'\n')
  console.log(status)
}catch(e){
  await Promise.allSettled([shot(a,'desktop-issue'),shot(b,'phone-issue')])
  console.log('Page status',await Promise.all([a,b].map(p=>p.evaluate(()=>[document.title,document.body.dataset.phase,document.body.dataset.state]))))
  throw e
}finally{
  if(phoneBrowser!==browser)await phoneBrowser.close()
  await browser.close()
}
