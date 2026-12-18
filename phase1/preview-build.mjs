import './build-web.mjs'
import {build} from 'esbuild'
import {cpSync,writeFileSync,mkdirSync,readFileSync,readdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
const dir='release'
mkdirSync(dir+'/api',{recursive:true})
const npm=JSON.parse(readFileSync('package.json'))
const json=(name,data)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(data,null,2)+'\n')
json('package',{name:'trace-sol-devnet',private:true,type:'module',engines:{node:'24.x'},
  dependencies:{'@vercel/functions':npm.dependencies['@vercel/functions']}})
json('vercel',{framework:null,outputDirectory:'public',regions:['fra1'],
  functions:{'api/crank.js':{maxDuration:45},'api/history.js':{maxDuration:20}},
  headers:[{source:'/(.*)',headers:[
    {key:'X-Content-Type-Options',value:'nosniff'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'}
  ]}]})
await build({entryPoints:['api/history.mjs','api/crank.mjs'],bundle:true,format:'esm',
  platform:'node',target:['node24'],external:['@vercel/functions'],outdir:dir+'/api'})
cpSync('dist',dir+'/public',{recursive:true})
const files=readdirSync(dir,{recursive:true}).filter(x=>!x.startsWith('.vercel'))
for(const f of files){
  assert(/^(?:\.gitignore|package\.json|vercel\.json|api(?:\/(?:history|crank)\.js)?|public(?:\/(?:app\.js|index\.html|mark\.svg|favicon\.(?:svg|ico)|apple-touch-icon\.png|og\.png|ui\.css|fonts(?:\/[a-zA-Z0-9.-]+)?))?)$/.test(f),'Unexpected release file '+f)
}
console.log(files.join(' '))
