import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
const dir=process.argv[2]||'qa/trace-evidence'
const json=p=>JSON.parse(readFileSync(dir+'/'+p+'.json'))
const matrix=json('matrix')
const brand=json('preview-assets')
// The archived, pre-polish report predates og.png and the wallet checks.
const polished=!!brand.meta||brand.assets.some(a=>a.name==='og.png')
const expected=['390x844','360x780','390x720','1280x800','1440x900']
assert.deepEqual(matrix.map(r=>r.label),expected)
const report={cases:0,history:0,transfers:0,rounds:[],warnings:0,errors:0,verifications:0}
const checkPNG=(path,w,h)=>{
 const b=readFileSync(dir+'/'+path)
 assert.equal(b.readUInt32BE(16),w)
 assert.equal(b.readUInt32BE(20),h)
 return createHash('sha256').update(b).digest('hex')
}
for(const {pass,device,shape,label,id,record,qr,links,captures,relay,errors,warnings,transferred,timing,saved,motion,shareIntent,url,artworkGap} of matrix){
 assert(pass&&relay.ok)
 assert.equal(errors.length,0)
 report.errors+=errors.length
 report.warnings+=warnings.length
 const [w,h]=label.split('x').map(Number)
 const stages=captures.filter(s=>/^0[1-6]-/.test(s.label))
 assert.deepEqual(stages.map(r=>r.state),['idle','ready','live','result','result','void'])
 const row={label,id,shape,device,status:record.status,score:record.score,grade:record.grade,dimensions:[w,h],images:[]}
 for(const s of captures){
   assert.deepEqual(s.screen,[w,h]);assert.deepEqual(s.scroll,[w,h])
   assert.equal(s.errors.length,0)
   assert(s.fonts.every(f=>f.ready))
   row.images.push({stage:s.label,sha256:checkPNG(label+'/'+s.label+'.png',w,h)})
 }
 assert.equal(stages[1].bounds,stages[2].bounds)
 assert.equal(stages[1].bounds,stages[3].bounds)
 assert.equal(stages[1].stroke,record.stroke.join(','))
 assert.equal(stages[2].stroke,stages[1].stroke)
 assert.equal(stages[3].stroke,stages[1].stroke)
 assert.equal(stages[3].score,(record.score/100).toFixed(2)+'%')
 for(const panel of captures.filter(s=>['confirm','transferred'].includes(s.label)))assert.deepEqual(panel.sheet,stages[4].sheet)
 assert(timing.every(t=>t.anchors.every((v,i)=>v===timing[0].anchors[i])))
 assert(transferred.transfers===1&&transferred.owner!==record.owner)
 assert.deepEqual(transferred.actual,record.actual)
 assert.equal(record.score,transferred.score)
 assert.equal(record.accepted,6)
 assert.equal(record.threshold,12)
 assert.equal(motion.ticks,5)
 assert.equal(motion.rates.length,5)
 assert(motion.rates.every(n=>n>30))
 if(polished){
   assert(artworkGap>0)
   row.artworkGap=artworkGap
   assert.equal(motion.finalAura,0)
   for(let i=1;i<=5;i++){
     if(motion.glow)assert.equal(motion.glow[i],220)
     else assert.deepEqual(motion.sparks[i],[10,'0.3s']) // legacy gallery
   }
   for(const stage of ['burst','delta'])row.images.push({stage,sha256:checkPNG(label+'/'+stage+'.png',w,h)})
   assert(motion.hz>=59&&motion.p95FrameMs<=18,'frame timing '+label)
 }
 assert(new URL(shareIntent).searchParams.get('url')===new URL(url).origin)
 assert(captures.some(c=>c.label==='partial'&&c.state==='drawing'))
 assert(captures.some(c=>c.label==='transferred'))
 assert(captures.some(c=>c.label==='share'))
 assert.equal(saved.length,2)
 assert.equal(saved[0].id,id)
 assert.notEqual(saved[0].initial.grade,saved[1].initial.grade)
 assert.notEqual(saved[0].initial.score,saved[1].initial.score)
 for(const [i,s] of saved.entries()){
   assert.equal(s.initial.phase,'VIEWING_RELIC')
   assert(s.crossChecked&&!s.initial.lock&&s.initial.labels===0)
   assert.deepEqual(s.initial,s.after)
   for(const name of ['wallet','saved','view',...(device==='mouse'?['inspect']:[])]){
     const stage=name+'-'+i
     row.images.push({stage,sha256:checkPNG(label+'/'+stage+'.png',w,h)})
   }
   report.history++
 }
 report.transfers++
 row.motion=motion
 row.receipts=links
 row.saved=saved.map(s=>s.id)
 row.newOwner=transferred.owner
 row.png=checkPNG(label+'/card.png',1200,1500)
 const score=links.find(([name])=>name.startsWith('Score'))[1]
 assert.equal(qr,score)
 if(existsSync('build/read-qr')){
   const decoded=execFileSync('build/read-qr',[dir+'/'+label+'/card.png'],{encoding:'utf8'}).trim()
   assert.equal(decoded,score)
   row.scanned=decoded
   report.verifications++
 }
 // Count the six requested states. Additional screenshots cover partial
 // drawing, hover, confirmation, proof, clipboard and a real void.
 report.cases+=6
 report.rounds.push(row)
 console.log(label,'6/6',record.grade,stages[3].score,row.scanned?'QR verified':'PNG verified')
}
const race=json('race')
assert.deepEqual(race.map(r=>r.label),expected)
assert(race.every(r=>r.delayedResponse&&!r.staleFrames.length&&!r.errors.length))
report.delayedReceipts=race.length
const reticle=brand.assets.some(a=>a.name==='favicon.svg')
assert.equal(brand.assets.length,reticle?8:polished?5:4)
assert(brand.assets.every(asset=>asset.equal))
assert.equal(brand.cards.length,polished?4:2)
assert.deepEqual(brand.errors,[])
assert.deepEqual(brand.failures,[])
if(polished){
 assert.deepEqual(brand.walletColors,{Phantom:['ab9ff2'],Solflare:['ffef46','02050a'],Backpack:['e33e3f'],Jupiter:['acf47d','00bef0']})
 report.walletColors=brand.walletColors
}
for(const card of brand.cards){
  checkPNG('brand/'+card.name,1200,1500)
  if(existsSync('build/read-qr')){
    const decoded=execFileSync('build/read-qr',[dir+'/brand/'+card.name],{encoding:'utf8'}).trim()
    assert.equal(decoded,card.proof)
    if(polished)report.verifications++
  }
}
report.referenceCards=brand.cards.map(c=>c.name)
if(polished){
 assert.equal(brand.meta['twitter:card'],'summary_large_image')
 assert.equal(brand.meta['og:image'],'https://trace20.vercel.app/og.png'+(reticle?'?v=reticle':''))
 assert(report.referenceCards.includes('TRACE-0077.png')&&report.referenceCards.includes('TRACE-0106.png'))
 report.polish={screens:0,measurements:[]}
 for(const engine of ['chromium','webkit']){
   const results=json('polish/'+engine+'/checks')
   assert.deepEqual(results.map(r=>r.label),expected)
   for(const {label,pass,errors,warnings,captures,dismissMs,dissolveMs,marks,exit,artworkGap} of results){
     assert(pass&&artworkGap>0)
     assert.deepEqual(errors,[])
     report.warnings+=warnings.length
     assert(dismissMs>2650&&dismissMs<3350)
     assert(dissolveMs>=175&&dissolveMs<285)
     assert(exit.some(s=>s.split(',').every(t=>parseFloat(t)===.1)))
     assert.deepEqual(marks,['Phantom','Solflare','Backpack','Jupiter'])
     const [w,h]=label.split('x').map(Number)
     assert.deepEqual(captures.map(c=>c.name),['idle','ready','wallet','info','cancelled','relic','transfer','blocked','share','x-fallback'])
     for(const c of captures){
       assert.deepEqual(c,{name:c.name,outside:[],overlaps:[],scrollWidth:w,scrollHeight:h})
       checkPNG('polish/'+engine+'/'+label+'/'+c.name+'.png',w,h)
       report.polish.screens++
     }
     report.polish.measurements.push({engine,label,dismissMs,dissolveMs,artworkGap})
   }
 }
 console.log(report.polish.screens,'additional Chromium and WebKit screens verified')
}
assert.equal(json('resilience/audit').pass,true)
assert(json('clipboard/audit').every(t=>t.pass&&t.deniedComposer&&t.comparison.pasted.hash===t.comparison.saved.hash))
assert(json('webkit/audit').every(t=>t.pass))
const exp=json('explorer/explorer')
assert(exp.length===6&&exp.every(t=>t.ok))
report.dialogs=0
for(const engine of ['chromium','webkit']){
 const cases=json('dialogs/'+engine+'/checks')
 assert.equal(cases.length,3)
 for(const test of cases){
   assert.deepEqual(test.errors,[])
   assert.equal(test.checks.length,3)
   for(const c of test.checks){
     assert.equal(c.layoutShift,0)
     assert.equal(c.heightChange,0)
     assert.equal(c.closeMovement,0)
     if(c.name!=='proof')assert(c.rows>=5)
     assert(test.reduce?c.entered+c.exited+c.backdropFrames===0:c.entered>=3&&c.exited>=2&&c.backdropFrames>=3)
     report.dialogs++
   }
 }
}
console.log(report.dialogs,'popup checks with zero layout shift')
report.clipboard=true;report.resilience=true;report.webkit=true;report.explorer=true
writeFileSync(dir+'/report.json',JSON.stringify(report,null,2))
console.log(report.cases,'states',report.errors,'errors',report.warnings,'console warnings',report.verifications,'proof QR scans')
