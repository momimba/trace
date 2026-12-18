import {chromium,webkit} from 'playwright'
import {strict as assert} from 'node:assert'
import {mkdirSync,readFileSync,readdirSync} from 'node:fs'

export const root=process.env.QA_URL||'http://127.0.0.1:4321/'
export const hosted=root.startsWith('https:')
export const guest=process.env.QA_GUEST==='1'
export const isolated=process.env.PREVIEW_AUTH==='1'
let entry=root
let token
if(hosted){
  assert.equal(root,process.env.TRACE_DEPLOYMENT_ORIGIN+'/')
  assert.match(root,/^https:\/\/draw-tomorrow-devnet-[a-z0-9]+-[a-z0-9-]+\.vercel\.app\/$/)
  const deployments=readdirSync('build').filter(f=>/^trace-preview\d+\.json$/.test(f))
  assert(deployments.some(f=>{
    const raw=JSON.parse(readFileSync('build/'+f,'utf8')||'{}')
    const d=raw.deployment??raw
    return d.url+'/'===root&&d.environment==='preview'&&!d.target&&d.readyState==='READY'
  }),'Refusing to play outside a confirmed isolated preview')
}else assert.match(root,/^http:\/\/127\.0\.0\.1:432[12]\/$/)
if(guest){
  assert(hosted&&!process.env.PREVIEW_AUTH)
  const {get}=await import('@vercel/blob')
  const item=await get('v1/guest/'+new URL(root).hostname+'.json',{access:'private',useCache:false})
  const link=await new Response(item.stream).json()
  const url=new URL(link.url)
  assert(url.origin+'/'===root&&url.pathname==='/'&&url.searchParams.has('_vercel_share')&&
    url.searchParams.size===1&&(link.expiresAt>Date.now()||link.expiresAt===null&&link.purpose==='judging'))
  entry=link.url
  for(const key of Object.keys(process.env)){
    if(key.startsWith('VERCEL_')||key.startsWith('BLOB_'))delete process.env[key]
  }
}
if(isolated){
  assert(hosted&&!guest)
  token=process.env.VERCEL_OIDC_TOKEN
  assert(token,'Missing in-process preview authorization')
  // The token stays in the test driver. Never give a page, a browser
  // child process, an external request or an invite this credential.
  for(const key of Object.keys(process.env)){
    if(key.startsWith('VERCEL_')||key.startsWith('BLOB_'))delete process.env[key]
  }
}
const engine=process.env.ENGINE==='webkit'?webkit:chromium
export const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export async function visit(p,url=entry){
  await p.goto(url,{waitUntil:'domcontentloaded',timeout:28000}).catch(()=>{throw Error('Preview access failed')})
  const expected=new URL(url)
  expected.search=''
  assert(p.url()===expected.href,'Guest redirect lost the path or room, or retained a query')
}

export async function players(dir){
  mkdirSync(dir,{recursive:true})
  const browser=await engine.launch()
  const errors=[]
  const create=async (width,height)=>{
    const mobile=width<=480
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
      deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
    if(isolated){
      await context.route(root+'**',async route=>{
        if(new URL(route.request().url()).origin!==new URL(root).origin)return route.continue()
        const res=await route.fetch({headers:{...route.request().headers(),'x-vercel-trusted-oidc-idp-token':token},
          maxRedirects:0,timeout:18000}).catch(()=>null)
        if(!res)return route.abort()
        await route.fulfill({response:res})
      })
    }
    const p=await context.newPage()
    p.setDefaultTimeout(28000)
    p.on('pageerror',err=>errors.push(err.message.slice(0,125)))
    const shot=async label=>p.screenshot({path:dir+'/'+p.viewportSize().width+'-'+label+'.png',scale:'css',
      style:'#roomLink{color:transparent!important;text-shadow:none!important}'})
    const at=phase=>p.waitForSelector('body[data-phase="'+phase+'"]')
    const check=async label=>{
      const dims=await p.evaluate(()=>{
        const body=document.body,doc=document.documentElement
        return {width:innerWidth,height:innerHeight,total:doc.scrollWidth,phase:body.dataset.phase||body.dataset.state,
          bottom:document.querySelector('#match:not([hidden]) #breakdown:not([hidden]), #foyer:not([hidden]) .foyer-content, #playControls:not([hidden]) .duel-actions:not([hidden]), #createDuel')?.getBoundingClientRect().bottom}
      })
      assert(dims.total<=dims.width+1,label+' horizontal overflow '+JSON.stringify(dims))
      assert(!dims.bottom||dims.bottom<=dims.height+1,label+' bottom clipped '+JSON.stringify(dims))
      return dims
    }
    return {p,context,shot,at,check}
  }
  const a=await create(1512,isolated?757:755),b=isolated?await create(366,596):await create(393,660)
  assert.notEqual(a.context,b.context)
  const invite=async(label,join=true)=>{
    await visit(a.p)
    await a.p.locator('body[data-ready] #createDuel').waitFor()
    await pause(950)
    await a.shot(label+'-solo')
    await a.check('landing')
    await a.p.locator('#createDuel').click()
    await a.at('waiting')
    await a.p.locator('#expiry').filter({hasText:'expires'}).waitFor()
    assert.equal(await a.p.locator('#hud').evaluate(el=>getComputedStyle(el).opacity),'1')
    await a.shot(label+'-waiting')
    await a.p.locator('#copyLink').click()
    const url=await a.p.locator('#roomLink').inputValue()
    if(await a.p.evaluate(()=>typeof window.textCopied==='string')){
      assert(await a.p.evaluate(url=>window.textCopied===url,url),'Copied invite differs from the displayed link')
    }
    const share=new URL(url)
    if(guest)assert(share.searchParams.has('_vercel_share'),'Missing guest access in copied invitation')
    else assert.equal(share.search,'','Unexpected invite query')
    share.search=''
    assert(share.href===a.p.url(),'Wrong invite')
    assert.match(url.split('#')[1],/^[a-f0-9]{32}$/)
    await a.check('waiting')
    await visit(b.p,url)
    await b.at('invite')
    await b.shot(label+'-invite')
    await b.check('invite')
    if(join){
      await b.p.locator('#join').tap()
      await Promise.all([a.at('drawing'),b.at('drawing')])
    }
    return url
  }
  return {a,b,create,errors,browser,invite}
}
