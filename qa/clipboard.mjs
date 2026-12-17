import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {authorize,previewUrl} from './preview.mjs'
// Use Playwright's isolated headless shell with the headless clipboard.
// Never read the Mac's pasteboard or run the copy test in a user's profile.
assert(process.env.PLAYWRIGHT_BROWSERS_PATH&&readdirSync(process.env.PLAYWRIGHT_BROWSERS_PATH).some(s=>s.startsWith('chromium_headless_shell-')))
const root=previewUrl(),out='build/'+(process.env.MATRIX||'local')+'/clipboard'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({headless:true})
const checks=[]
try{
 for(const [w,h] of [[390,720],[1280,800]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600,deviceScaleFactor:w<600?2:1})
  await authorize(ctx)
  await ctx.grantPermissions(['clipboard-write','clipboard-read'],{origin:new URL(root).origin})
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(15500)
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  p.on('pageerror',e=>errors.push(e.message))
  const row={w,h,errors}
  checks.push(row)
  const press=async id=>w<600?p.locator('#'+id).tap():p.locator('#'+id).click()
  try{
    await p.goto(root+'?relic='+(process.env.RELIC||'119'),{waitUntil:'domcontentloaded',timeout:33000})
    await press('share')
    await p.locator('#copyImage:enabled').waitFor()
    await p.waitForTimeout(310)
    const sheet=()=>p.locator('#sheet').boundingBox()
    const resting=await sheet()
    await p.screenshot({path:out+'/'+w+'-share.png',scale:'css'})
    await press('copyImage')
    await p.getByText('Image copied',{exact:true}).waitFor()
    assert.deepEqual(await sheet(),resting)
    await p.screenshot({path:out+'/'+w+'-copied.png',scale:'css'})
    const download=p.waitForEvent('download')
    await press('download')
    await (await download).saveAs(out+'/'+w+'.png')
    // A native paste event into a temporary target in this test document.
    await p.evaluate(()=>{
      const target=document.createElement('div')
      target.setAttribute('contenteditable','true')
      target.id='pasteTarget'
      document.getElementById('content').append(target)
      target.addEventListener('paste',e=>{
        e.preventDefault()
        window.pastedPNG=e.clipboardData.files[0]
      })
      target.focus()
    })
    await p.keyboard.press(process.platform==='darwin'?'Meta+v':'Control+v')
    await p.waitForFunction(()=>window.pastedPNG?.type==='image/png',null,{timeout:3500})
    row.comparison=await p.evaluate(async saved=>{
      const file=window.pastedPNG
      const pixels=async blob=>{
        const bmp=await createImageBitmap(blob)
        const canvas=document.createElement('canvas')
        canvas.width=bmp.width;canvas.height=bmp.height
        const c=canvas.getContext('2d')
        c.drawImage(bmp,0,0)
        const bytes=c.getImageData(0,0,bmp.width,bmp.height).data
        const hash=await crypto.subtle.digest('SHA-256',bytes)
        return {width:bmp.width,height:bmp.height,hash:[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')}
      }
      document.getElementById('pasteTarget').remove()
      const expected=new Blob([Uint8Array.from(atob(saved),c=>c.charCodeAt(0))],{type:'image/png'})
      return {pasted:await pixels(file),saved:await pixels(expected)}
    },readFileSync(out+'/'+w+'.png','base64'))
    assert.deepEqual(row.comparison.pasted,row.comparison.saved)
    assert.equal(row.comparison.pasted.width,1200)
    assert.equal(row.comparison.pasted.height,1500)
    await p.evaluate(()=>Object.defineProperty(navigator.clipboard,'write',{value:()=>Promise.reject(new DOMException('Denied','NotAllowedError'))}))
    await press('copyImage')
    await p.getByText('Copy unavailable. Use Save PNG.',{exact:true}).waitFor()
    assert.deepEqual(await sheet(),resting)
    assert.equal(await p.locator('#download:enabled').count(),1)
    assert(await p.locator('#copyNote').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
    await p.screenshot({path:out+'/'+w+'-denied.png',scale:'css'})
    await p.evaluate(()=>{window.open=url=>{window.composer=url;return null}})
    await press('post')
    await p.waitForFunction(()=>window.composer)
    const toast=await p.locator('#copyNote').innerText()
    assert(!toast.includes('Card copied')&&toast.includes('Save PNG')&&toast.includes('Open X'))
    const composer=await p.evaluate(()=>window.composer)
    assert.equal(new URL(composer).searchParams.get('url'),new URL(root).origin)
    assert.equal(await p.locator('#copyNote a').getAttribute('href'),composer)
    assert.deepEqual(await sheet(),resting)
    row.deniedComposer=true
    assert.deepEqual(errors,[])
    console.log(w,'native PNG paste matched saved pixels, denial kept Save PNG',row.comparison.saved.hash)
    row.pass=true
  }catch(e){
    console.log('FAIL',w,e.message.slice(0,290),errors)
    row.pass=false
    await p.screenshot({path:out+'/'+w+'-failure.png',scale:'css'}).catch(()=>{})
    process.exitCode=1
  }finally{await ctx.close()}
 }
}finally{
  writeFileSync(out+'/audit.json',JSON.stringify(checks,null,2))
  await browser.close()
}
