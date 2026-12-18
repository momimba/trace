import {bindingFor,completeReceipts,rankPair,receiptPair,validateLock} from '../duel/contract.mjs'
import {check,decodeSlot,explorer,FEED,fmt,PROGRAM,rpc} from '../shared/protocol.mjs'
import {bpsText,rawUSD} from '../shared/display.mjs'
import {icon} from './marks'
import type {Match} from './duel-types'

export const priceText=(n:number)=>'$'+rawUSD(n)
const time=(unix:number)=>new Date(unix*1000).toISOString().slice(11,19)
const escaped=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const link=(id:string,label:string,base=false,type='tx')=>{
  if(!/^[A-Za-z0-9]{32,90}$/.test(id))throw Error('Invalid receipt reference')
  return '<a href="'+escaped(explorer(id,type,base))+'" target="_blank" rel="noopener noreferrer">'+label+icon('link',12)+'</a>'
}

// Reveal only after the signatures, fixed account binding and both public
// finalized states agree. Ownership/commit metadata can advance independently.
export async function verifyResult(m:Match,readThroughRoom:()=>Promise<unknown[]>){
  const {slots,salt,locks,records,ranking,receipts}=m.result!
  m.receiptsVerified=false
  check([slots,locks,records].every(a=>a.length===2))
  check(m.scope.binding===await bindingFor(slots,salt))
  await Promise.all(locks.map((l,i)=>validateLock(m.scope,i,l)))
  // Only a transport failure can use the second route. A returned pair
  // that fails decoding or comparison must never be replaced by a retry
  // through the coordinator within this check.
  const {value}=await rpc('getMultipleAccounts',[slots.map(s=>s.address),{...fmt,commitment:'finalized'}],1600)
    .catch(async()=>{
      const value=await readThroughRoom()
      m.relayedProof=true
      return {value}
    })
  check(Array.isArray(value)&&value.length===2)
  const er=slots.map((s,i)=>decodeSlot(value[i],s))
  for(const [i,r] of er.entries()){
    for(const field of ['id','creator','session','assetId','center','stroke','t0','lockedAt','lockSlot','lockPrice',
      'lockPublish','lockPostedSlot','formula','threshold','actual','published','executed','slots','postedSlots','status',
      'accepted','score','grade'] as const)check(JSON.stringify(r[field])===JSON.stringify(records[i][field]),'Receipt mismatch')
  }
  const local=rankPair(er,locks)
  check(local.winner===ranking.winner&&local.players.every((p,i)=>p.numerator===ranking.players[i].numerator))
  m.result!.ranking=local
  // The relay verifies the devnet bytes. Before sharing, independently
  // confirm the bound ER pair has committed and all references are present.
  m.receiptsVerified=completeReceipts(receipts)&&er.every(r=>r.committed===1)
  if(!m.receiptsVerified){
    delete receipts.complete
    delete receipts.snapshots
    if(!receiptPair(receipts.commits))delete receipts.commits
  }
}

// Display only. The signed records and rankPair's exact comparison never
// consume these strings, including for errors smaller than one hundredth.
export function proofBps(value:number){
  return bpsText(value)+' bps'
}

export function proofHTML(m:Match){
  const {slots,records,receipts,ranking}=m.result!
  const a=records[0],seats=[m.seat,1-m.seat]
  const name=(i:number)=>i===m.seat?'You':'Opponent'
  const color=(i:number)=>i===m.seat?'your':'their'
  const points=[-1,0,1,2,3,4,5]
  const when=(i:number)=>i<0?'Lock':i?'+'+i*4+'s':'T0'
  const values=(label:string,value:(i:number)=>string)=>
    '<tr><th scope="row">'+label+'</th>'+seats.map(i=>'<td>'+value(i)+'</td>').join('')+'</tr>'
  const comparison='<table class="error-grid"><thead><tr><td></td>'+
    seats.map(i=>'<th scope="col" class="'+color(i)+'">'+name(i)+'</th>').join('')+'</tr></thead><tbody>'+
    values('Score',i=>String(records[i].score))+
    values('Accuracy',i=>(records[i].score/100).toFixed(2)+'%')+
    values('Mean error',i=>escaped(proofBps(ranking.players[i].mean)))+
    '</tbody><tbody><tr><th colspan="3" scope="rowgroup">Checkpoint error</th></tr>'+
    points.slice(2).map(k=>values(link(receipts.samples[k],when(k)),
      i=>escaped(proofBps(ranking.players[i].deltas[k-1])))).join('')+'</tbody></table>'
  const links=seats.map(i=>{
    const slot=slots[i]
    return '<div><div class="record-id"><b class="'+color(i)+'">'+name(i)+'</b>'+
      link(slot.address,'ER #'+slot.id,false,'address')+'</div>'+link(slot.delegation,'Delegation',true)+
      (receipts.commits?link(receipts.commits[i],'ER commit'):'')+
      (receipts.snapshots?link(receipts.snapshots[i],'Devnet snapshot',true):link(slot.address,'Devnet account',true,'address'))+
      '</div>'
  }).join('')
  const copy=(label:string,value:string)=>{
    const key=escaped(value)
    return '<div class="copy-field"><code>'+key+'</code>'+
      '<button class="copy-key" aria-label="Copy '+label+'" data-copy="'+key+'">'+icon('copy',14)+'Copy</button></div>'
  }
  const observations=points.map(i=>{
    const price=i<0?a.lockPrice:a.actual[i],published=i<0?a.lockPublish:a.published[i]
    return '<tr><th scope="row">'+when(i)+'</th><td>'+time(published)+'<small>'+published+'</small></td>'+
      '<td>'+priceText(price)+'<small>'+price+'</small></td></tr>'
  }).join('')
  const execution=points.map(i=>'<tr><th scope="row">'+when(i)+'</th><td>'+
    (i<0?a.lockPostedSlot:a.postedSlots[i])+'</td><td>'+(i<0?a.lockSlot:a.slots[i])+'</td></tr>').join('')
  const diff=BigInt(ranking.players[0].numerator)-BigInt(ranking.players[1].numerator)
  const rawPlayers=seats.map(i=>{
    const p=ranking.players[i]
    return '<div class="proof-player"><b class="'+color(i)+'">'+name(i)+'</b>'+
      '<small>Mean error · bps</small><code>'+p.mean+'<br>'+p.numerator+' / '+ranking.denominator+'</code>'+
      '<small>Checkpoint errors · bps</small><code>'+p.deltas.map(Math.abs).join(' · ')+'</code>'+
      '<small>Device Wallet</small>'+copy('Device Wallet',m.scope.wallets[i])+
      '<small>Relay creator</small>'+copy('relay creator',records[i].creator)+'</div>'
  }).join('')
  return '<p class="proof-status">Individual scores verified on MagicBlock ER · Duel ranked off-chain</p>'+
    '<div class="proof-overview"><div class="proof-margin">Margin <strong>'+escaped(proofBps(ranking.margin))+'</strong></div>'+
    '<button class="secondary" id="saveDuel">'+icon('download',16)+'Save proof JSON</button></div>'+
    comparison+'<div class="record-links">'+links+'</div>'+
    '<p class="proof-sources">'+link(receipts.lock,'Lock')+link(receipts.samples[0],'T0')+
      link(FEED,'Pyth Lazer #6',false,'address')+link(PROGRAM,'TRACE program',true,'address')+'</p>'+
    '<p>'+(receipts.complete?'Both devnet snapshots match.':'Devnet snapshots pending…')+'</p>'+
    '<details><summary>Raw round data</summary>'+
    '<small>Room ID</small>'+copy('room ID',m.scope.id)+
    '<p>Two signed lines · Formula '+a.formula+' · Finalized ER accounts '+
      (m.relayedProof?'via room relay':'via MagicBlock')+'</p>'+
    '<small>Exact margin · bps</small><code>'+ranking.margin+'<br>'+(diff<0n?-diff:diff)+' / '+ranking.denominator+'</code>'+
    '<p>Lock '+a.lockedAt+' · T0 at lock +2s · Oracle window ±1s</p>'+
    '<table><caption>T0 '+a.t0+' · '+new Date(a.t0*1000).toISOString().slice(0,10)+' UTC</caption>'+
    '<thead><tr><th>Point</th><th>Published</th><th>USD / raw ×10⁸</th></tr></thead><tbody>'+observations+'</tbody></table>'+
    '<table><caption>Oracle and execution slots</caption><thead><tr><th>Point</th><th>Posted</th><th>Executed</th></tr></thead>'+
    '<tbody>'+execution+'</tbody></table>'+rawPlayers+'</details>'
}
export function saveProof(m:Match){
  const body=JSON.stringify({scope:m.scope,program:PROGRAM,feed:FEED,...m.result},null,2)
  const url=URL.createObjectURL(new Blob([body],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url
  a.download='TRACE-duel-'+m.scope.id+'.json'
  a.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),2000)
}
