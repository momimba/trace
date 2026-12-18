import {bindingFor,rankPair,validateLock} from '../duel/contract.mjs'
import {check,decodeSlot,explorer,FEED,fmt,PROGRAM,rpc} from '../shared/protocol.mjs'
import {compareCheckpoints} from '../duel/lead.mjs'
import {icon} from './marks'
import type {Match,Proof} from './duel-types'

export const priceText=(n:number)=>'$'+Math.floor(n/1e8)+'.'+String(n%1e8).padStart(8,'0')
const time=(unix:number)=>new Date(unix*1000).toISOString().slice(11,19)
const escaped=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const link=(id:string,label:string,base=false,type='tx')=>{
  if(!/^[A-Za-z0-9]{32,90}$/.test(id))throw Error('Invalid receipt reference')
  return '<a href="'+escaped(explorer(id,type,base))+'" target="_blank" rel="noopener noreferrer">'+label+icon('link',12)+'</a>'
}

// Reveal only after the signatures, fixed account binding and both public
// finalized states agree. Ownership/commit metadata can advance independently.
export async function verifyResult(m:Match,readThroughRoom:()=>Promise<unknown[]>){
  const {slots,salt,locks,records,ranking}=m.result!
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
}

export function headerText(result:Proof,seat:number){
  const {ranking}=result
  const {focus,points,changed}=compareCheckpoints(result)
  const win=ranking.winner===seat
  const lead=ranking.winner===null?'Both lines have the same total error.':
    changed?(win?'You':'Your opponent')+' took the lead at +'+4*focus+'s':
    'Lower mean error across five checkpoints'
  return {lead,decisive:focus,points,win}
}

export function proofHTML(m:Match){
  const {slots,records,receipts,ranking}=m.result!
  const a=records[0],me=m.seat,them=1-me
  const rows=[-1,0,1,2,3,4,5].map(i=>{
    const lock=i===-1
    const price=lock?a.lockPrice:a.actual[i]
    const published=lock?a.lockPublish:a.published[i]
    const sig=lock?receipts.lock:receipts.samples[i]
    const when=lock?'Lock':i?'+'+i*4+'s':'T0'
    return '<tr><td>'+link(sig,when)+'</td><td>'+time(published)+'<small>'+published+'</small></td>'+
      '<td>'+priceText(price)+'<small>'+price+'</small></td></tr>'
  }).join('')
  const errors=Array.from({length:5},(_,k)=>{
    const val=(i:number)=>Math.abs(ranking.players[i].deltas[k]).toFixed(6)
    return '<tr><td>+'+4*(k+1)+'s</td><td>'+val(me)+'</td><td>'+val(them)+'</td></tr>'
  }).join('')
  const copy=(label:string,value:string)=>{
    const key=escaped(value)
    return '<div class="copy-field"><code title="'+key+'">'+key+'</code>'+
      '<button class="copy-key" aria-label="Copy '+label+'" data-copy="'+key+'">'+icon('copy',14)+'Copy</button></div>'
  }
  const player=(i:number)=>{
    const r=records[i],s=slots[i]
    return '<div class="proof-player"><b class="'+(i===me?'your':'their')+'">'+(i===me?'You':'Opponent')+
      '</b> · '+(r.score/100).toFixed(2)+'% accuracy'+
      '<small>Device Wallet</small>'+copy('Device Wallet',m.scope.wallets[i])+
      '<small>One-time relay creator</small>'+copy('relay creator',r.creator)+
      '<div>'+link(s.address,'ER #'+s.id,false,'address')+link(s.delegation,'Delegation',true)+
      (receipts.commits?link(receipts.commits[i],'ER commit'):'')+
      (receipts.snapshots?link(receipts.snapshots[i],'Devnet snapshot',true):link(s.address,'Devnet account',true,'address'))+
      '</div></div>'
  }
  return '<div class="room-number">Room '+copy('room ID',m.scope.id)+'</div>'+
    '<h3>Duel ranking computed off-chain</h3><p>The lower unrounded mean absolute error wins. Equal accuracy percentages can hide a difference. Only equal errors draw.</p>'+
    '<p>The five buttons show who was closer at each point. The chart shows who led on mean error through that point.</p>'+
    '<table class="error-grid"><caption>Checkpoint error · absolute basis points</caption><thead><tr><th>Time</th><th class="your">You</th><th class="their">Opponent</th></tr></thead><tbody>'+errors+
    '</tbody><tfoot><tr><th>Mean</th><td>'+ranking.players[me].mean.toFixed(8)+'</td><td>'+ranking.players[them].mean.toFixed(8)+'</td></tr></tfoot></table>'+
    '<p>Margin '+ranking.margin.toPrecision(9)+' bps. The coordinator pairs the wallets with the signed curves, times the room and calculates the winner.</p>'+
    '<h3>Individual scores verified on MagicBlock ER</h3><p>The paired lock contains both Device Wallet signatures. TRACE verified each relay lock, the oracle windows and two formula 3 scores. The program does not declare a winner.</p>'+
    '<p>This browser checked both signed lines and both finalized ER accounts'+
      (m.relayedProof?' fetched through the room relay.':' fetched directly from MagicBlock.')+'</p>'+
    '<p>SOL/USD · '+link(FEED,'Pyth Lazer #6',false,'address')+' · '+link(PROGRAM,'TRACE program',true,'address')+'</p>'+
    '<table><caption>T0 '+a.t0+' · '+new Date(a.t0*1000).toISOString().slice(0,10)+' UTC</caption>'+
    '<thead><tr><th>ER TX</th><th>Published</th><th>USD / raw ×10⁸</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '<p>Each linked transaction covers both accounts. The ER clock at lock was '+a.lockedAt+
    '. T0 starts two seconds later. Each publication must be within one second of its target and execution.</p>'+
    '<details><summary>Compare oracle and execution slots</summary><table><thead><tr><th>Point</th><th>Posted</th><th>Executed</th></tr></thead><tbody>'+
    [-1,0,1,2,3,4,5].map(i=>'<tr><td>'+(i<0?'Lock':i?'+'+i*4+'s':'T0')+'</td><td>'+
      (i<0?a.lockPostedSlot:a.postedSlots[i])+'</td><td>'+(i<0?a.lockSlot:a.slots[i])+'</td></tr>').join('')+
    '</tbody></table></details>'+
    player(me)+player(them)+
    '<p>'+(receipts.complete?'Both finalized devnet snapshots matched their ER accounts.':'Devnet snapshots are pending separate confirmation.')+
    ' This duel uses two isolated sponsored slots.</p>'+
    '<button class="secondary" id="saveDuel">'+icon('download',16)+'Save proof JSON</button>'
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
