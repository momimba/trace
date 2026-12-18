import {build} from 'esbuild'
import {TraceLogo} from '../web/trace-logo.ts'
import {mkdirSync,cpSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
const first=await build({stdin:{contents:`import {quoteBatch} from './shared/er-rpc.mjs'
  window.traceQuotes=quoteBatch()`,resolveDir:process.cwd()},bundle:true,format:'iife',minify:true,write:false})
const html=readFileSync('web/index.html','utf8')
  .replace('<!-- First quotes -->',()=>'<script>'+first.outputFiles[0].text+'</script>')
writeFileSync('dist/index.html',html.replace('<!-- TraceLogo -->',TraceLogo('traceMark',26)))
writeFileSync('dist/mark.svg',TraceLogo('mark',72))
writeFileSync('dist/favicon.svg',TraceLogo('favicon',32,true))
for (const name of ['apple-touch-icon.png','favicon.ico','og.png'])copyFileSync('web/'+name,'dist/'+name)
cpSync('web/fonts','dist/fonts',{recursive:true})
// In a protected preview each font would otherwise need a separate request.
// Keep the exact Google Fonts latin WOFF2 binaries and their OFL licenses.
const css=['ui','protocol','guide'].map(name=>readFileSync('web/'+name+'.css','utf8')).join('\n').replace(/url\('(\/fonts\/[\w.-]+\.woff2)'\)/g,
  (_,path)=>"url('data:font/woff2;base64,"+readFileSync('web'+path,'base64')+"')")
writeFileSync('dist/ui.css',css)
await build({entryPoints:['web/app.ts'],outfile:'dist/app.js',bundle:true,format:'esm',
  loader:{'.svg':'base64'},
  platform:'browser',target:['safari17','chrome116'],minify:true,legalComments:'eof',logLevel:'info'})
