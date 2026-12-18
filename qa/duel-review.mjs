// Standalone read-only replay. A receipt must pass the offline signature
// and account audit before it can enter the viewer. Nothing here is hosted
// by the app. No wallet access, guest links or RPC calls are needed.
import {readFileSync as file,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {build} from 'esbuild'
import {audit} from './duel-verify.mjs'
import {TraceLogo} from '../web/trace-logo.ts'
import {PROGRAM} from '../shared/protocol.mjs'

const captures=[]
const labels=process.argv.length>2?process.argv.slice(2):[
  'rc','judge-live','public-90631d','release-qa','guest-1','guest-2','guest-3','away','series-1','series-2','series-3','gate','local']
for(const name of labels){
  if(!/^[a-z0-9-]+$/.test(name))throw Error('Unknown receipt')
  const path='qa/duel-evidence/'+name+'-receipt.json'
  if(!existsSync(path))throw Error('Receipt missing')
  const c=JSON.parse(file(path))
  const ranking=await audit(c)
  if(!ranking)throw Error('Cannot replay a void')
  const {scope,locks,records,slots,salt}=c
  const id=r=>r.transaction.signatures[0]
  const receipts={lock:id(c.txs[0]),samples:c.txs.slice(1).map(id),commits:c.receipts.map(r=>id(r.commit)),
    snapshots:c.receipts.map(r=>id(r.snapshot)),complete:true}
  captures.push({name,scope,result:{locks,slots,salt,ranking,records,receipts}})
}
const {outputFiles}=await build({entryPoints:['qa/duel-review-client.mjs'],bundle:true,format:'iife',minify:true,
  write:false,platform:'browser',loader:{'.svg':'base64'},target:['safari17','chrome116'],
  plugins:[{name:'no-solo-data',setup(b){
    b.onLoad({filter:/\/phase1\/(?:session-|multi-)?pool\.json$/},()=>({
      contents:JSON.stringify({program:PROGRAM,rounds:[]}),loader:'json'}))
  }}]})
const game=file('web/duel.html','utf8')
const match=game.slice(game.indexOf('<section id="match"'),game.indexOf('</main>'))
  .replace('<section id="match" hidden','<section id="match"')
  .replace(/<div class="duel-actions"><button [^>]*id="shareDuel".*?<\/div>/,'<div class="review-actions"><small id="readout"></small><button class="secondary" id="shareDuel" aria-haspopup="dialog">Share duel</button></div>')
const dialog=game.slice(game.indexOf('<dialog'),game.lastIndexOf('</dialog>')+9)
const styles=file('web/ui.css','utf8').replace(/url\('\/(fonts\/[\w.-]+)'\)/g,
  (_,path)=>'url(data:font/woff2;base64,'+file('web/'+path).toString('base64')+')')+file('web/duel.css','utf8')
const licenses=['sora','instrumentsans','ibmplexmono'].map(f=>file('web/fonts/'+f+'-OFL.txt','utf8')).join('\n')
mkdirSync('build',{recursive:true})
writeFileSync('build/duel-review.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'">
<title>TRACE · Verified duel replays</title>
<style>${styles}
  #readout{text-align:center;color:#aab6c6;font-size:13px}
  .review-actions{display:flex;align-items:center;justify-content:center;gap:9px}
  #shareDuel{min-width:0;padding:0 12px;min-height:36px;font-size:13px;gap:5px}
  .duel[data-tracing] .review-actions{visibility:hidden}
  #hud .bar,.switcher,.review-brand{display:flex;align-items:center;gap:8px}
  .review-brand{font:700 17px Sora}
  #hud .bar{justify-content:space-between}
  .switcher select{background:#101820;border:1px solid #ffffff25;border-radius:10px;color:white;font:600 14px 'Instrument Sans';padding:7px}
  @media(max-width:440px){.review-brand span{display:none}.switcher select{font-size:13px;padding:6px}#readout{font-size:11px}}
</style></head>
<body class="duel" data-phase="result" data-asset="SOL">
<div id="arena"><header id="hud"><div class="frame bar">
<div class="review-brand">${TraceLogo('traceMark',26)}<span>TRACE</span></div>
<div class="switcher"><select aria-label="Recorded duel" id="round"></select>
<select aria-label="View from" id="perspective"><option value="0">Player A</option><option value="1" selected>Player B</option></select></div>
</div></header>
<main class="frame duel-stage">${match}</main></div>${dialog}
<script type="application/json" id="captures">${JSON.stringify(captures).replaceAll('<','\\u003c')}</script>
<script>${outputFiles[0].text.replaceAll('</script','<\\/script')}</script>
<script type="text/plain" id="font-licenses">${licenses}</script>
</body></html>`)
console.log('Verified',captures.length,'read-only replays in build/duel-review.html')
