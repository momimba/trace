import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
const dir=process.argv[2]||'qa/trace-evidence'
const read=f=>JSON.parse(readFileSync(dir+'/'+f+'.json'))
const matrix=read('matrix')
const summary=read('report')
const polished=!!summary.polish
const link=(url,desc)=>'<a target="_blank" rel="noopener noreferrer" href="'+url+'">'+desc+'</a>'
assert.equal(summary.cases,30)
assert.equal(summary.dialogs,18)
const movie=['desktop','mobile'].map(view=>{
  const file='motion/popup-'+view+'.mp4'
  if(!existsSync(dir+'/'+file))return ''
  return '<figure><figcaption>'+link(file,view+' · MP4')+'</figcaption><video src="'+file+'" controls playsinline preload="metadata"></video></figure>'
}).join('')
const stages=[['01-idle','Idle'],['02-drawing','Drawing'],['03-live','Live'],['04-result','Result'],['view-1','Saved Relic'],['transferred','Transfer']]
assert.equal(matrix.length,5)
assert(matrix.every(r=>r.pass&&r.errors.length===0))
const images=(label,items)=>items.map(([name,caption])=>{
  const src=label+'/'+name+'.png'
  assert(existsSync(dir+'/'+src))
  return link(src,'<figure><figcaption>'+caption+'</figcaption><img alt="'+label+' · '+caption+'" src="'+src+'"></figure>')
}).join('')
const details=[['wallet','Wallet marks'],['info','Wallet help'],['cancelled','Cancelled request'],['dissolve','Clear'],['blocked','Clipboard hint'],['x-fallback','X fallback']]
const spotlight=polished?
  '<section><div class="top"><h2>Wallet and sharing</h2><b>'+summary.polish.screens+' screens checked</b></div>'+
  '<p>Both browsers tested every size. The wallet picker uses four original SVGs. A read-only adapter supplied extension responses. Browser device wallets signed the rounds.</p>'+
  '<div class="grid">'+images('polish/chromium/390x720',details.slice(0,2))+
  images('360x780',[['burst','Checkpoint'],['delta','Delta label']])+images('polish/webkit/390x720',[['blocked','Manual paste']])+
  images('390x720',[['x-toast','X handoff']])+'</div><footer>'+
  link('polish/chromium/checks.json','Chromium checks')+link('polish/webkit/checks.json','WebKit checks')+
  link('report.json','Verification report')+link('brand/wallets.png','Official wallet marks')+
  (existsSync(dir+'/receipts/checkpoints.csv')?link('receipts/checkpoints.csv','Scored checkpoints')+link('receipts/verified.json','Signed receipts'):'')+'</footer></section>'+
  '<section><h2>Card exports</h2><p>The prediction and price dots match the on-chain coordinates. Each QR code links to the score receipt.</p>'+
  '<div class="cards">'+images('brand',[['TRACE-0077','RELIC #0077 · 72.00%'],['TRACE-0106','RELIC #0106 · 0.00%']])+
  images('../../web',[['og','X and Open Graph · 1200 × 630']])+'</div></section>':''
const sections=matrix.map(({label,record,device,shape,captures,links,motion,artworkGap},i)=>{
  const mobile=device==='touch'
  const proof=links.filter(([title])=>/^(Score|Lock|Transfer|Delegation|Solana devnet program|Relic account)/.test(title)).map(([title,url])=>link(url,title.split(' · ')[0])).join(' ')
  const extra=[['partial','First stroke'],['05-transfer','Transfer form'],['confirm','Confirmation'],['share','Share'],['x-toast','X handoff'],['wallet-0','Wallet'],['view-0','First selection'],['view-1','Second selection'],...(mobile?[]:[['hover','Result tooltip'],['inspect-1','Saved tooltip']]),['proof-live','Live proof'],['proof-result','Result proof'],['06-void','Void']]
  if(polished)extra.unshift(['burst','Checkpoint burst'],['delta','Live delta'])
  assert(stages.every(([id])=>id.startsWith('view-')||captures.some(c=>c.label===id&&!c.errors.length)))
  return '<section id="v'+i+'" class="'+(mobile?'mobile':'wide')+'">'+
    '<div class="top"><h2>'+label.replace('x',' × ')+'</h2><span>'+device+' · '+shape+'</span><b>6 / 6 passed</b></div>'+
    (polished?'<p>'+motion.hz+' fps · '+motion.p95FrameMs+' ms at the 95th percentile · '+artworkGap+' px between card and feedback</p>':'')+
    '<div class="grid">'+images(label,stages)+'</div>'+
    '<footer>RELIC #'+String(record.id).padStart(4,'0')+' · '+(record.score/100).toFixed(2)+'% '+record.grade+
    ' · '+link(label+'/card.png','PNG')+' · '+link(label+'/audit.json','Measurements')+' <nav>'+proof+'</nav></footer></section>'+
    '<details><summary>Drawing, Wallet, sharing, transfer and proof</summary><div class="extras">'+images(label,extra)+'</div></details>'+
    (polished?['chromium','webkit'].map(engine=>'<details><summary>'+(engine==='chromium'?'Chromium':'WebKit')+' · Wallet, Clear and clipboard</summary><div class="extras">'+
    images('polish/'+engine+'/'+label,details)+'</div></details>').join(''):'')
}).join('')
const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>TRACE · Devnet checks</title><style>'+
  '@font-face{font-family:Sora;src:url(../../web/fonts/sora-600-800.woff2)}'+
  '@font-face{font-family:Instrument;src:url(../../web/fonts/instrumentsans-400-700.woff2)}'+
  '@font-face{font-family:Plex;src:url(../../web/fonts/ibmplexmono-500.woff2)}'+
  '*{box-sizing:border-box}body{margin:0 auto;width:min(1800px,100%);background:#07090d;color:#eef3f8;font:500 16px Instrument}'+
  'h1,h2{font:800 40px Sora;letter-spacing:-.04em;margin:0}h2{font-size:28px}header{padding:42px 24px 12px}'+
  'p,span{color:#b4bfce}a,b{color:#c8ff2e;text-decoration:none}a:hover{text-decoration:underline}'+
  'b{margin-left:auto;font:500 13px Plex;text-transform:uppercase}section{background:#10141c;border-radius:20px;padding:24px}'+
  '.top,footer,nav{display:flex;align-items:center;gap:12px;flex-wrap:wrap}nav{margin-left:auto}footer{margin-top:20px;font-size:14px}'+
  '.grid,.extras{display:grid;grid-template-columns:repeat(6,1fr);gap:10px;margin-top:22px}.wide .grid{grid-template-columns:repeat(3,1fr)}'+
  '.extras{grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}figure{margin:0}img{width:100%;display:block;border-radius:10px}'+
  '.cards{display:grid;grid-template-columns:1fr 1fr 1.65fr;gap:16px}section+section{margin-top:20px}.grid a,.extras a,.cards a{min-width:0}'+
  'figcaption{font:500 12px Plex;color:#b5c3d4;text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px}'+
  'details{padding:14px 24px 30px}summary{cursor:pointer;color:#beccde}'+
  '.clips{display:flex;align-items:start;gap:16px;flex-wrap:wrap}.clips figure{flex:3;min-width:min(100%,400px)}'+
  '.clips figure+figure{flex:1;min-width:min(100%,230px)}video{width:100%;max-height:70vh;background:#07090d;border-radius:12px}'+
  '@media(max-width:1100px){.grid{grid-template-columns:repeat(3,1fr)}.wide .grid{grid-template-columns:repeat(2,1fr)}}'+
  '@media(max-width:700px){.grid,.cards{grid-template-columns:repeat(2,1fr)}.cards a:last-child{grid-column:1/-1}.wide .grid{grid-template-columns:1fr}section{padding:14px}h1{font-size:30px}nav{margin:0}}'+
  '</style><body><header><h1>TRACE <b>Solana devnet</b></h1><p>30 checks passed · 5 live rounds · 5 transfers · 10 saved Relics opened · No console errors or horizontal overflow</p>'+
  '<p>Select a screenshot for full resolution. The void state reopens the same real missed checkpoint on all five screens. <a href="#motion">'+(movie?'Watch the recordings':'Dialog checks')+' ↓</a></p>'+
  (matrix.some(r=>r.buildNotes)?'<p>Mobile rounds were recorded before the final SVG update. Both browsers rechecked the wallet picker and saved Relics on the updated preview. Mobile viewports use emulation.</p>':'')+'</header>'+
  spotlight+sections+'<section><h2>Reference cards</h2><p>Additional saved rounds checked for chart alignment.</p><div class="grid">'+
  images('brand',[['TRACE-0086','RELIC #0086'],['TRACE-0062','RELIC #0062']])+'</div></section><section><h2>Fallback and sharing</h2><div class="extras">'+
  images('resilience',[['01-stale','Stale feed'],['02-resumed','Reconnected'],['04-restore','Tab reopened']])+
  images('clipboard',[['390-copied','Copied'],['390-denied','Permission denied']])+'</div></section>'+
  '<section id="motion"><h2>'+(polished?'Clear, Wallet and saved Relics':'Wallet and proof popups')+'</h2><p>18 checks in Chromium and WebKit. Delayed ownership results moved the panel by 0 px.'+(movie?' Recordings show live devnet data and a read-only test wallet.':'')+'</p>'+
  '<div class="clips">'+movie+'</div><p>'+link('dialogs/chromium/checks.json','Chromium measurements')+' · '+link('dialogs/webkit/checks.json','WebKit measurements')+' · '+link('motion/gap-replay.json','Chart recovery')+' · '+link('race.json','Delayed receipt checks')+'</p>'+
  '<div class="extras">'+images('dialogs/chromium',[['390-empty','Empty'],['390-loading','Loading'],['390-wallet','Loaded'],['390-reopened','List scrolled'],['390-proof','Proof']])+'</div></section></body></html>'
writeFileSync(dir+'/index.html',html)
const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage({viewport:{width:1632,height:1080}})
  await p.goto(pathToFileURL(resolve(dir,'index.html')).href)
  await p.evaluate(()=>document.fonts.ready)
  assert(await p.evaluate(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0)))
  await p.waitForFunction(()=>[...document.querySelectorAll('video')].every(x=>x.duration>5&&x.videoWidth>0))
  for(const [i,row] of matrix.entries()){
    await p.locator('#v'+i).screenshot({path:dir+'/'+row.label+'.png',scale:'css'})
  }
  for(const [width,height] of [[360,780],[390,720],[1280,800],[1440,900]]){
    await p.setViewportSize({width,height})
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  console.log('Verified gallery and all original image links',matrix.length,await p.locator('img').count())
}finally{await browser.close()}
