import {Chart,bps,type Phase} from './chart'
import {LiveFeed} from './feed'
import {deviceWallet,connect,installed,rememberProvider,providerName,preferredProvider,onRegistration,reconnect,type Signer} from './wallet'
import {Player,scan,slotById,type Game} from './play'
import {icon,providers,walletMark} from './marks'
import {Sounds} from './sound'
import {PROGRAM,explorer,pubkey,check,programFor,supportsMessages} from '../shared/protocol.mjs'
import {trajectory,T0_FORMULA} from '../shared/scoring.mjs'
import {bpsText,deltaText,rawUSD,usdText} from '../shared/display.mjs'
import {MARKETS,market} from '../shared/markets.mjs'
import {badge,tokenURL} from './market-icons'
import {Board} from './board'
import {shareCard,appURL,proofURL} from './card'
import {copyImage} from './clipboard'
import {Tracker,liveDock} from './tracker'
import {guideHTML,mountGuide} from './guide'

const $=(id:string)=>document.getElementById(id)!
const text=(id:string,val:string)=>{const el=$(id);if(el&&el.textContent!==val)el.textContent=val}
const on=(id:string,f:()=>unknown)=>{const el=$(id);if(el)el.onclick=()=>{void Promise.resolve().then(f).catch(fail)}}
const button=(id:string,inner:string,style='secondary')=>'<button id="'+id+'" class="'+style+'">'+inner+'</button>'
const short=(v:string,n=4)=>v.slice(0,n)+'…'+v.slice(-n)
const score=(r:Game['record'])=>r.score===65535?'—':(r.score/100).toFixed(2)+'%'
const time=(unix:number)=>new Date(unix*1000).toISOString().slice(11,19)
const serial=(id:number)=>'#'+String(id).padStart(4,'0')
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const link=(url:string,label:string)=>'<a target="_blank" rel="noopener noreferrer" href="'+escape(url)+'">'+label+icon('link',14)+'</a>'
const sounds=new Sounds($('sound'))
const feed=new LiveFeed()
const sheet=$('sheet') as HTMLDialogElement
const info=$('walletInfo')
const content=$('content')
const chart=new Chart($('chart') as HTMLCanvasElement,feed,phase=>{if(phase!==current)render(phase)})
const player=new Player(feed,update,()=>render('unknown'))
let owner:Signer,guest:Signer
let connectionAttempt=0
let current:Phase='idle',busy=false,activeSheet='',waiting=false,tipTimer=0,walletErrorTimer=0
let lockNotice=''
let walletScroll=0
let unwatch:(()=>void)|undefined
let disposePanel:(()=>void)|undefined
let refreshShare:(()=>void)|undefined
const firstLoad=performance.now()
let prevOwner='',bound:Game|undefined
let tracker:Tracker|undefined
let finishAt=0
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const toChart=()=>window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'})
const board=new Board(()=>owner?.address,({slot,record})=>{
  if(activeSheet||waiting||busy)return
  player.inspect(slot,record)
  $('home').focus({preventScroll:true})
  toChart()
})
$('refreshBoard').innerHTML=icon('again',15)
$('prevPage').innerHTML=icon('back',15)
$('nextPage').innerHTML=icon('right',15)
$('markets').innerHTML=MARKETS.map(m=>'<button data-market="'+m.ticker+'" aria-label="'+m.ticker+'/USD">'+badge(m.id)+'</button>').join('')
function selectMarket(id:number){
  if(feed.asset.id===id&&document.body.dataset.asset)return
  chart.clear(false,current==='idle')
  feed.select(id)
  const {ticker}=feed.asset
  document.body.dataset.asset=ticker
  $('markets').style.setProperty('--selected',String(MARKETS.indexOf(feed.asset)))
  $('instrument').innerHTML='<span class="sol"><img width="24" height="24" alt="" src="'+tokenURL(id)+'"></span><strong>'+ticker+'<span>/USD</span></strong>'
  $('surface').setAttribute('aria-label',ticker+'/USD trajectory')
  document.title='TRACE · '+ticker+'/USD'
  for(const el of $('markets').querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.market===ticker))
}
function chooseMarket(id:number){
  if(current!=='idle'||feed.asset.id===id)return
  selectMarket(id)
  liveText()
  chart.draw(performance.now())
}
const marketButtons=MARKETS.map(m=>{
  const el=$('markets').querySelector<HTMLButtonElement>('[data-market="'+m.ticker+'"]')!
  el.onclick=()=>chooseMarket(m.id)
  return {el,m}
})
const livePrompt='Drag right from <b>NOW</b> to trace your 20s call'
const oraclePause='<div id="oraclePause" class="prompt" hidden><span id="oracleMessage" role="status"></span>'+
  '<button id="oracleRetry">'+icon('again',14)+'Retry</button></div>'
const shownGame=()=>current==='VIEWING_RELIC'?player.selectedRelic:player.game
function message(s:string){
  clearTimeout(tipTimer)
  text('toast',s)
  $('toast').hidden=false
  tipTimer=window.setTimeout(()=>$('toast').hidden=true,3800)
}
function clearWalletError(){
  clearTimeout(walletErrorTimer)
  $('modalError')?.remove()
}
function fail(error:any){
  const msg=/reject|cancel|denied/i.test(error?.message)?'Request cancelled.':String(error?.message||'Please try again.').slice(0,125)
  if(activeSheet&&sheet.open){
    if(!$('modalError')){
      const error='<p id="modalError" role="alert" class="error"></p>'
      const target=$('addressFeedback')??$('walletFeedback')??$('content')
      target.insertAdjacentHTML('beforeend',error)
    }
    text('modalError',msg)
    if(activeSheet==='wallet'){
      clearTimeout(walletErrorTimer)
      walletErrorTimer=window.setTimeout(clearWalletError,3000)
    }
  }else message(msg)
}
// A copy confirmation belongs to one open panel. Late clipboard replies
// cannot update another wallet, a reopened sheet, or a detached button.
function copyFeedback(button:HTMLElement,size=14,afterReset?:()=>void){
  let timer=0
  const label=button.innerHTML,name=button.getAttribute('aria-label')
  button.setAttribute('aria-live','polite')
  const reset=()=>{
    clearTimeout(timer)
    button.removeAttribute('data-copied')
    if(name)button.setAttribute('aria-label',name)
    button.innerHTML=label
    afterReset?.()
  }
  const show=(copied=true,manual='Select TX')=>{
    clearTimeout(timer)
    button.toggleAttribute('data-copied',copied)
    if(name)button.setAttribute('aria-label',copied?'Copied':name)
    button.innerHTML=copied?icon('check',size)+'Copied':manual
    timer=window.setTimeout(reset,2000)
  }
  return {reset,show}
}
function dispose(){
  disposePanel?.()
  disposePanel=undefined
}
function modal(kind:string,title:string,html:string){
  dispose()
  clearTimeout(tipTimer)
  $('toast').hidden=true
  if(!sheet.isConnected)$('modalRoot').append(sheet)
  const change=activeSheet!==kind
  activeSheet=kind
  sheet.removeAttribute('data-selecting')
  sheet.dataset.panel=kind
  delete content.dataset.step
  text('modalTitle',title)
  content.innerHTML=html
  if(!sheet.open){
    // WebKit can leave pointer focus on the body. Give native dialog
    // restoration the same target as a keyboard activation.
    if(document.activeElement===document.body)$(kind)?.focus({preventScroll:true})
    sheet.showModal()
    // Establish the starting state in the top layer before transitioning.
    // In particular, proof updates must never restart the entrance.
    sheet.getBoundingClientRect()
  }else if(change)$('modalTitle').focus({preventScroll:true})
  if(change)sheet.scrollTop=0
  sheet.classList.add('shown')
}
function walletInfo(open:boolean){
  if(activeSheet!=='wallet')return
  if(open){
    if(!info.isConnected)sheet.append(info)
    walletScroll=sheet.scrollTop
    sheet.scrollTop=0
    text('infoTitle',owner.name)
    text('storageInfo',owner.temporary?'Storage is unavailable. This temporary wallet only lasts until you close this page.':
      'Stored locally in your browser so you can play immediately with zero setup.')
  }
  $('walletHelp').setAttribute('aria-expanded',String(open))
  sheet.setAttribute('aria-labelledby',open?'infoTitle':'modalTitle')
  info.inert=!open
  $('sheetBody').inert=open
  if(open)info.scrollTop=0
  else {
    sheet.scrollTop=walletScroll
    const finish=()=>{if(info.inert)info.remove()}
    const animations=info.getAnimations()
    if(animations.length)void Promise.allSettled(animations.map(a=>a.finished)).then(finish)
    else finish()
  }
  $(open?'infoTitle':'walletHelp').focus({preventScroll:true})
}
function close(selecting=false){
  if(waiting||!sheet.open||!activeSheet)return
  if(!info.inert){walletInfo(false);return}
  dispose()
  if(activeSheet==='wallet')clearWalletError()
  sheet.toggleAttribute('data-selecting',selecting)
  activeSheet=''
  sheet.classList.remove('shown')
  // Keep the focus trap and backdrop until the exit actually finishes. A
  // quick dismissal reverses the live transition at its current position.
  const finish=()=>{
    if(activeSheet||!sheet.open)return
    sheet.close()
    sheet.remove()
    info.remove()
    content.replaceChildren()
  }
  const transitions=sheet.getAnimations()
  if(transitions.length)void Promise.allSettled(transitions.map(a=>a.finished)).then(finish)
  else finish()
}
$('close').innerHTML=icon('x')
$('infoClose').innerHTML=icon('x')
const infoIcons=['wallet','verify','ticket'] as const
document.querySelectorAll('.info-block').forEach((el,i)=>el.insertAdjacentHTML('afterbegin',icon(infoIcons[i])))
on('infoClose',()=>walletInfo(false))
on('close',close)
sheet.addEventListener('cancel',e=>{e.preventDefault();close()})
sheet.addEventListener('keydown',e=>{
  // The info sheet has a single control. Some WebKit configurations skip
  // buttons during sequential navigation and put focus on the outer dialog.
  if(e.key==='Tab'&&!info.inert){
    e.preventDefault()
    $('infoClose').focus({preventScroll:true})
  }
})
sheet.addEventListener('click',e=>{if(!activeSheet){e.stopPropagation();e.preventDefault()}},true)
sheet.addEventListener('click',e=>{if(e.target===sheet)close()})
// Retain the native focus/transition behavior, but mount sheets only on demand.
info.remove()
sheet.remove()
function reset(dissolve=false){
  $('toast').hidden=true
  close()
  bound=undefined;player.reset();chart.clear(dissolve)
  prevOwner='';finishAt=0
  // Restore input and paint the warm market in this very event. The old
  // round's commit, receipts and standings can settle independently.
  render('idle')
  chart.draw(performance.now())
  if(location.search||location.hash)history.replaceState(null,'',location.pathname)
  try{sessionStorage.removeItem('pending')}catch{}
  player.prepare()
}
$('boardLink').addEventListener('click',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return
  e.preventDefault()
  $('boardHeading').focus({preventScroll:true})
  $('leaderboard').scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'})
})
on('home',()=>{
  if(['VIEWING_RELIC','result','void'].includes(current)||(current==='unknown'&&!bound)){
    reset()
    if(!reduced.matches)$('game').animate([{opacity:.74},{opacity:1}],{duration:165,easing:'ease-out'})
  }
  toChart()
})
function walletLabel(){
  const local=owner?.device!==false
  $('wallet').innerHTML=local?'<span>Wallet</span>':'<span>'+short(owner.address,3)+'</span>'+icon('down',13)
  if(owner)$('wallet').dataset.address=owner.address
}
function selectWallet(next:Signer,manual=true){
  ++connectionAttempt
  unwatch?.()
  owner=next
  if(manual)rememberProvider(next)
  unwatch=next.device?undefined:next.watch(()=>{
    if(owner!==next)return
    selectWallet(guest,false)
    message('Wallet account changed. Reconnect to use it.')
  })
  walletLabel()
  close()
  render(current)
  board.render()
}
async function restoreWallet(){
  const allowed=()=>!activeSheet&&!busy&&!['live','locking','unknown'].includes(current)
  if(!guest||!preferredProvider()||owner?.device===false||!allowed())return
  const attempt=++connectionAttempt
  const next=await reconnect()
  if(next&&attempt===connectionAttempt&&allowed())selectWallet(next,false)
}
function render(phase:Phase){
  const changed=phase!==current
  if(phase!=='ready')lockNotice=''
  current=phase;chart.phase=phase
  tracker=undefined
  document.body.toggleAttribute('data-reveal',changed&&phase==='result')
  document.body.dataset.state=phase
  const ticket=phase==='result'||phase==='VIEWING_RELIC'
  document.body.toggleAttribute('data-ticket',ticket)
  const g=shownGame(),r=g?.record
  $('chart').setAttribute('role',ticket?'img':'application')
  $('chart').tabIndex=ticket?-1:0
  $('chart').setAttribute('aria-label',ticket?'RELIC '+serial(g!.slot.id)+' · '+score(r!)+' · '+r!.grade:'Trace from NOW to +20s. Arrow keys move four seconds at a time.')
  const verified=ticket&&r?.status==='SCORED'&&r.accepted===6&&!g?.confirming
  const proofLabel=verified?'Verified on MagicBlock ER':r||phase==='locking'?'Round proof':'MagicBlock ER'
  $('proof').innerHTML=icon('verify',15)+'<span>'+proofLabel+'</span>'+icon('caret',13)
  $('ticketHead').innerHTML=''
  const ticker=feed.asset.ticker
  text('actualLabel',ticket||phase==='void'?ticker:'Live '+ticker)
  for(const el of $('markets').querySelectorAll('button'))el.disabled=phase!=='idle'
  board.enable(!['locking','live','opening','unknown'].includes(phase))
  document.body.dataset.grade=r?.grade||''
  const frozen=phase==='drawing'||phase==='ready'||phase==='locking'
  $('duration').innerHTML=phase==='live'?'<i aria-hidden="true"></i><span id="timerLabel">TRACKING</span>':
    icon(frozen?'lock':'clock',15)+'<span id="timerLabel">'+(frozen?'Scale locked':'20s')+'</span>'
  const actions=(s:string)=>'<div class="actions">'+s+'</div>'
  const main=(id:string,s:string)=>button(id,s,'primary')
  const replay=main('again',icon('again')+'Play again')
  const clear=button('clear',icon('undo',17)+'Clear')
  $('wallet').toggleAttribute('disabled',phase==='locking'||phase==='opening')
  let dock=''
  switch(phase){
    case 'opening':
      dock='<p id="tip" role="status">Opening Relic…</p>'
      break
    case 'idle':
      dock='<div id="drawPrompt" class="prompt">'+icon('pencil',18)+'<p id="tip">'+livePrompt+'</p></div>'+oraclePause
      break
    case 'drawing':
      dock='<p id="tip">Keep drawing to +20s</p>'+oraclePause+actions(clear+main('lock',icon('lock')+'Lock on ER'))
      break
    case 'ready':
      dock='<p id="tip" role="status"></p>'+oraclePause+actions(clear+main('lock',icon('lock')+'Lock on ER'))
      break
    case 'locking':
      dock='<p>'+(owner.device||owner.hasSession(feed.now())?'Storing your prediction on MagicBlock':'Approve the session in your wallet')+'</p>'+
        actions(main('pending',icon('lock')+'Locking line…'))
      break
    case 'live':
      dock=liveDock
      break
    case 'VIEWING_RELIC':
    case 'result': {
      const owned=owner?.address===r!.owner
      const milestone=phase==='result'&&owned&&g!.observed&&r!.creator===owner.address?board.milestone(r!):''
      const sent=g!.sent
      const transfer=owned?button('transfer',icon('send',17)+'Transfer'):
        sent&&sent.from===owner?.address&&sent.sequence===r!.transfers?
        '<a class="secondary" id="transferred" target="_blank" rel="noopener noreferrer" href="'+escape(explorer(sent.signature))+'">'+icon('check',15)+'Transferred'+icon('link',13)+'</a>':''
      const holder=owned?'':'<span class="owner-pill">Owner '+short(r!.owner,3)+'</span>'
      const date=new Date(r!.t0*1000)
      const day=date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'})
      $('ticketHead').innerHTML='<div class="ticket-id"><span>'+icon('ticket',16)+'RELIC '+serial(g!.slot.id)+'</span>'+badge(r!.assetId)+
        '<code>'+day+' · '+time(r!.t0)+' UTC</code>'+holder+'</div>'+
        '<div class="result-mark"><span id="resultScore" data-rank="'+r!.grade+'" data-verified="'+score(r!)+'">'+score(r!)+'</span><span class="result-unit">Accuracy</span></div>'+
        '<div class="stamps"><span id="milestone" role="status"'+(milestone?'':' hidden')+'>'+milestone+'</span><div id="grade"><div>'+r!.grade+'</div></div></div>'
      dock=actions(transfer+button('share',icon('share',17)+'Share')+(phase==='VIEWING_RELIC'||!transfer?main('again',icon('back',17)+'Live chart'):replay))
      break
    }
    case 'void':
      dock='<p class="voidtitle">'+icon('warn',17)+'Round voided · '+escape(r!.reason)+'</p>'+actions(replay)
      break
    case 'unknown':
      dock=g?'<strong>Waiting for ER confirmation</strong><p>Connection interrupted. No local score.</p>'+actions(button('retry','Check round')+replay):
        '<p>Couldn’t load this Relic from ER.</p>'+actions(button('retry','Retry')+main('again',icon('back',17)+'Live chart'))
  }
  $('dock').innerHTML=dock
  if(phase==='live'&&r){
    tracker=new Tracker(sounds)
    const ms=performance.now()
    tracker.paint(r,chart.roundNow(ms),ms)
  }
  $('pending')?.toggleAttribute('disabled',true)
  if(phase==='drawing')$('lock').toggleAttribute('disabled',true)
  const again=$('again')
  if(again)again.onclick=()=>reset()
  on('clear',()=>reset(true));on('retry',()=>g?player.open(g.slot):location.reload())
  on('oracleRetry',()=>{
    const retry=$('oracleRetry') as HTMLButtonElement
    retry.disabled=true
    feed.reconnect()
    window.setTimeout(()=>retry.disabled=false,1200)
  })
  on('lock',lock);on('transfer',()=>transferForm());on('share',share)
  liveText()
}
async function lock(){
  if(current!=='ready'||busy||!owner)return
  if(!feed.canLock)return message('Waiting for a fresh '+feed.asset.ticker+' price.')
  $('toast').hidden=true
  ++connectionAttempt
  busy=true
  void feed.poll()
  sounds.lock()
  render('locking')
  try {await player.lock(owner,chart.center,chart.stroke)}
  catch(e){
    void feed.resume()
    if((e as Error)?.name==='TimeoutError')lockNotice='Line preserved. Try locking again.'
    render('ready')
    if(!lockNotice)fail(e)
  }finally{busy=false}
}
function update(g:Game){
  if(g!==player.game)return
  const r=g.record
  if(g.observed)board.timings(r.id,g.observed)
  if(feed.asset.id!==r.assetId)selectMarket(r.assetId)
  // Start the full standings read at +16s, before the result or Share
  // can be revealed. The scored record is merged synchronously below.
  if(g.observed&&r.status==='LOCKED'&&r.accepted===5)void board.refresh()
  const phase:Phase=r.status==='VOID'?'void':r.status==='SCORED'?(g===player.selectedRelic?'VIEWING_RELIC':'result'):'live'
  // Briefly show the fifth *confirmed* segment before changing the dock.
  // Game state, receipt availability and the 20s deadline stay on ER time.
  if(phase==='result'&&current==='live'&&bound===g){
    const ms=performance.now()
    if(!finishAt)finishAt=ms+(reduced.matches?0:140)
    if(g.confirming||ms<finishAt){
      chart.load(r)
      if(activeSheet==='proof')drawProof()
      return
    }
  }
  if(g.confirming)return
  finishAt=0
  if(r.status==='SCORED')remember(g)
  if(r.status==='SCORED'||r.status==='VOID')board.observe(g)
  const first=current!==phase||bound!==g
  bound=g
  chart.load(r,phase==='VIEWING_RELIC')
  if(first||r.owner!==prevOwner)render(phase)
  prevOwner=r.owner
  if(first){
    history.replaceState(null,'','?relic='+g.slot.id)
    if(phase==='VIEWING_RELIC')chart.draw(performance.now())
  }
  if(first&&phase==='result'){
    sounds.result(r.grade)
    if(!reduced.matches)navigator.vibrate?.(15)
    if(r.creator===owner?.address)void player.commit().catch(()=>{})
    player.prepare()
  }
  if(activeSheet==='proof')drawProof()
  if(activeSheet==='share')refreshShare?.()
  liveText()
}
function liveText(){
  const q=feed.quote,r=shownGame()?.record
  const fresh=feed.fresh,online=$('network')
  online.classList.toggle('online',fresh)
  const starting=performance.now()-firstLoad<4200
  const loading=!q&&starting
  if(activeSheet==='proof')text('recentER',recentER())
  const status=fresh?'LIVE':loading?'SYNCING':'PAUSED'
  const label='Devnet · '+feed.asset.ticker+'/USD · '+status
  if(online.getAttribute('aria-label')!==label){
    online.dataset.status=status
    online.setAttribute('aria-label',label)
  }
  if(online.dataset.transport!==feed.transport)online.dataset.transport=feed.transport
  for(const {el,m} of marketButtons){
    const paused=!starting&&!feed.freshFor(m.id)
    if(el.hasAttribute('data-paused')===paused)continue
    el.toggleAttribute('data-paused',paused)
    el.title=paused?m.ticker+'/USD oracle paused':''
    el.setAttribute('aria-label',m.ticker+'/USD'+(paused?', oracle paused':''))
  }
  const finished=['result','VIEWING_RELIC','void'].includes(current)
  if(finished&&r){
    const price=r.actual[r.accepted-1]||r.lockPrice
    text('quoteText','$'+usdText(price,r.assetId))
    text('delta','')
    text('timerLabel',time(r.t0)+' UTC')
  }else{
    if(q&&fresh){
      text('quoteText','$'+usdText(q.price,feed.asset.id))
      const ago=feed.history.find(t=>t.time>=q.time-20000)
      const change=Math.round(bps(q.price,ago?.price||q.price)*10)/1000
      const delta=$('delta')
      delta.dataset.direction=!change?'even':change>0?'up':'down'
      text('delta',(change===0?'':change>0?'+':'−')+Math.abs(change).toFixed(3)+'%')
      delta.title=feed.asset.ticker+' movement over the displayed history'
    }else{
      text('quoteText','$—.————')
      text('delta','')
      $('delta').title=''
    }
  }
  if(current==='idle'||current==='drawing'||current==='ready'){
    const paused=!fresh&&!loading
    $('oraclePause').hidden=!paused
    $(current==='idle'?'drawPrompt':'tip').hidden=paused
    if(paused)text('oracleMessage',current==='idle'?'Oracle paused · '+feed.asset.ticker+'/USD':'Oracle paused. Line preserved.')
    text('actualLabel',fresh?'Live '+feed.asset.ticker:feed.asset.ticker+(paused?' paused':''))
  }
  if(current==='drawing')text('tip',chart.progress<20?'Keep drawing to +20s':
    chart.frozen?'Release to lock your line':'Waiting for the first live price.')
  if(current==='ready'){
    ($('lock') as HTMLButtonElement).disabled=!fresh||!owner
    text('tip',lockNotice)
  }
  document.body.toggleAttribute('data-ready',fresh&&!!owner)
  if(current==='live'&&r){
    const elapsed=chart.roundNow(performance.now())/1000-r.t0
    text('timerLabel',elapsed<0?'Starts in '+Math.ceil(-elapsed)+'s':elapsed>=20?'VERIFYING':fresh?'TRACKING':'Feed delayed')
  }
}
function copyRow(key:string,title:string,value:string){
  return '<div class="copy-row"><div><span class="hint">'+title+'</span><code class="copy-value" id="value'+key+'">'+value+
    '</code></div><button class="secondary" id="copy'+key+'" aria-label="Copy '+title+'" title="Copy '+title+'">'+icon('copy',14)+'Copy</button></div>'
}
function receiptLink(label:string,signature:string){
  if(!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature))return ''
  return '<div class="tx-row">'+link(explorer(signature),'<span>'+label+' <code>'+short(signature,5)+'</code></span>')+
    '<button class="copy-tx" data-signature="'+signature+'" aria-live="polite">'+icon('copy',14)+'Copy TX</button></div>'
}
// Proof addresses and both kinds of transaction receipt use the originating
// button for feedback. Never route a clipboard result through message().
content.addEventListener('click',async e=>{
  const btn=(e.target as Element).closest<HTMLButtonElement>('.copy-tx,.copy-row button')
  if(!btn||btn.disabled)return
  const address=()=>btn.closest('.copy-row')?.querySelector('.copy-value')
  const value=btn.dataset.signature??address()?.textContent
  if(!value)return
  const feedback=copyFeedback(btn,14,()=>btn.disabled=false)
  const panel=activeSheet
  const isCurrent=()=>panel===activeSheet&&btn.isConnected
  btn.disabled=true
  let copied=false
  try{await navigator.clipboard.writeText(value);copied=true}catch{
    if(!isCurrent())return
    const currentAddress=address()
    if(currentAddress){
      const range=document.createRange()
      range.selectNodeContents(currentAddress)
      const selection=window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      feedback.show(false,'Select')
      return
    }
    content.querySelector('.manual-tx')?.remove()
    const field=document.createElement('textarea')
    field.value=value
    field.className='hash manual-tx'
    field.readOnly=true
    btn.parentElement!.after(field)
    field.select()
    try{copied=document.execCommand('copy')}catch{}
    if(copied)field.remove()
    else field.focus({preventScroll:true})
  }
  if(!isCurrent())return
  // Both proof and transfer receipts acknowledge the tap in this same
  // button. Keep the selected manual field available if copy was blocked.
  feedback.show(copied)
})
let lastProof=''
function recentER(){
  const {ms,count}=board.telemetry
  return ms?Math.round(ms)+' ms median · last '+count:'Awaiting timings'
}
function drawProof(){
  const game=shownGame(),r=game?.record
  const program=game?programFor(game.slot.address):PROGRAM
  const asset=r?market(r.assetId):feed.asset
  const timing=(i:number)=>game?.observed?.[i]||r?.roundMs[i]
  const ms=(n?:number)=>n?n+' ms':''
  const transferMs=game?.sent?.ms||(r?.transfers?r.transferMs[(r.transfers-1)%8]:0)
  const scored=r&&trajectory(r)
  const relative=!r||r.formula===T0_FORMULA
  const at=(i:number)=>i?'+'+i*4+'s':'T0'
  const raw=r&&scored?'<details id="rawRound"><summary>Raw round data</summary>'+
    '<div class="row"><span>T0 · Unix</span><code>'+r.t0+'</code></div>'+
    '<div class="row"><span>Lock · USD</span><code>'+rawUSD(r.lockPrice)+'</code></div>'+
    '<div class="row"><span>Lock · publish ts</span><code>'+r.lockPublish+'</code></div>'+
    [0,1,2,3,4,5].map(i=>{
      const prediction=scored.predictions[i-1],delta=scored.deltas[i-1]
      if(i>=r.accepted&&prediction===undefined)return ''
      return '<div class="raw-point"><b>'+at(i)+'</b><div>'+
        (prediction!==undefined?'<span>Your USD <code>'+rawUSD(prediction)+'</code></span>':'')+
        (i<r.accepted?'<span>'+asset.ticker+'/USD <code>'+rawUSD(r.actual[i])+'</code></span>'+
          '<span>Publish ts <code>'+r.published[i]+'</code></span>':'')+
        (relative&&delta!==undefined?'<span>Delta (bps) <code>'+delta+'</code></span>':'')+'</div></div>'
    }).join('')+
    (r.status==='VOID'?'<div class="row"><span>Rejected · publish ts</span><code>'+(r.published[r.accepted]||r.lockPublish)+'</code></div>':
      scored.mean!==undefined?'<div class="row"><span>Mean error (bps)</span><code>'+scored.mean+'</code></div>':'')+'</details>':''
  const summary=game&&r?'<div class="stats"><b>Round '+serial(game.slot.id)+'</b><code>'+r.status+(r.status==='SCORED'?' · '+score(r):'')+'</code></div>'+
    '<div class="row"><span>T0 · UTC</span><code>'+time(r.t0)+'</code></div>'+
    '<table><thead><tr><th>At</th><th>Your USD</th><th>'+asset.ticker+'/USD</th></tr></thead><tbody>'+
    [0,1,2,3,4,5].map(i=>{
      const prediction=scored!.predictions[i-1]
      const delta=scored!.deltas[i-1]
      return '<tr><td>'+at(i)+
        (timing(i+1)?'<small class="tick-ms">'+ms(timing(i+1))+'</small>':'')+'</td><td>'+
        (prediction!==undefined?usdText(prediction,r.assetId):'—')+'</td><td>'+
        (i<r.accepted?usdText(r.actual[i],r.assetId):'—')+
        (relative&&delta!==undefined?'<small class="tick-ms">'+escape(deltaText(delta))+' bps</small>':'')+
        '</td></tr>'
    }).join('')+
    '</tbody></table>'+(r.status==='VOID'?'<p class="error">'+r.reason+'</p>':'')+
    (scored?.mean!==undefined&&r.status!=='VOID'?'<div class="row"><span>Mean absolute error</span><code>'+escape(bpsText(scored.mean))+' bps</code></div>':'')+
    '<div class="row"><span>Lock quote'+(timing(0)?' · '+ms(timing(0)):'')+'</span><code>$'+usdText(r.lockPrice,r.assetId)+'</code></div>'+
    (transferMs?'<div class="row"><span>Last transfer</span><code>'+ms(transferMs)+'</code></div>':'')+
    (timing(0)||transferMs?'<small>Times measure browser submission to ER confirmation.</small>':'')+raw:''
  const receipts:string[]=[]
  const items=[
    link(explorer(program,'address',true),'Solana devnet program'),
    link(explorer(asset.feed,'address'),asset.ticker+'/USD oracle')
  ]
  if(game){
    const {slot,signatures:s}=game
    items.push(link(explorer(slot.address,'address'),'Relic account · '+short(slot.address)),
      link(explorer(slot.delegation,'tx',true),'Delegation · devnet'))
    for(const [name,sig] of [['Score',s.score],['Void',s.void],['Lock',s.lock],['Transfer',s.transfer],['Commit',s.commit]]){
      if(sig)receipts.push(receiptLink(name+' ·',sig))
    }
    items.push(link(explorer(slot.address,'address',true),'Base account · devnet'))
  }
  const old=activeSheet==='proof'?sheet.scrollTop:0
  const body='<div class="row"><span>EU ER · Devnet</span><code id="recentER">'+recentER()+'</code></div>'+summary+
    (receipts.length?'<div class="hashes">'+receipts.join('')+'</div>':'')+
    (r?copyRow('Owner','Owner',r.owner):'')+
    copyRow('Program','Program ID',program)+(game?copyRow('Relic','Relic account',game.slot.address):'')+
    '<p>'+(relative?'At T0, ER anchors your line to the first verified price. Each of the five deltas is the market move minus your prediction. A mean absolute error of 12 bps or more scores zero.':
      'Legacy score · This round used the original USD predictions and a 12 bps cap based on the lock quote. The chart shows movement from T0.')+
    ' Each point requires a new oracle update within ±1s.</p>'+
    '<div class="hashes">'+items.join('')+'</div><small>ER receipts verify via devnet-eu.magicblock.app</small>'
  if(activeSheet==='proof'&&lastProof===body)return
  // Keep the pending write and its original two-second timer through an
  // asynchronous receipt refresh, only when the copied value still matches.
  const copies=activeSheet==='proof'?Array.from(content.querySelectorAll<HTMLButtonElement>('.copy-row button:disabled,.copy-tx:disabled'),
    btn=>({btn,value:btn.closest('.copy-row')?.querySelector('.copy-value')?.textContent})):[]
  const expanded=activeSheet==='proof'&&$('rawRound')?.hasAttribute('open')
  const focused=activeSheet==='proof'&&document.activeElement?.matches('#rawRound summary')
  lastProof=body
  modal('proof',game||current==='locking'?'Round proof':'MagicBlock ER',body)
  if(expanded)$('rawRound')?.setAttribute('open','')
  if(focused)$('rawRound')?.querySelector('summary')?.focus({preventScroll:true})
  for(const {btn,value} of copies){
    const replacement=btn.id?$(btn.id):content.querySelector('[data-signature="'+btn.dataset.signature+'"]')
    if(replacement&&value===replacement.closest('.copy-row')?.querySelector('.copy-value')?.textContent)
      replacement.replaceWith(btn)
  }
  if(old)sheet.scrollTop=old
}
function proof(){drawProof();void player.receipts()}
on('proof',proof)
// Public address of the devnet test recipient. Filling it is never a signature.
const demoAddress='4hXRrdukZq5EDL8U5EXD5oMQa48dD4qm7ocE1UrDPNJ6'
function transferForm(){
  const g=shownGame()!
  modal('transfer','Transfer Relic','<p class="transfer-summary"><span>'+icon('ticket',15)+'RELIC '+serial(g.slot.id)+'</span>'+
    '<strong>'+score(g.record)+'</strong><b data-rank="'+g.record.grade+'">'+g.record.grade+'</b></p>'+
    '<label for="destination">Recipient’s Solana address</label><div class="address-entry">'+
    '<input id="destination" placeholder="Wallet address" spellcheck="false" autocapitalize="off" autocomplete="off">'+
    button('paste',icon('paste',15)+'Paste')+'</div>'+
    (owner.address!==demoAddress?button('demo','Use demo wallet'+icon('right',13),'quick-fill'):'')+
    '<div id="addressFeedback"><p id="pasteHint" role="status"></p></div>'+button('review','Review transfer'+icon('right'),'primary'))
  const input=$('destination') as HTMLInputElement
  const review=$('review') as HTMLButtonElement
  review.disabled=true
  const clearFeedback=()=>{text('pasteHint','');$('modalError')?.remove()}
  input.oninput=()=>{review.disabled=!input.value.trim();clearFeedback()}
  input.onkeydown=e=>{if(e.key==='Enter')review.click()}
  const fill=(address:string)=>{input.value=address;input.dispatchEvent(new Event('input'))}
  on('demo',()=>fill(demoAddress))
  on('paste',async()=>{
    clearFeedback()
    try{
      const pasted=(await navigator.clipboard.readText()).trim()
      if(!input.isConnected||activeSheet!=='transfer')return
      if(pasted)fill(pasted)
      else text('pasteHint','The clipboard is empty.')
    }catch{
      if(!input.isConnected||activeSheet!=='transfer')return
      input.focus()
      text('pasteHint','Clipboard blocked — tap field to paste manually.')
    }
  })
  on('review',()=>{
    clearFeedback()
    check(owner.device||supportsMessages(g.slot.address),
      'This older Relic requires a direct owner signature. Wallet messages only work for new rounds.')
    const dest=input.value.trim()
    try{pubkey(dest)}catch{throw Error('Enter a valid Solana address.')}
    check(dest!==owner.address,'Enter a different wallet address.')
    check(![g.record.session,g.slot.address,'11111111111111111111111111111111',PROGRAM,programFor(g.slot.address)].includes(dest),'Choose a recipient wallet.')
    modal('confirm','Confirm transfer','<p>Send RELIC '+serial(g.slot.id)+' to this wallet?</p><code class="hash">'+dest+
      '</code><p>'+(dest===demoAddress?'The TRACE demo wallet will own this Relic. You will no longer be able to transfer it.':
        'The recipient will own this Relic. Only they can send it back.')+'</p><div class="actions">'+
      button('back','Back')+button('confirm',icon('send')+'Confirm transfer','primary')+'</div>')
    on('back',()=>{transferForm();const field=$('destination') as HTMLInputElement;field.value=dest;field.dispatchEvent(new Event('input'))})
    on('confirm',async()=>{
      waiting=true
      for(const id of ['confirm','back','close'])$(id).toggleAttribute('disabled',true)
      text('confirm','Sending…')
      try{
        const signature=await player.transfer(owner,dest)
        modal('sent','Relic transferred','<div class="sent"><span class="sentmark">'+icon('check',19)+'</span><p>New owner on Solana devnet</p></div><code class="hash" id="received">'+dest+'</code>'+
          '<div class="hashes">'+receiptLink('View transfer on ER',signature)+'</div>'+button('done','Done','primary'))
        on('done',close)
      }finally{
        waiting=false
        for(const id of ['confirm','back','close'])$(id)?.toggleAttribute('disabled',false)
        text('confirm','Confirm transfer')
      }
    })
  })
}
function share(){
  const g=shownGame()!
  const ticker=market(g.record.assetId).ticker
  const copyLabel=icon('copy',18)+'Copy image'
  modal('share','Share Relic','<div class="card-preview"><canvas id="card" width="1200" height="1500" aria-label="'+ticker+'/USD trajectory and verified result"></canvas>'+
    '<p id="renderNote" role="status">Preparing your card…</p></div>'+
    '<div class="copy-action"><div id="copyNote" role="status" hidden></div>'+button('copyImage',copyLabel,'primary')+'</div>'+
    '<div class="actions">'+button('download',icon('download')+'Save PNG')+button('post',icon('xmark',15)+'Share on X')+'</div>')
  let card=$('card') as HTMLCanvasElement
  const open=()=>activeSheet==='share'&&card.isConnected&&shownGame()===g
  const copy=$('copyImage') as HTMLButtonElement,note=$('copyNote')
  const controls=[copy,$('download'),$('post')]
  for(const control of controls)control.toggleAttribute('disabled',true)
  const mobile=matchMedia('(pointer:coarse)').matches||
    /Android|iPhone|iPad|iPod|Mobile|Phantom|Solflare|Backpack/i.test(navigator.userAgent)||
    navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent)
  let png:Blob,rendering=false,requested='',preview:HTMLImageElement|undefined
  function showPreview(){
    const old=preview?.src
    if(!preview){
      preview=new Image()
      preview.id='savePreview'
      preview.alt='TRACE Relic '+serial(g.slot.id)+' · Long-press card to save PNG'
      card.parentElement!.append(preview)
    }
    preview.src=URL.createObjectURL(png)
    if(old)URL.revokeObjectURL(old)
  }
  const prepare=async(retry=false)=>{
    const proof=proofURL(g)
    if(rendering||!open()||card.dataset.proof===proof||(!retry&&requested===proof))return
    requested=proof
    rendering=true
    const first=!card.dataset.proof
    if(first&&retry)text('renderNote','Preparing your card…')
    try{
      const next=await shareCard(card,g,retry)
      if(!open())return
      card.replaceWith(next.canvas)
      card=next.canvas
      png=next.png
      if(preview)showPreview()
      if(first){
        text('renderNote','')
        for(const control of controls)control.toggleAttribute('disabled',false)
      }
    }catch{
      if(!open())return
      // If only a proof upgrade failed, leave the account card usable.
      const status=first?$('renderNote'):note
      status.hidden=false
      status.innerHTML=(first?'Couldn’t prepare this card.':'Couldn’t update the QR.')+button('retryCard','Retry')
      on('retryCard',()=>{note.hidden=true;return prepare(true)})
    }finally{
      rendering=false
      if(open()&&proofURL(g)!==proof)void prepare()
    }
  }
  refreshShare=prepare
  void prepare()
  if(!g.signatures.score)void player.receipts()
  let resetNote=0
  const feedback=copyFeedback(copy,18)
  const post=$('post') as HTMLButtonElement
  const postFeedback=copyFeedback(post,15)
  disposePanel=()=>{
    refreshShare=undefined;feedback.reset();postFeedback.reset();clearTimeout(resetNote)
    if(preview)URL.revokeObjectURL(preview.src)
  }
  const hint=(msg:string,intent?:string)=>{
    clearTimeout(resetNote)
    note.innerHTML='<span>'+msg+'</span>'+(intent?link(intent,'Open X'):'')
    note.hidden=false
    resetNote=window.setTimeout(()=>{note.hidden=true},intent?6000:3000)
  }
  // Safari needs a direct gesture. All three actions reuse the same PNG.
  copy.onclick=async()=>{
    copy.disabled=true
    note.hidden=true
    const copied=await copyImage(png)
    if(!open())return
    if(copied==='copied')feedback.show()
    if(copied==='failed'){
      feedback.reset()
      hint('Copy unavailable. Use Save PNG.')
    }
    copy.disabled=false
  }
  const save=$('download') as HTMLButtonElement
  save.onclick=async()=>{
    const filename='TRACE-'+serial(g.slot.id).slice(1)+'.png'
    if(mobile){
      save.disabled=true
      try{
        const files=[new File([png],filename,{type:'image/png'})]
        if(navigator.share&&(!navigator.canShare||navigator.canShare({files}))){
          await navigator.share({files})
          return
        }
      }catch{ /* Wallet WebViews can reject file sharing or dismiss the sheet. */ }
      finally{save.disabled=false}
      if(!open())return
      clearTimeout(resetNote)
      showPreview()
      note.textContent='Long-press card to save PNG'
      note.hidden=false
      return
    }
    const a=document.createElement('a')
    a.download=filename
    a.href=URL.createObjectURL(png);a.click()
    window.setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  post.onclick=async()=>{
    post.disabled=true
    const params=new URLSearchParams({
      text:'Traced '+ticker+' for 20s on TRACE — '+score(g.record)+' '+g.record.grade+
        ' ⚡ Verified live on @magicblock ER. Try to beat my line',url:appURL()
    })
    const intent='https://twitter.com/intent/tweet?'+params
    // Both operations must begin in the original tap. Never await a
    // clipboard permission prompt before opening the mobile composer.
    const copying=copyImage(png)
    try{window.open(intent,'_blank','noopener,noreferrer')}catch{ /* Direct link below. */ }
    hint('Use Save PNG to attach your card.',intent)
    const copied=await Promise.race([copying,new Promise<false>(resolve=>setTimeout(()=>resolve(false),500))])
    if(!open())return
    if(copied&&copied!=='failed'){
      if(copied==='copied')postFeedback.show()
      hint('Paste the card in X',intent)
    }
    post.disabled=false
  }
}
type Owned=Pick<Game,'slot'|'record'>
// Keep decoded receipts in memory only. A slower scan must not resurrect
// a receipt the player has already transferred in another open panel.
const collections=new Map<string,Owned[]>()
const seen=new Map<number,Owned>()
const newest=(a:Owned,b:Owned)=>b.slot.id-a.slot.id
function remember({slot,record}:Owned){
  const prior=seen.get(slot.id)
  if(prior&&(prior.record.transfers>record.transfers||
    (prior.record.transfers===record.transfers&&prior.record.committed>=record.committed)))return
  const row={slot,record}
  seen.set(slot.id,row)
  for(const [address,items] of collections){
    const others=items.filter(v=>v.slot.id!==slot.id)
    if(address===record.owner)others.push(row)
    collections.set(address,others.sort(newest))
  }
  if(record.owner===owner?.address&&!collections.has(record.owner))collections.set(record.owner,[row])
}
function showCollection(panel:HTMLElement,rows:Owned[]|undefined,canSwitch:boolean){
  text('ownedCount',rows?String(rows.length):'')
  const ids=rows?.map(({slot})=>slot.id).join(',')??'error'
  if(panel.dataset.ids===ids)return
  const y=panel.scrollTop
  panel.dataset.ids=ids
  panel.innerHTML=rows?.length?rows.map(({slot,record})=>button('rc'+slot.id,
    '<span>'+serial(slot.id)+'</span>'+badge(record.assetId)+'<b data-rank="'+record.grade+'">'+record.grade+'</b><code>'+score(record)+'</code>'+icon('caret',16),'relic-row')).join(''):
    '<div class="wallet-status" role="status">'+icon('ticket',23)+(rows?'No Relics in this wallet yet.':'Could not read the ER. Reopen to retry.')+'</div>'
  panel.setAttribute('aria-busy','false')
  panel.scrollTop=y
  rows?.forEach(({slot,record})=>{
    const row=$('rc'+slot.id)
    row.setAttribute('aria-label','RELIC '+serial(slot.id)+' · '+market(record.assetId).ticker+' · '+record.grade+' · '+score(record))
    row.toggleAttribute('disabled',!canSwitch)
    row.dataset.grade=record.grade
    on('rc'+slot.id,()=>{player.inspect(slot,record);close(true)})
  })
}
async function wallet(){
  if(!owner)return message('Preparing your devnet wallet.')
  ++connectionAttempt
  const list=installed(),canSwitch=!['locking','live','opening','unknown'].includes(current)
  const address=owner.address
  const choices=providers.map(name=>list.find(w=>providerName(w.name)===name.toLowerCase()))
  const picker='<div class="connectors" aria-label="Connect a devnet wallet">'+providers.map((name,i)=>{
    const adapter=choices[i],connected=adapter&&adapter.name===owner.name
    const hint=connected?'Connected':adapter?'Connect '+name:name+' not detected'
    return '<button class="secondary" id="ext'+i+'" aria-label="'+(connected?name+' connected':hint)+'" '+
      (connected?'data-connected ':'')+(adapter&&!connected?'':'disabled')+'>'+
      walletMark(name)+name+(connected?icon('check',14):'')+'</button>'
  }).join('')+'</div>'
  const cached=collections.get(address)
  const help=owner.device?'<button id="walletHelp" aria-label="About this wallet" aria-controls="walletInfo" aria-expanded="false">?</button>':
    '<span class="devnet-pill">Solana devnet</span>'
  const copyLabel=icon('copy',15)+'Copy address'
  modal('wallet','Wallet','<div class="collection-head"><h3 class="owned">Relics <span id="ownedCount"></span></h3>'+
    '<div id="walletFeedback"></div></div>'+
    '<div id="mine" aria-busy="true" aria-label="Owned Relics" role="region">'+
    '<div class="wallet-status" role="status">'+icon('ticket',23)+'Checking ownership…</div></div>'+
    '<div class="wallet-tools"><b>'+escape(owner.name)+help+'</b>'+button('copy',copyLabel)+'</div>'+
    '<code class="hash" id="address">'+address+'</code>'+
    (owner.temporary?'<small>This temporary wallet lasts until you close the page.</small>':'')+
    (canSwitch?picker+(!owner.device?button('disconnect','Use device wallet'):''):''))
  const panel=$('mine'),copy=$('copy')
  const feedback=copyFeedback(copy,15)
  disposePanel=feedback.reset
  if(cached)showCollection(panel,cached,canSwitch)
  on('walletHelp',()=>walletInfo(true))
  // An extension can resolve or reject after the player closes and reopens
  // Wallet. Only the exact picker that initiated a request may respond to it.
  const stillHere=()=>panel.isConnected&&activeSheet==='wallet'&&info.inert&&owner.address===address
  const walletAction=(id:string,action:()=>Promise<void>)=>on(id,async()=>{
    clearWalletError()
    try{await action()}catch(error){if(stillHere())fail(error)}
  })
  walletAction('copy',async()=>{
    await navigator.clipboard.writeText(address)
    if(stillHere())feedback.show()
  })
  choices.forEach((w,i)=>{
    if(!w)return
    walletAction('ext'+i,async()=>{
      const next=await connect(w)
      if(!stillHere()||!canSwitch)return
      selectWallet(next)
    })
  })
  on('disconnect',()=>selectWallet(guest))
  const rows=await scan().catch(()=>null)
  if(activeSheet!=='wallet'||!panel.isConnected||owner.address!==address)return
  if(rows){
    for(const row of rows)if(row.record.status==='SCORED')remember(row)
    const mine=Array.from(seen.values()).filter(r=>r.record.owner===address).sort(newest)
    collections.set(address,mine)
  }
  showCollection(panel,collections.get(address),canSwitch)
}
on('wallet',wallet)
on('how',()=>{
  modal('how','How it works',guideHTML)
  disposePanel=mountGuide(content,feed,()=>{
    sheet.addEventListener('close',()=>{
      if(['result','VIEWING_RELIC','void'].includes(current))reset()
      toChart()
      $('chart').focus({preventScroll:true})
    },{once:true})
    close()
  })
})
async function init(){
  const slot=slotById(Number(new URLSearchParams(location.search).get('relic')))
  if(slot||player.pending()){
    current='opening'
    history.scrollRestoration='manual'
  }
  selectMarket(feed.asset.id)
  feed.start()
  board.start()
  if(current==='idle')player.prepare()
  walletLabel()
  render(current)
  if(current==='idle'&&!reduced.matches)chart.enter()
  guest=await deviceWallet()
  onRegistration(()=>void restoreWallet())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void restoreWallet()})
  if(preferredProvider())await Promise.race([restoreWallet(),new Promise(resolve=>setTimeout(resolve,1300))])
  owner??=guest
  walletLabel()
  board.render()
  try{
    if(slot)await player.open(slot,()=>board.fresh(slot.id))
    else if(current==='opening'&&!await player.recover())reset()
  }catch(e){
    // Keep an explicit public URL through a transient RPC outage. The
    // visitor can retry the same receipt without losing their place.
    if(slot&&current==='opening'&&(!((e as Error).message||'').includes('has not started'))){
      render('unknown')
    }else{
      if(current==='opening')reset()
      fail(e)
    }
  }
}
let lastText=0,lastPaint=0,paintedPhase:Phase|undefined
function frame(ms:number){
  if(finishAt&&ms>=finishAt&&bound&&!bound.confirming)update(bound)
  if(tracker&&bound)tracker.paint(bound.record,chart.roundNow(ms),ms)
  if(ms-lastText>=32){
    lastText=ms
    liveText()
  }
  // Match the display cadence during interaction, including 120Hz screens.
  // Settled receipts have no moving prices and only need occasional repaints.
  if(current!==paintedPhase||!['result','VIEWING_RELIC','void','unknown'].includes(current)||ms-lastPaint>=250){
    lastPaint=ms
    paintedPhase=current
    chart.draw(ms)
  }
  requestAnimationFrame(frame)
}
void init().catch(fail)
requestAnimationFrame(frame)
