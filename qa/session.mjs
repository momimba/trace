// Wallet Standard fixtures use fresh Ed25519 keys, never an installed wallet.
// Default is read-only. --live consumes one isolated devnet slot per case.
// --reuse exercises a second lock in the same connection without a new prompt.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {previewUrl,authorize} from './preview.mjs'
import {receiver} from './history.mjs'
import {POOL,ACTIVE_POOL,PROGRAM,programFor,supportsMessages,makeKey,pubkey,pause,explorer,ER,fmt,decode} from '../shared/protocol.mjs'
import {lockApproval,transferApproval} from '../shared/authorization.mjs'
import {rpc} from '../scripts/rpc.mjs'
import {MARKETS} from '../shared/markets.mjs'

const root=previewUrl(),engine=process.env.ENGINE||'chromium'
const live=process.argv.includes('--live'),reuse=process.argv.includes('--reuse')
const out='build/'+(process.env.MATRIX||'session-checks')+'/'+engine
const cases=[[1280,800,'Phantom'],[1440,900,'Solflare'],[390,844,'Phantom'],[360,780,'Solflare']]
const only=process.argv.slice(2).filter(v=>!v.startsWith('--'))
const rows=[],matrix=[]
const browser=await (engine==='webkit'?webkit:chromium).launch()

// Independent RPC reads can outlive a Node keep-alive connection between
// checkpoints. Retry transport failures only, never a decoding error.
async function read(slot){
  for(let n=0;;n++){
    try{
      const {value}=await rpc(ER,'getAccountInfo',[slot.address,fmt],n?9000:4200)
      return decode(value,slot.id)
    }catch(error){
      if(n===2||!(/fetch failed|timeout|HTTP (429|5\d\d)/i.test(error.message)))throw error
      await pause(500*(n+1))
    }
  }
}

function install({accounts,mockClipboard}){
  const chain='solana:devnet',chains=[chain]
  window.stats={transactions:0,messages:[],frames:[],maxOverflow:0,clipboard:[]}
  const stats=window.stats
  window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(...accounts.map(({name,address,key})=>{
    const account={address,publicKey:new Uint8Array(key),chains,features:['solana:signMessage','solana:signTransaction']}
    return {name,version:'1.0.0',chains,accounts:[account],features:{
      'standard:connect':{connect:async()=>({accounts:[account]})},
      'standard:events':{on:(_,callback)=>{
        window.dropAccount=()=>callback({accounts:[]})
        return ()=>{window.dropAccount=null}
      }},
      'solana:signTransaction':{signTransaction:async()=>{
        stats.transactions++
        throw Error('Forbidden wallet transaction request')
      }},
      'solana:signMessage':{signMessage:async request=>{
        if(request.chain!==chain||request.account!==account||request.transaction||!(request.message instanceof Uint8Array))
          throw Error('Unexpected Wallet Standard request')
        const text=new TextDecoder().decode(request.message)
        stats.messages.push({name,chain,text})
        if(window.response==='reject')throw Error('Request rejected')
        const signature=new Uint8Array(await window.approveTrace(name,text))
        if(window.response==='tamper')signature[5]^=1
        return [{signedMessage:request.message.slice(),signature,signatureType:'ed25519'}]
      }}
    }}
  })))
  if(mockClipboard)Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async text=>{stats.clipboard.push(text)},write:async data=>{stats.clipboard.push(data[0].types)}
  }})
  function frame(ms){
    const $=id=>document.getElementById(id)
    const grade=$('grade'),score=$('resultScore')
    const overflow=Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog[open],#dock,.wallet-tools,.connectors')].map(e=>e.scrollWidth-e.clientWidth))
    stats.maxOverflow=Math.max(stats.maxOverflow,overflow)
    if(document.body?.dataset.state==='result'&&grade&&score&&stats.frames.length<100){
      const css=getComputedStyle(grade)
      stats.frames.push({ms,score:score.textContent,verified:score.dataset.verified,scroll:scrollY,
        dock:['transfer','share','again'].map(id=>$(id)?.offsetLeft),
        visible:css.visibility!=='hidden'&&Number(css.opacity)>0,settled:grade.classList.contains('settled')})
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
try{
for(const [width,height,name] of cases){
  const size=width+'x'+height
  if(only.length&&!only.includes(size))continue
  const label=size+'-'+name,dir=out+'/'+label
  mkdirSync(dir,{recursive:true})
  const mobile=width<=720
  const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,locale:'en-US',colorScheme:'dark'})
  await authorize(ctx)
  if(engine==='chromium')await ctx.grantPermissions(['clipboard-write','clipboard-read'],{origin:new URL(root).origin})
  const p=await ctx.newPage(),wallets={Phantom:await makeKey(),Solflare:await makeKey()}
  const who=wallets[name].address,idx=name==='Phantom'?0:1
  const row={label,engine,live,errors:[],warnings:[],address:who,copies:[],rounds:[],cranks:[]}
  rows.push(row)
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>row.errors.push({message:e.message,stack:e.stack?.slice(0,500)}))
  p.on('console',m=>{
    if(['error','warning'].includes(m.type())){
      const {lineNumber,columnNumber}=m.location()
      row[m.type()+'s'].push({message:m.text().slice(0,200),lineNumber,columnNumber})
    }
  })
  p.on('response',async r=>{
    if(new URL(r.url()).pathname==='/api/crank'){
      const ack=await r.json().catch(()=>({ok:false,stage:'response'}))
      row.cranks.push({status:r.status(),...ack})
      console.log('Backup acknowledgement',r.status(),ack)
    }
  })
  // Only test keys can sign. Verify every field outside the app as well.
  await p.exposeFunction('approveTrace',async (provider,text)=>{
    const key=wallets[provider]
    assert.equal(provider,name)
    const expires=Number(text.split('Expires (Unix): ')[1])
    const payer=text.match(/(?:Relay|Session): (\w+)/)[1]
    assert(payer!==key.address&&pubkey(payer).length===32)
    const round=row.rounds.at(-1)
    const bytes=text.includes('Transfer Relic #')?
      transferApproval(key.address,payer,expires,ACTIVE_POOL.find(s=>s.id===round.id),receiver,0):
      lockApproval(key.address,payer,expires)
    assert.equal(new TextDecoder().decode(bytes),text)
    assert(text.includes(PROGRAM)&&text.startsWith('TRACE | Solana devnet'))
    return [...new Uint8Array(await crypto.subtle.sign('Ed25519',key.key,bytes))]
  })
  const accounts=[...Object.entries(wallets).map(([name,{address}])=>({name,address})),{name:'Backpack',address:receiver}]
  await p.addInitScript(install,{accounts:accounts.map(a=>({...a,key:[...pubkey(a.address)]})),mockClipboard:engine==='webkit'})
  const loc=id=>p.locator('#'+id)
  const press=id=>mobile?loc(id).tap():loc(id).click()
  const gone=async()=>{
    await p.locator('dialog').waitFor({state:'detached'})
    assert.equal(await p.locator('#walletInfo,#mine,.connectors,#copy,#copyImage').count(),0)
  }
  async function capture(file){
    await p.waitForTimeout(235)
    await p.screenshot({path:dir+'/'+file+'.png',scale:'css'})
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,file+' overflow')
  }
  async function copy(id,original,success){
    assert.equal(await loc(id).textContent(),original)
    await loc(id).evaluate((b,{success,original})=>{
      const watcher=new MutationObserver(()=>{
        if(b.textContent===success)window.copiedStart=performance.now()
        if(b.textContent===original&&window.copiedStart){
          window.copyDelay=performance.now()-window.copiedStart
          watcher.disconnect()
        }
      })
      window.copyDelay=null
      watcher.observe(b,{childList:true})
    },{success,original})
    await press(id)
    await p.getByText(success,{exact:true}).waitFor()
    await p.waitForFunction(()=>window.copyDelay>0,null,{timeout:3500})
    const duration=await p.evaluate(()=>window.copyDelay)
    row.copies.push({id,duration})
    assert(duration>=1980&&duration<=2180,'copy timer '+duration)
    assert.equal(await loc(id).textContent(),original)
  }
  const wallet=async()=>{
    await press('wallet')
    await loc('address').waitFor()
    assert.equal(await p.locator('#wallet[title],dialog button[title]').count(),0)
    assert.equal(await loc('copy').textContent(),'Copy address')
  }
  const close=async()=>{await press('close');await gone()}
  const connect=async i=>{await press('ext'+i);await gone()}
  // Hold a successful write until a different wallet or a replacement
  // Share panel owns the visible button. Restore the native API afterwards.
  async function holdCopy(id){
    await p.evaluate(method=>{
      const api=navigator.clipboard,original=Object.getOwnPropertyDescriptor(api,method)
      Object.defineProperty(api,method,{configurable:true,value:()=>new Promise(resolve=>{
        window.finishCopy=()=>{
          if(original)Object.defineProperty(api,method,original)
          else delete api[method]
          delete window.finishCopy
          resolve()
        }
      })})
    },id==='copy'?'writeText':'write')
    await press(id)
    await p.waitForFunction(()=>!!window.finishCopy)
  }
  async function finishCopy(id,expected){
    await p.evaluate(()=>window.finishCopy())
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())))
    assert.equal(await loc(id).textContent(),expected)
  }
  async function draw(){
    await loc('chart').focus()
    for(const k of ['ArrowUp','ArrowDown','ArrowRight','ArrowRight'])await p.keyboard.press(k)
    const geometry=()=>p.evaluate(()=>['chart','lock','clear'].map(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      return [r.top,r.bottom]
    }))
    const before=await geometry()
    await p.keyboard.press('ArrowRight')
    await p.locator('#lock:enabled').waitFor()
    row.before=before;row.after=await geometry()
    assert.deepEqual(row.after,before,'controls shifted on finish')
  }
  try{
    await p.goto(root,{waitUntil:'domcontentloaded',timeout:33000})
    await p.locator('body[data-ready] #chart').waitFor()
    await p.evaluate(()=>document.fonts.ready)
    await gone()
    await wallet()
    row.device=await loc('address').textContent()
    await press('walletHelp')
    await loc('infoClose').waitFor()
    await press('infoClose')
    await loc('walletInfo').waitFor({state:'detached'})
    await copy('copy','Copy address','Copied')
    await press('copy')
    await p.getByText('Copied',{exact:true}).waitFor()
    await close()
    await wallet()
    await press('copy')
    await p.getByText('Copied',{exact:true}).waitFor()
    await connect(1-idx)
    await wallet()
    assert.equal(await loc('address').textContent(),wallets[idx?'Phantom':'Solflare'].address)
    assert.equal(await p.locator('.devnet-pill').innerText(),'Solana devnet')
    await press('copy')
    await p.getByText('Copied',{exact:true}).waitFor()
    await connect(2)
    await wallet()
    await p.locator('#mine button').first().waitFor()
    row.serials=await p.locator('#mine button').evaluateAll(bs=>bs.map(b=>Number(b.id.slice(2))))
    assert(row.serials.length>2)
    assert.deepEqual(row.serials,[...row.serials].sort((a,b)=>b-a))
    await capture('sorted')
    // Historical owners can inspect their receipts. Their old program
    // requires an owner transaction, so never fall back to asking for one.
    const historical=row.serials.find(id=>!supportsMessages(POOL[id-1].address))
    assert(historical)
    await press('rc'+historical)
    await gone()
    await press('proof')
    const legacyProgram=programFor(POOL[historical-1].address)
    assert.notEqual(legacyProgram,PROGRAM)
    assert.equal(await loc('valueProgram').textContent(),legacyProgram)
    await close()
    await press('transfer')
    await loc('destination').fill(row.device)
    await press('review')
    await p.getByText(/older Relic requires a direct owner signature/).waitFor()
    assert.equal(await p.evaluate(()=>window.stats.messages.length+window.stats.transactions),0)
    row.historical={id:historical,program:legacyProgram,walletRequests:0}
    await close()
    await press('again')
    await wallet()
    await press('rc'+row.serials[0])
    await gone()
    await press('share')
    await p.locator('#copyImage:enabled').waitFor()
    await copy('copyImage','Copy image','Image copied')
    await press('copyImage')
    await p.getByText('Image copied',{exact:true}).waitFor()
    await close()
    await press('share')
    await p.locator('#copyImage:enabled').waitFor()
    assert.equal(await loc('copyImage').textContent(),'Copy image')
    await holdCopy('copyImage')
    await close()
    await press('share')
    await p.locator('#copyImage:enabled').waitFor()
    await finishCopy('copyImage','Copy image')
    await press('copyImage')
    await p.getByText('Image copied',{exact:true}).waitFor()
    await p.evaluate(()=>window.dropAccount())
    await gone()
    await press('share')
    await p.locator('#copyImage:enabled').waitFor()
    assert.equal(await loc('copyImage').textContent(),'Copy image')
    row.imageResetOnSwitch=true
    await close()
    await press('again')
    await wallet()
    assert.equal(await loc('address').textContent(),row.device)
    await holdCopy('copy')
    await connect(1-idx)
    await wallet()
    await finishCopy('copy','Copy address')
    row.ignoredLateClipboardWrites=true
    await press('disconnect')
    await gone()
    await wallet()
    assert.equal(await loc('address').textContent(),row.device)
    assert.equal(await p.locator('.devnet-pill').count(),0)
    await connect(idx)
    await wallet()
    assert.equal(await loc('address').textContent(),who)
    await capture('connected')
    await copy('copy','Copy address','Copied')
    await close()
    const markets=(process.env.ROUND_MARKETS||'SOL,SOL').split(',').map(t=>MARKETS.find(m=>m.ticker===t))
    async function selectMarket(i){
      const m=markets[i]
      assert(m)
      await p.locator('[data-market="'+m.ticker+'"]').click()
      await p.waitForSelector('body[data-ready][data-asset="'+m.ticker+'"]')
    }
    await selectMarket(0)
    await draw()
    await capture('ready')
    for(const [response,error] of [['reject','Request cancelled.'],['tamper','Could not verify the wallet approval. Nothing was sent.']]){
      await p.evaluate(response=>{window.response=response},response)
      await press('lock')
      await p.getByText(error,{exact:true}).waitFor()
      await p.locator('body[data-state=ready]').waitFor()
      assert.equal(await p.evaluate(()=>sessionStorage.getItem('pending')),null)
    }
    await p.evaluate(()=>{window.response='ok';window.stats.messages=[]})
    for(let i=0;live&&i<(reuse?2:1);i++){
      if(i){await press('again');await selectMarket(i);await draw()}
      await p.evaluate(()=>{window.stats.frames=[]})
      await press('lock')
      await p.locator('body[data-state=live]').waitFor({timeout:22000})
      const id=Number(new URL(p.url()).searchParams.get('relic'))
      const slot=ACTIVE_POOL.find(s=>s.id===id)
      assert(slot)
      const locked=await read(slot)
      assert.equal(locked.assetId,markets[i].id)
      assert.equal(locked.creator,who)
      assert.equal(locked.owner,who)
      assert.notEqual(locked.session,who)
      const round={id,session:locked.session}
      row.rounds.push(round)
      console.log(label,'live',id,'wallet owner confirmed')
      assert.equal(await p.evaluate(()=>window.stats.messages.length),1)
      await capture('live-'+id)
      await p.locator('body[data-state=result],body[data-state=void]').waitFor({timeout:34000})
      assert.equal(await p.locator('body').getAttribute('data-state'),'result')
      await p.waitForTimeout(800)
      const frames=await p.evaluate(()=>window.stats.frames)
      const first=frames.find(f=>f.visible)
      assert(first&&frames.length>5)
      round.dock=frames[0].dock
      assert(round.dock.every(Number.isInteger))
      assert(frames.every(f=>!f.scroll&&f.dock.every((x,j)=>x===round.dock[j])),'dock moved during reveal')
      round.stampMs=first.ms-frames[0].ms
      round.settledMs=frames.find(f=>f.settled)?.ms-frames[0].ms
      assert(frames.every(f=>!f.visible||f.score===f.verified&&f.settled),'grade visible before final digits')
      assert(round.stampMs>=round.settledMs)
      const record=await read(slot)
      assert.equal(record.owner,who)
      assert.equal(record.accepted,6)
      assert.equal(await loc('resultScore').textContent(),(record.score/100).toFixed(2)+'%')
      round.score=record.score;round.grade=record.grade
      await capture('result-'+id)
      await wallet()
      await p.locator('#mine button').first().waitFor()
      assert.equal(await p.locator('#mine button').first().getAttribute('id'),'rc'+id)
      await close()
      let transferred
      if(!reuse||i){
        await press('transfer')
        await press('demo')
        await press('review')
        await press('confirm')
        await loc('received').waitFor({timeout:19000})
        assert.equal(await loc('received').innerText(),receiver)
        round.transfer=await p.locator('.hashes a').getAttribute('href')
        await press('done')
        await gone()
        assert.equal(await loc('transferred').textContent(),'Transferred')
        assert.equal(await p.locator('#transfer,#ownership').count(),0)
        transferred=await read(slot)
        assert.equal(transferred.owner,receiver)
        assert.equal(transferred.transfers,1)
        await capture('sent-'+id)
      }
      for(let n=0;n<12;n++){
        const state=await read(slot)
        if(state.committed===state.transfers+1)break
        await pause(500)
      }
      await press('proof')
      const receipts=p.locator('.hashes a').filter({hasText:/^(Score|Lock|Commit) ·/})
      await receipts.nth(2).waitFor()
      const colors=await receipts.evaluateAll(list=>list.map(el=>getComputedStyle(el).color))
      assert.equal(new Set(colors).size,1)
      row.receiptColor=colors[0]
      const links=await p.locator('.hashes a').evaluateAll(as=>as.map(a=>[a.textContent,a.href]))
      assert(links.some(([,url])=>url===explorer(PROGRAM,'address',true)))
      if(transferred)assert(links.some(([,url])=>url===round.transfer))
      round.links=links
      await capture('receipts-'+id)
      await close()
      matrix.push({label,shape:'keyboard',device:name+' fixture',id,record,transferred,links,pass:true})
    }
    row.approvals=await p.evaluate(()=>window.stats.messages)
    assert.equal(row.approvals.length,live?2:0)
    if(live){
      assert(row.approvals[0].text.includes('No transfers.'))
      assert(row.approvals[1].text.includes('Transfer Relic #'))
      assert(row.cranks.every(r=>r.ok)&&row.cranks.length===row.rounds.length)
    }
    await wallet()
    await press('copy')
    await p.getByText('Copied',{exact:true}).waitFor()
    await p.evaluate(()=>window.dropAccount())
    await gone()
    await wallet()
    assert.equal(await loc('address').textContent(),row.device)
    await close()
    const {transactions,maxOverflow}=await p.evaluate(()=>window.stats)
    row.walletTransactions=transactions
    row.maxOverflow=maxOverflow
    assert.equal(transactions,0)
    assert.equal(maxOverflow,0)
    assert.deepEqual(row.errors,[])
    row.pass=true
    console.log(engine,label,'PASS',row.copies.map(c=>Math.round(c.duration)),row.rounds.map(r=>r.id))
  }catch(error){
    row.pass=false
    row.failure=error.stack.slice(0,700)
    console.error(label,row.failure,row.errors,await p.locator('body').innerText().catch(()=>''))
    await p.screenshot({path:dir+'/failure.png',scale:'css'}).catch(()=>{})
    process.exitCode=1
  }finally{
    await ctx.close()
    writeFileSync(out+'/checks.json',JSON.stringify(rows,null,2)+'\n')
    if(matrix.length)writeFileSync(out+'/matrix.json',JSON.stringify(matrix,null,2)+'\n')
  }
}
}finally{await browser.close()}
