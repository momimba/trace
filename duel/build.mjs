// Explicitly opt in. Normal web builds and their pool registries stay solo.
// Only upload this allowlisted release directory, never the source tree.
import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {mkdirSync,cpSync,copyFileSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {basename} from 'node:path'
import assert from 'node:assert/strict'
import {TraceLogo} from '../web/trace-logo.ts'
import registry from './slots.json' with {type:'json'}
import {POOL,PROGRAM} from '../shared/protocol.mjs'
import {withDuelEntry} from './landing.mjs'
import {previewPairs,qaPairs,publicPairs,publicSlotCount,testSoloPool} from './inventory.mjs'
import '../phase1/build-web.mjs'

const mode=process.argv[2]
const preview=mode==='--preview',qa=mode==='--qa',production=mode==='--public'
assert(preview||qa||production||mode==='--local')
const dir=production?'build/duel-public':preview||qa?'release':'build/duel-local'
const selected=production?publicPairs:qa?qaPairs:previewPairs
if(production||qa)assert.equal(selected.length,production?publicSlotCount:2,'Unexpected duel inventory')
assert.equal(new Set(selected.map(s=>s.id)).size,selected.length)
assert.equal(new Set(selected.map(s=>s.address)).size,selected.length)
mkdirSync(dir+'/api',{recursive:true})
mkdirSync(dir+'/public',{recursive:true})
const solo=testSoloPool({qa,preview})
assert(solo.length&&!solo.some(s=>POOL.some(row=>row.address===s.address||row.id===s.id)))
assert(registry.duel.every(s=>![...registry.solo,...POOL].some(row=>row.address===s.address||row.id===s.id)))
const isolated=(duel=false)=>({name:'isolated-inventory',setup(b){
  b.onLoad({filter:/\/phase1\/(?:session-|multi-)?pool\.json$/},({path})=>{
    const rounds=!duel&&basename(path)==='multi-pool.json'?solo:[]
    return {contents:JSON.stringify({program:PROGRAM,rounds}),loader:'json'}
  })
  if(duel)b.onLoad({filter:/\/duel\/slots\.json$/},()=>({
    contents:JSON.stringify({duel:selected}),loader:'json'
  }))
}})
if(!production){
  for(const name of ['mark.svg','favicon.svg','apple-touch-icon.png','favicon.ico','og.png','ui.css']){
    copyFileSync('dist/'+name,dir+'/public/'+name)
  }
  cpSync('dist/fonts',dir+'/public/fonts',{recursive:true})
  const html=withDuelEntry(readFileSync('dist/index.html','utf8')
    .replace('<title>','<meta name="robots" content="noindex,nofollow"><title>'),true)
  writeFileSync(dir+'/public/index.html',html)
}
writeFileSync(dir+'/public/duel.html',readFileSync('web/duel.html','utf8').replace('<!-- TraceLogo -->',TraceLogo('traceMark',26)))
copyFileSync('web/duel.css',dir+'/public/duel.css')
for(const duel of production?[true]:[false,true]){
  const plugins=[isolated(duel)]
  await build({entryPoints:duel?['web/duel.ts']:['web/app.ts'],outdir:dir+'/public',bundle:true,format:'esm',
    platform:'browser',loader:{'.svg':'base64'},target:['safari17','chrome116'],minify:true,plugins})
  // Bundle web3's transitive CJS → ESM imports for the hosted Node runtime.
  await build({entryPoints:duel?['api/duel.mjs']:['api/history.mjs','api/crank.mjs'],bundle:true,
    format:'esm',platform:'node',external:['@vercel/functions','@vercel/blob'],
    banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'},
    mainFields:['module','main'],
    target:['node24'],outdir:dir+'/api',plugins})
}
execFileSync(process.execPath,['--no-experimental-require-module','--input-type=module','-e',
  'const {default:api}=await import("./'+dir+'/api/duel.js");'+
  'if((await api.fetch(new Request("http://localhost/api/duel"))).status!==405)throw Error("Duel startup failed")'],
  {env:{...process.env,VERCEL_ENV:production?'production':'preview',
    TRACE_DUEL_RELEASE:production?'approved-v11':qa?'isolated-check':''},stdio:'inherit'})
const {dependencies}=JSON.parse(readFileSync('package.json'))
const json=(name,v)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(v,null,2)+'\n')
json('package',{name:'trace-shared-round-preview',private:true,type:'module',engines:{node:'24.x'},
  dependencies:Object.fromEntries(['@vercel/functions','@vercel/blob'].map(k=>[k,dependencies[k]]))})
json('vercel',{framework:null,outputDirectory:'public',regions:['fra1'],functions:{
  'api/duel.js':{maxDuration:60},'api/crank.js':{maxDuration:45},'api/history.js':{maxDuration:20}
},headers:[{source:'/(.*)',headers:[
  {key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'},
  {key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'}
]}]})
const files=readdirSync(dir,{recursive:true}).filter(x=>x!=='.vercel'&&!x.startsWith('.vercel/'))
for(const f of files){
  assert(/^(?:\.gitignore|package\.json|vercel\.json|api(?:\/(?:history|crank|duel)\.js)?|public(?:\/(?:app\.js|duel\.(?:html|css|js)|index\.html|mark\.svg|favicon\.(?:svg|ico)|apple-touch-icon\.png|og\.png|ui\.css|fonts(?:\/[a-zA-Z0-9.-]+)?))?)$/.test(f),'Unexpected release file '+f)
  if(/\.(?:html|js|json)$/.test(f)){
    const content=readFileSync(dir+'/'+f,'utf8')
    assert(!POOL.some(s=>content.includes(s.address)),'Production inventory found in '+f)
    for(const s of registry.duel)assert.equal(content.includes(s.address),f==='api/duel.js'&&selected.includes(s),
      'Incorrect inventory in '+f)
    if(f.includes('/duel.'))assert(!registry.solo.some(s=>content.includes(s.address)),'QA solo inventory found in '+f)
    assert(!/BEGIN (?:\w+ )*PRIVATE KEY|vercel_blob_rw_|\.keypair\.json|\.env\.local/.test(content))
  }
}
console.log(dir,'ready, dedicated duel slots:',selected.length,'isolated solo slots:',production?0:solo.length)
