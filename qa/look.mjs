import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'
const root=process.env.QA_URL||'http://127.0.0.1:4317/'
const out=process.env.OUT||'build/look'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const target=process.argv[2]||'idle'
const views=process.argv.slice(3).map(s=>s.split('x').map(Number))
for(const [width,height] of views.length?views:[[1280,800],[360,780],[390,720]]){
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
 p.on('pageerror',e=>console.log(e.message))
 try{
 await p.goto(root+(target==='idle'?'':'?relic='+target))
 await p.waitForSelector(target==='idle'?'body[data-ready] #chart':'#again',{timeout:14000})
 await p.evaluate(()=>document.fonts.ready)
 await p.waitForTimeout(target==='idle'?2800:1200)
 console.log(width,height,await p.locator('#chart').boundingBox(),await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight,document.body.dataset.state]))
 await p.screenshot({path:out+'/'+target+'-'+width+'x'+height+'.png'})
 if(target!=='idle'&&await p.locator('#share').count()){
  await p.click('#share')
  await p.waitForTimeout(1000)
  await p.screenshot({path:out+'/share-'+width+'x'+height+'.png'})
  const png=await p.locator('#card').evaluate(c=>c.toDataURL())
  const {writeFileSync}=await import('node:fs')
  writeFileSync(out+'/card-'+target+'.png',Buffer.from(png.split(',')[1],'base64'))
 }
 }catch(e){console.log('problem',e.message.slice(0,200),await p.title())}
 await p.close()
}
await browser.close()
