import {chromium} from 'playwright'
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs'
const root=process.argv[2]||'build/first-flow'
const {links}=JSON.parse(readFileSync(root+(existsSync(root+'/audit.json')?'/audit.json':'/flow.json')))
const browser=await chromium.launch({channel:'chrome',headless:true})
const q=links.filter(([l])=>/Lock|Score|Transfer|Delegation|program|Relic account/.test(l))
const out=process.env.EXPLORERS||'build/explorers';mkdirSync(out,{recursive:true})
const results=[]
const run=async([k,url])=>{
 const page=await browser.newPage({viewport:{width:1250,height:820},deviceScaleFactor:.75})
 try{
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:16000})
 if(url.includes('customUrl=')){
   const dialog=page.getByRole('dialog').filter({hasText:'devnet-eu.magicblock.app'})
   const go=page.getByRole('button',{name:'Connect',exact:true})
   await go.waitFor({timeout:15500})
   if((await page.locator('body').innerText()).includes('devnet-eu.magicblock.app'))await go.click()
 }
 await page.waitForFunction(()=>/Success|SUCCEEDED|Executable|Signature Status|Transaction Details|Account Data|Signature\s+\w{20}|not found|Failed to fetch/i.test(document.body.innerText),null,{timeout:19500}).catch(()=>{})
 await page.waitForTimeout(2000)
 const body=(await page.locator('body').innerText()).replaceAll(/\s+/g,' ')
 const ok=url.includes('/tx/')?/Success|Succeeded/i.test(body)&&/Finalized/i.test(body):/Executable|Account Data|Program Data/i.test(body)
 console.log(k,ok,body.slice(0,270))
 results.push({name:k,url,ok,text:body.slice(0,1400)})
 if(!ok)process.exitCode=1
 await page.screenshot({path:out+'/'+k.split(' ')[0]+'.png'})
 }catch(e){console.log(k,e.message.slice(0,100));process.exitCode=1}
 await page.close()
}
while(q.length)await Promise.all(q.splice(0,3).map(run))
await browser.close()
writeFileSync(out+'/explorer.json',JSON.stringify(results,null,2))
