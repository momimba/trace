import {readFileSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'
export const previewName=process.env.PREVIEW
export function previewUrl(){
  if(!previewName)return process.env.QA_URL||'http://127.0.0.1:4317/'
  assert(/^preview[0-9]+$/.test(previewName))
  const {deployment:d}=JSON.parse(readFileSync('build/'+previewName+'.out'))
  assert.equal(d.environment,'preview')
  assert.equal(d.url,process.env.TRACE_DEPLOYMENT_ORIGIN)
  assert.match(d.url,/^https:\/\/draw-tomorrow-devnet-[a-z0-9]+-[a-z0-9-]+\.vercel\.app$/)
  const meta='release/.vercel/'+previewName+'-alias.json'
  if(existsSync(meta)){
    const a=JSON.parse(readFileSync(meta))
    assert.equal(a.deploymentId,d.id)
    assert.equal('https://'+a.deployment.url,d.url)
    assert.equal(a.alias,'trace20.vercel.app')
    return 'https://'+a.alias+'/'
  }
  return d.url+'/'
}
export async function authorize(context) {
  if(!previewName)return
  const origin=previewUrl()
  if(process.env.REVIEW==='1'){
    const meta=JSON.parse(readFileSync('release/.vercel/'+previewName+'-share.json'))
    const [secret,info]=Object.entries(meta.protectionBypass).find(([,v])=>v.scope==='shareable-link'&&v.expires*1000>Date.now())??[]
    assert(info&&secret&&info.expires*1000-info.createdAt<=86400000)
    const page=await context.newPage()
    try{
      await page.goto(origin+'?_vercel_share='+encodeURIComponent(secret),{waitUntil:'domcontentloaded',timeout:33000})
      await page.locator('body[data-ready] #chart').waitFor({timeout:20000})
      assert.equal(new URL(page.url()).origin,new URL(origin).origin)
      assert(!page.url().includes(secret))
      console.log('Opened temporary review link in a clean browser. Expires',new Date(info.expires*1000).toISOString())
    }catch{throw Error('Could not open the temporary review link')}
    finally{await page.close()}
    return
  }
  if(!process.env.VERCEL_OIDC_TOKEN){
    const file='release/.vercel/local-session.env'
    assert(existsSync(file))
    process.loadEnvFile(file)
  }
  const token=process.env.VERCEL_OIDC_TOKEN
  assert(token)
  // Never send the QA header to RPC, Explorer, a redirect or another origin.
  await context.route(origin+'**',async route=>{
    if(new URL(route.request().url()).origin!==(new URL(origin)).origin)return route.continue()
    const headers={...route.request().headers(),'x-vercel-trusted-oidc-idp-token':token}
    const res=await route.fetch({headers,maxRedirects:0,timeout:25000}).catch(()=>null)
    if(!res)return route.abort()
    await route.fulfill({response:res})
  })
}
if(import.meta.main){
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  await authorize(c)
  const p=await c.newPage()
  p.on('response',async r=>{
    if(r.url().includes('/api/history')){
      const data=await r.json().catch(()=>[])
      console.log('history',r.status(),(Array.isArray(data)?data:[data]).map(a=>[a.assetId,a.samples?.length]))
    }
  })
  const r=await p.goto(previewUrl(),{waitUntil:'domcontentloaded',timeout:30000})
  console.log('entry',r.status(),new URL(p.url()).hostname,await p.title())
  if(await p.locator('#chart').count()){
    await p.locator('body[data-ready] #chart').waitFor({timeout:10000})
    await p.waitForTimeout(5100)
    console.log('market',await p.locator('#price').textContent())
    await p.screenshot({path:'build/'+previewName+'.png'})
  }
 }finally{await browser.close()}
}
