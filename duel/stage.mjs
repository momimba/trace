// Local packaging only. Never copy a linked Vercel directory, .env, source
// tree or QA solo registry. Refuse drift on either side of the assembly.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {withDuelEntry} from './landing.mjs'

const sha=data=>createHash('sha256').update(data).digest('hex')
function pinned(root,files,expected){
  const blobs=new Map(files.sort().map(f=>[f,readFileSync(join(root,f))]))
  const digest=sha(JSON.stringify([...blobs].map(([file,data])=>[file,sha(data)])))
  assert.equal(digest,expected,'Unexpected package contents in '+root+'. Check the pinned deployment before staging.')
  return blobs
}
assert(process.argv.length===3,'Usage: node duel/stage.mjs <pinned-solo-package>')
const files=['api/crank.js','api/history.js','package.json','vercel.json',
  ...['app.js','index.html','ui.css','mark.svg','apple-touch-icon.png','favicon.ico','favicon.svg','og.png',
    ...['ibmplexmono-400.woff2','ibmplexmono-500.woff2','ibmplexmono-600.woff2','ibmplexmono-OFL.txt',
      'instrumentsans-400-700.woff2','instrumentsans-OFL.txt','sora-600-800.woff2','sora-OFL.txt']
      .map(f=>'fonts/'+f)].map(f=>'public/'+f)]
const base=pinned(process.argv[2],files,'64201f0e00dc3b252270801606892e73b20f72209061f1f34524efc8753ce40a')
const duel=['api/duel.js','public/duel.html','public/duel.css','public/duel.js']
const rc=pinned('build/duel-public',[...duel,'package.json','vercel.json'],'e58ad547bead9ffa7cec493f2ed7022b5c32f3932601e30b2043f16f191d2f58')
const merged=new Map(base)
for(const file of duel)merged.set(file,rc.get(file))
merged.set('public/index.html',withDuelEntry(String(base.get('public/index.html'))))
const pkg=JSON.parse(base.get('package.json')),config=JSON.parse(base.get('vercel.json'))
pkg.dependencies['@vercel/blob']=JSON.parse(rc.get('package.json')).dependencies['@vercel/blob']
config.functions['api/duel.js']=JSON.parse(rc.get('vercel.json')).functions['api/duel.js']
for(const [name,data] of [['package',pkg],['vercel',config]])merged.set(name+'.json',JSON.stringify(data,null,2)+'\n')
mkdirSync('build',{recursive:true})
const out=mkdtempSync(resolve('build/duel-reviewed-'))
for(const [name,bytes] of merged){
  const path=join(out,name)
  mkdirSync(dirname(path),{recursive:true})
  writeFileSync(path,bytes,{flag:'wx'})
  assert.equal(sha(readFileSync(path)),sha(bytes))
}
console.log(out)
