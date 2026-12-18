import {accessBytes,checkView,completeReceipts,predictionBytes,receiptPair} from '../duel/contract.mjs'
import {deviceWallet,type Signer} from './wallet'
import {DuelFeed} from './duel-feed'
import {Sounds} from './sound'
import {icon} from './marks'
import {inspect,mountProof,pair,reveal} from './duel-result'
import {DuelChart} from './duel-chart'
import {verifyResult} from './duel-proof'
import {mountShare} from './duel-card'
import {bps,VIEW} from './plot'
import {deltaText,usdText} from '../shared/display.mjs'
import type {Match,Lock} from './duel-types'

const $=(id:string)=>document.getElementById(id)!
const button=(id:string)=>$(id) as HTMLButtonElement
const show=(id:string,visible:boolean)=>{$(id).hidden=!visible}
const text=(id:string,s:string)=>{if($(id).textContent!==s)$(id).textContent=s}
const sound=new Sounds($('sound')),feed=new DuelFeed(()=>now())
const chart=new DuelChart($('duelChart') as HTMLCanvasElement,feed,drawControls,i=>inspect(match!,i),()=>sound.tick(),progress)
const creating=location.hash==='#new'
const id=creating?crypto.randomUUID().replaceAll('-',''):location.hash.slice(1)
const invite=location.origin+'/duel.html#'+id
let signer:Extract<Signer,{device:true}>,match:Match|undefined
const refreshProof=mountProof(()=>match)
const refreshShare=mountShare(()=>match)
let action:'create'|'state'|'join'|'lock'=creating?'create':'state'
let skew=0,timer=0,request=0,notice=0,lastSync=0,copyTimer=0
let feedStarted=false,pending:Lock|undefined,submitting=false
let verifyingSince=0
let finalRead:Promise<Response|undefined>|undefined
const now=()=>Date.now()+skew
const replay=()=>location.assign('/duel.html#new')
const remaining=(m:Match)=>Math.max(0,Math.ceil(((m.phase==='drawing'?m.scope.deadline:m.expires)-now())/1000))
const countdown=(n:number)=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
function toast(value:string){
  clearTimeout(notice)
  text('toast',value)
  show('toast',true)
  notice=window.setTimeout(()=>show('toast',false),2900)
}
$('pairBadge').innerHTML=pair
$('erase').innerHTML=icon('undo',16)+'Clear'
$('seal').innerHTML=icon('lock',17)+'Lock my line'
$('rematch').onclick=replay
$('erase').onclick=()=>chart.clear()
$('seal').onclick=()=>void seal()
function lobby(title:string,body:string,actions:string){
  show('foyer',true)
  show('match',false)
  for(const name of ['expiry','seats','guestNote'])show(name,false)
  text('inviteTitle',title)
  text('inviteBody',body)
  $('lobbyActions').innerHTML=actions
}
function recovery(title:string,body:string,again=true){
  if(!['void','expired','full','capacity'].includes(match?.phase??''))document.body.dataset.phase='stopped'
  lobby(title,body,(again?'<button class="primary" id="newRoom">Create new duel</button>':'')+
    '<a href="/" class="secondary">Play solo</a>')
  if(again)$('newRoom').onclick=replay
}
function foyer(m:Match){
  if(m.phase==='capacity'){
    lobby('No free pairs','All duels are in use. Try again later or play solo.',
      '<button class="secondary" id="retryRoom">Check availability</button><a href="/" class="primary">Play solo</a>')
    $('retryRoom').onclick=()=>location.reload()
    return
  }
  if(m.phase==='full')return recovery('This duel is full','Both seats are taken. If you were playing, reopen the link in your original browser.')
  if(m.phase==='expired')return m.why==='lock'?
    recovery('Time to lock ran out','Both lines needed to lock within 45 seconds. No round started.') :
    recovery('Invite expired','The five-minute invite window has closed. Send a new link to play.')
  if(m.phase==='void')return recovery('Duel voided',m.why==='verification'?
    'The shared round could not be verified. Neither player receives a result.':
    (m.why==='baseline'?'The T0 price was missing or invalid.':'A checkpoint missed its oracle window.')+' No score for either player.')
  const host=m.phase==='waiting'
  lobby(host?'Invite a friend':'You’re invited',
    'Closest line wins.',
    host?'<div class="invite-link"><label class="invite-display"><span id="inviteCode"></span><input id="roomLink" readonly aria-label="Duel invite link"></label><button class="primary" id="copyLink">'+icon('copy',16)+'Copy link</button></div>':
    '<button class="primary" id="join">Join duel '+icon('right',17)+'</button>')
  show('expiry',true)
  show('seats',true)
  if(host){
    const link=$('roomLink') as HTMLInputElement
    const url=m.guest?new URL(m.guest.url):undefined
    const guest=url&&url.origin===location.origin&&url.pathname===location.pathname&&url.hash==='#'+id&&
      url.searchParams.size===1&&url.searchParams.has('_vercel_share')?m.guest:undefined
    const share=()=>guest&&(guest.expiresAt===null||guest.expiresAt>now())?guest.url:invite
    if(location.hostname.startsWith('draw-tomorrow-devnet-')&&location.hostname.endsWith('.vercel.app')){
      show('guestNote',true)
      text('guestNote',guest?.expiresAt===null?'Anyone with this link can also open the judging preview.':
        guest?'This link also gives preview access until '+new Date(guest.expiresAt).toUTCString().slice(5,22)+' UTC.':
        'Your opponent needs access to this Vercel preview.')
    }
    text('inviteCode','Room '+id.slice(0,6).toUpperCase())
    link.value=share()
    if(navigator.share&&matchMedia('(pointer:coarse)').matches){
      const send=document.createElement('button')
      send.className='send-invite'
      send.setAttribute('aria-label','Share invitation')
      send.innerHTML=icon('share',18)
      send.onclick=()=>void navigator.share({title:'TRACE · SOL/USD duel',url:share()}).catch(()=>{})
      link.closest('.invite-link')!.append(send)
    }
    link.onclick=()=>link.select()
    const copy=button('copyLink'),label=copy.innerHTML
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(share())
        copy.innerHTML=icon('check',16)+'Copied'
        clearTimeout(copyTimer)
        copyTimer=window.setTimeout(()=>{copy.innerHTML=label},2000)
      }catch{link.focus();link.select();toast('Link selected. Copy it to send your invite.')}
    }
  }else $('join').onclick=()=>{
    button('join').disabled=true
    text('join','Joining…')
    action='join'
    void sync()
  }
}
function drawControls(){
  const m=match
  if(!m||m.phase!=='drawing')return
  const mine=!!m.mine,other=m.locked[1-m.seat],progress=chart.draft.length
  const enabled=!mine&&!submitting&&remaining(m)>0
  show('drawCue',enabled&&chart.blank)
  show('drawControls',!mine)
  button('seal').disabled=!enabled||progress!==20
  button('erase').disabled=!enabled||chart.blank
  text('hint',submitting?'Locking…':mine?'':!enabled?'Checking lock window…':
    chart.unfinished?'Draw to +20s to lock':'')
  show('opponentStatus',!mine)
  $('opponentStatus').innerHTML=(other?icon('lock',14):'<i class="pulse-dot"></i>')+(other?'Opponent locked':'Opponent drawing')
  $('opponentStatus').classList.toggle('locked',other)
}
// Time marks a pending boundary only. The count always comes from
// the authenticated, checked prefix, including after a reload.
function progress(crossed:number){
  if(match?.phase!=='live')return
  const count=Math.max(0,(match.actual?.length??0)-1)
  const dots=$('progressDots')
  if(!dots.children.length)
    dots.innerHTML=Array.from({length:5},(_,i)=>'<span>+'+4*(i+1)+'s</span>').join('')
  for(const [j,node] of [...dots.children].entries()){
    const time='+'+(j+1)*4+'s'
    if(j<count){
      if(node.classList.contains('received'))continue
      const hit=document.createElement('span')
      hit.className='received'
      hit.setAttribute('aria-label',time+' verified')
      hit.innerHTML=icon('check',13)+time
      node.replaceWith(hit)
    }else if(j<crossed){
      node.className='pending'
      node.setAttribute('aria-label',time+' pending')
    }
  }
  if(crossed>=5&&count===4&&!verifyingSince)
    finalRead??=roomRead('state',6).catch(()=>undefined)
  if(crossed===0||crossed>=5||count===5)clock()
}
function render(m:Match,previous?:Match){
  document.body.dataset.phase=m.phase
  if(!['drawing','sealed','live','result'].includes(m.phase)){
    foyer(m)
    clock()
    return
  }
  show('match',true);show('foyer',false)
  if($('roomLink'))$('lobbyActions').replaceChildren()
  const result=m.phase==='result',drawing=m.phase==='drawing',live=m.phase==='live'
  if(!result&&!feedStarted){feedStarted=true;feed.start()}
  for(const name of ['breakdown','rivalKey','showProof','meanErrors'])show(name,result)
  show('playControls',!result)
  show('roundClock',drawing||live)
  show('opponentStatus',false)
  show('priceWait',false)
  show('drawCue',false);show('drawControls',false);show('progressDots',live)
  if(result){
    if(previous?.phase!=='result'){
      const animate=previous?.phase==='live'
      reveal(m,chart,animate,grade=>{
        if(animate&&document.visibilityState==='visible')sound.result(grade)
      })
    }
    refreshProof()
    refreshShare()
  }else{
    if(!$('solPrice'))$('roundMeta').innerHTML=pair+'<span id="solPrice"></span>'
    if(!live)text('matchTitle',drawing?(m.mine?'Waiting for rival…':'Draw your line'):'Starting…')
    text('leadNote','')
    text('clockLabel',drawing?'Lock window':live?'Remaining':'')
    if(drawing)drawControls()
    else{
      text('hint','')
      if(live)progress(Math.floor(chart.elapsed()/4000))
    }
  }
  if(!result)chart.set(m)
  clock()
}
function clock(){
  const m=match
  if(!m)return
  if(m.phase==='waiting'||m.phase==='invite'){
    text('expiry','Invite expires in '+countdown(remaining(m)))
  }else if(['drawing','sealed','live'].includes(m.phase)){
    const live=m.phase==='live',drawing=m.phase==='drawing'
    const elapsed=live?chart.elapsed():0
    const n=drawing?remaining(m):live?clampTime(20000-elapsed):0
    const complete=m.actual?.length===6
    if(live&&(n===0||complete)){
      text('clockLabel','Final')
      text('clockValue','+20s')
      $('roundClock').classList.toggle('pending',!complete)
      if(!verifyingSince)text('hint',complete?'Verifying scores…':'Verifying final checkpoint…')
    }else{
      text('clockValue',drawing||live?countdown(n):'—')
    }
    $('roundClock').classList.toggle('urgent',drawing&&n<=10)
    if(drawing&&!n){button('seal').disabled=true;button('erase').disabled=true;chart.locked=true}
    const quote=feed.quote,p=quote?.price
    if(live){
      // The lock receipt can arrive well before T0. Switch the header on
      // the cursor's first moving frame, independently of price delivery.
      text('matchTitle',elapsed>0?'Live market':'Starting…')
      show('roundClock',elapsed>0)
      show('priceWait',chart.waitingForPrice)
      if(!complete&&elapsed>0&&feed.needsQuote&&(!quote||feed.now()-quote.time>650))void fallbackQuote()
      const move=p&&m.actual?.[0]?bps(p,m.actual[0]):0
      text('leadNote',Math.abs(move)>VIEW?deltaText(move)+' bps · '+(move>0?'Above':'Below')+' chart':'')
    }
    if($('solPrice')){
      $('solPrice').classList.toggle('delayed',!p)
      text('solPrice',p?'$'+usdText(p,6):m.actual?.length?'Price delayed':'Connecting…')
    }
  }
}
const clampTime=(ms:number)=>Math.min(20,Math.max(0,Math.ceil(ms/1000)))
async function seal(){
  const m=match
  if(m?.phase!=='drawing'||!remaining(m)||m.mine||submitting||chart.draft.length!==20)return
  submitting=chart.locked=true
  drawControls()
  try{
    const offsets=chart.draft.slice()
    const {signature}=await signer.sign(await predictionBytes(m.scope,m.seat,offsets))
    pending={offsets,signature}
    action='lock'
    sound.lock()
    void sync()
  }catch{
    chart.locked=submitting=false
    drawControls()
    toast('Couldn’t sign. Check your Device Wallet.')
  }
}
// Sign a fresh state read for recovery. Never replay a lock or let a
// stale result replace a different room, account binding or lock receipt.
async function witness(m:Match){
  const body={action:'state',id,wallet:signer.address,at:Math.round(now())}
  const {signature:proof}=await signer.sign(accessBytes(body))
  const res=await fetch('/api/duel',{method:'POST',headers:{'Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify({...body,proof,witness:true}),signal:AbortSignal.timeout(3600)})
  if(!res.ok)throw Error('Room unavailable')
  const view:Match=await res.json()
  checkView(view,id,signer.address,m)
  if(view.phase!=='result'||view.result?.receipts.lock!==m.result?.receipts.lock||
    !view.witness||JSON.stringify(view.result?.slots)!==JSON.stringify(m.result?.slots))throw Error('Missing receipt')
  return view.witness
}
function checking(message:string){
  if(match?.phase==='live'&&!$('match').hidden)text('hint',message)
  else lobby(message,'','')
}
function acceptLive(m:Match){
  const prev=match
  if(prev?.phase==='live'&&m.actual!.length>prev.actual!.length)
    performance.mark('duel-accepted-'+(m.actual!.length-1))
  match=m
  if(prev?.phase!=='live'||document.body.dataset.phase!=='live'||m.actual!.length!==prev.actual!.length)
    render(m,prev)
}
function nextLive(m:Match){
  // Reach the server before the next observation. After the fifth one
  // the full result is a separate, independently verified read.
  const count=m.actual!.length
  if(count===6)return finalRead?1:100
  const left=count?count*4000-chart.elapsed():m.t0!*1000-feed.now()
  return left<=0?110:Math.max(80,left-680)
}
// A healthy socket needs only the scheduled state reads. If it stalls,
// fetch a display quote independently, even during a held checkpoint read.
// Never apply a state transition or accept a checkpoint from this path.
let fetchingQuote=false,nextQuote=0
async function fallbackQuote(){
  if(document.hidden||fetchingQuote||performance.now()<nextQuote)return
  fetchingQuote=true
  nextQuote=performance.now()+1600
  try{
    const response=await roomRead('state')
    if(!response.ok)return
    const view:Match=await response.json()
    if(match?.phase!=='live'||view.phase!=='live'||!view.quote)return
    checkView(view,id,signer.address,match)
    feed.observe(view.quote)
    nextQuote=performance.now()+650
  }catch{ /* The direct feed and the paired read continue independently. */ }
  finally{fetchingQuote=false}
}
async function roomRead(op:typeof action|'receipts',after?:number){
  const body={action:op,id,wallet:signer.address,at:Math.round(now())}
  const {signature:proof}=await signer.sign(accessBytes(body))
  return fetch('/api/duel',{method:'POST',headers:{'Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify({...body,proof,invite:!match,lock:op==='lock'?pending:undefined,
      after,quote:op==='state'&&feedStarted&&match?.phase!=='result'&&after!==6&&feed.needsQuote||undefined}),
    signal:AbortSignal.timeout(op==='receipts'?16_000:6500)})
}
// Use the original server deadline even on reload, clock correction or
// transport failure. A manual check never opens another polling window.
function scheduleReceipts(m:Match){
  if(m.receiptsVerified)return
  const deadline=m.receiptDeadline??0,left=deadline-now()
  if(left>0){
    timer=window.setTimeout(()=>{
      if(now()>=deadline)scheduleReceipts(m)
      else void refreshReceipts(m,false)
    },Math.min(2500,left))
    return
  }
  $('breakdown').dataset.recovery=''
  show('shareDuel',false)
  show('retryReceipts',true)
  button('retryReceipts').onclick=()=>void refreshReceipts(m,true)
}
async function refreshReceipts(m:Match,manual:boolean){
  const retry=button('retryReceipts')
  if(manual){
    retry.disabled=true
    text('retryLabel','Checking…')
  }
  try{
    const res=await roomRead(manual?'receipts':'state')
    const fresh:Match=await res.json()
    if(!res.ok){
      if(Number.isFinite(fresh.now))skew=fresh.now-Date.now()
      return
    }
    if(fresh.phase!=='result'||match!==m)return
    checkView(fresh,id,signer.address,m)
    const before=m.result!,after=fresh.result!
    if(after.receipts.lock!==before.receipts.lock||
      JSON.stringify(after.receipts.samples)!==JSON.stringify(before.receipts.samples)||
      JSON.stringify(after.slots)!==JSON.stringify(before.slots))return
    if(before.receipts.commits&&JSON.stringify(before.receipts.commits)!==JSON.stringify(after.receipts.commits))return
    if(!completeReceipts(after.receipts)){
      // Commit links can arrive before the two devnet snapshots.
      if(!before.receipts.commits&&receiptPair(after.receipts.commits)){
        before.receipts.commits=after.receipts.commits
        refreshProof()
      }
      return
    }
    await verifyResult(fresh,()=>witness(fresh))
    if(!fresh.receiptsVerified||match!==m)return
    before.receipts=after.receipts
    m.receiptsVerified=true
    m.relayedProof=fresh.relayedProof
    refreshProof()
    refreshShare()
    show('retryReceipts',false)
    show('shareDuel',true)
  }catch{ /* Keep the verified score visible and sharing locked. */ }
  finally{
    if(manual){
      text('retryLabel','Retry')
      retry.disabled=false
    }else if(match===m)scheduleReceipts(m)
  }
}
async function sync(){
  clearTimeout(timer)
  const serial=++request,op=action
  let next=0
  try{
    const started=Date.now()
    const after=op==='state'&&match?.phase==='live'?match.actual!.length:undefined
    const ahead=after===6?finalRead:undefined
    if(ahead)finalRead=undefined
    const response=await ahead??await roomRead(op,after)
    const data=await response.json()
    if(serial!==request)return
    // A held request is not a clock measurement.
    if((after===undefined||data.error==='clock')&&Number.isFinite(data.now))skew=data.now-(Date.now()+started)/2
    if(!response.ok){
      if(data.error==='capacity')return recovery('No free pairs','All sponsored duel slots are in use. Solo has a separate pool.',false)
      if(data.error==='busy')return recovery('Invite limit reached','Wait for an open invitation to expire, then try again.',false)
      if(data.error==='clock'){next=50;return}
      if(data.error==='locked'||data.error==='closed'){action='state';next=50;return}
      if(data.error==='prediction'||data.error==='identity'||data.error==='denied'){
        return recovery('Couldn’t verify your wallet','Reopen the link with the browser you joined from.')
      }
      throw Error('Connection interrupted')
    }
    const m:Match=data
    try{
      // The durable ledger can still be writing the observed pair.
      if(match&&m.phase==='live'&&after!==undefined&&Array.isArray(m.actual)&&m.actual.length<after){
        const n=m.actual.length
        checkView(m,id,signer.address,{...match,actual:match.actual!.slice(0,n),published:match.published!.slice(0,n)})
        next=120
        return
      }
      if(m.phase==='capacity'){
        if(match&&!['invite','waiting','capacity'].includes(match.phase))throw Error('Unexpected room change')
      }else checkView(m,id,signer.address,match)
      if(m.phase==='result'){
        verifyingSince||=Date.now()
        checking('Verifying scores…')
        await verifyResult(m,()=>{
          if(serial!==request)throw Error('Superseded')
          checking('Verifying through the relay…')
          return witness(m)
        })
        if(serial!==request)return
        if(match?.phase==='live'&&match.actual!.length<6&&!document.hidden&&document.body.dataset.phase==='live'){
          // If the final result overtook the last live update, give that
          // observation a paint from the independently checked result.
          const {actual,published}=m.result!.records[0]
          acceptLive({...match,actual,published})
          await new Promise<void>(ok=>{
            const timeout=setTimeout(ok,65)
            requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timeout);ok()}))
          })
          if(serial!==request)return
        }
      }
      verifyingSince=0
    }catch{
      if(serial!==request)return
      verifyingSince||=Date.now()
      if(Date.now()-verifyingSince<6500){
        checking('Waiting for matching records. Retrying…')
        next=950
        return
      }
      document.body.dataset.phase='stopped'
      lobby('Proof unavailable','This browser couldn’t confirm the shared record. Check again to restore the same duel.',
        '<button class="primary" id="checkAgain">Check again</button><a class="secondary" href="/">Play solo</a>')
      $('checkAgain').onclick=()=>{
        verifyingSince=0
        action='state'
        checking('Rechecking this room…')
        void sync()
      }
      return
    }
    if(op==='create'&&m.phase==='waiting')history.replaceState(null,'',invite)
    action='state'
    if(m.mine||m.phase!=='drawing'){pending=undefined;submitting=false}
    const prev=match
    if(m.quote)feed.observe(m.quote)
    lastSync=Date.now()
    if(m.phase==='live'){
      acceptLive(m)
      next=nextLive(m)
      return
    }
    match=m
    if(m.phase==='waiting'&&prev?.phase==='waiting')m.guest??=prev.guest
    if(document.body.dataset.phase!==m.phase||m.phase!==prev?.phase||m.locked?.join()!==prev?.locked?.join()||m.actual?.length!==prev?.actual?.length)render(m,prev)
    if(m.phase==='result')scheduleReceipts(m)
    else if(['expired','full','void','capacity'].includes(m.phase))next=0
    else next=m.phase==='sealed'?260:m.phase==='waiting'?1000:720
  }catch{
    if(serial!==request)return
    if(!match)lobby('Reconnecting…','Checking your Device Wallet and room.','<button class="secondary" id="retryRoom">Retry now</button>')
    if($('retryRoom'))$('retryRoom').onclick=()=>void sync()
    if(match&&Date.now()-lastSync>2600)toast('Reconnecting to your duel…')
    next=1300
  }finally{
    if(serial===request&&next)timer=window.setTimeout(sync,next)
  }
}
async function start(){
  if(!/^[a-f0-9]{32}$/.test(id))return recovery('Invalid invitation','Check the link or create a new duel.')
  const wallet=await deviceWallet().catch(()=>undefined)
  if(!wallet?.device||wallet.temporary)return recovery('Device storage unavailable','Allow site storage so this browser can restore your locked line.',false)
  signer=wallet
  window.setInterval(clock,160)
  const resume=()=>{if(!document.hidden&&match&&!['result','expired','void','full','capacity'].includes(match.phase))void sync()}
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('online',resume)
  window.addEventListener('pageshow',e=>{if(e.persisted)resume()})
  await sync()
}
window.addEventListener('hashchange',()=>location.reload())
void start()
