// Follow only public explorer URLs derived from audited captures. A clean
// browser context ensures no preview access or wallet is needed to read them.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {explorer,ER,FEED,PROGRAM} from '../shared/protocol.mjs'
import {audit} from './duel-verify.mjs'

const label=process.argv[2]
assert(/^[a-z0-9-]+$/.test(label))
const receipt=JSON.parse(readFileSync('qa/duel-evidence/'+label+'-receipt.json'))
await audit(receipt)
const dir='build/qa-links-'+label
mkdirSync(dir,{recursive:true})
const first=r=>r.transaction.signatures[0]
const links=receipt.txs.map((r,i)=>[i===0?'lock':i===1?'t0':'t'+(i-1)*4,explorer(first(r))])
links.push(['feed',explorer(FEED,'address')],['program',explorer(PROGRAM,'address',true)])
for(const [i,s] of receipt.slots.entries()){
  const {commit,snapshot,delegation}=receipt.receipts[i]
  links.push(['account-'+i,explorer(s.address,'address',true)],['er-'+i,explorer(s.address,'address')],
    ['snapshot-'+i,explorer(first(snapshot),'tx',true)],['commit-'+i,explorer(first(commit))],
    ['delegation-'+i,explorer(first(delegation),'tx',true)])
}
const wanted=process.argv.slice(3)
const work=links.filter(([key])=>!wanted.length||wanted.includes(key))
assert(work.length)
const browser=await chromium.launch()
const rows=[]
async function verify([name,url]){
  const p=await browser.newPage({viewport:{width:1280,height:840}})
  const u=new URL(url)
  const custom=u.searchParams.get('customUrl')
  assert(u.origin==='https://explorer.solana.com'&&(!custom||custom===ER))
  try{
    const response=await p.goto(url,{waitUntil:'domcontentloaded',timeout:22000})
    assert(response?.ok())
    if(custom){
      const connect=p.getByRole('button',{name:'Connect',exact:true})
      await connect.waitFor({timeout:15000})
      assert((await p.locator('body').innerText()).includes(new URL(ER).hostname))
      await connect.click()
    }
    const key=u.pathname.split('/').at(-1)
    const ready=({tx,key,name})=>{
      const s=document.body.innerText
      if(!s.includes(key))return false
      if(tx)return /Success|Succeeded/i.test(s)&&/Finalized/i.test(s)
      if(name==='feed')return /Allocated Data Size\s+(134|144) byte/i.test(s)
      if(name==='program')return /Executable|Program Data Address/i.test(s)
      return /Allocated Data Size\s+800 byte/i.test(s)
    }
    const args={tx:u.pathname.includes('/tx/'),key,name}
    await p.waitForFunction(ready,args,{timeout:19000}).catch(()=>{})
    const s=(await p.locator('body').innerText()).replaceAll(/\s+/g,' ')
    const ok=await p.evaluate(ready,args)
    console.log(name,ok?'verified':s.slice(0,200))
    rows.push({name,url,ok})
    await p.screenshot({path:dir+'/'+name+'.png'})
    if(!ok)process.exitCode=1
  }catch(e){rows.push({name,url,ok:false});console.log(name,e.message.slice(0,135));process.exitCode=1}
  finally{await p.close()}
}
try{
  while(work.length)await Promise.all(work.splice(0,2).map(verify))
  const file=dir+'/links.json'
  const previous=wanted.length&&existsSync(file)?JSON.parse(readFileSync(file)):[]
  const merged=new Map([...previous,...rows].map(r=>[r.name,r]))
  writeFileSync(file,JSON.stringify([...merged.values()],null,2))
}finally{await browser.close()}
