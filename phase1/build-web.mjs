import {build} from 'esbuild'
import {mkdirSync,cpSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for (const name of ['index.html','mark.svg','og.png'])copyFileSync('web/'+name,'dist/'+name)
cpSync('web/fonts','dist/fonts',{recursive:true})
// In a protected preview each font would otherwise need a separate request.
// Keep the exact Google Fonts latin WOFF2 binaries and their OFL licenses.
const css=['ui','protocol','guide'].map(name=>readFileSync('web/'+name+'.css','utf8')).join('\n').replace(/url\('(\/fonts\/[\w.-]+\.woff2)'\)/g,
  (_,path)=>"url('data:font/woff2;base64,"+readFileSync('web'+path,'base64')+"')")
writeFileSync('dist/ui.css',css)
await build({entryPoints:['web/app.ts'],outfile:'dist/app.js',bundle:true,format:'esm',
  loader:{'.svg':'base64'},
  platform:'browser',target:['safari17','chrome116'],minify:true,legalComments:'eof',logLevel:'info'})
