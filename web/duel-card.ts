import QRCode from 'qrcode'
import {explorer,pubkey} from '../shared/protocol.mjs'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {completeReceipts} from '../duel/contract.mjs'
import {bpsText} from '../shared/display.mjs'
import {copyImage} from './clipboard'
import {path,relative,predictionPath,spline,SPAN,VIEW,type XY} from './plot'
import {drawTrace} from './trace-logo'
import {icon} from './marks'
import type {Match} from './duel-types'

const white='#FFFFFF',lime='#C8FF2E',ice='#38BDF8',gray='#AAB6C7',paper='#07090D'
const $=(id:string)=>document.getElementById(id)!

// A durable per-player devnet account survives room closure and preview
// revocation. Never construct this URL from the current page or invitation.
export function cardProof(m:Match){
  const r=m.result
  if(m.phase!=='result'||!m.receiptsVerified||!r||!completeReceipts(r.receipts)||
    !r.records.every(v=>v.status==='SCORED'&&v.accepted===6))return
  const address=r.slots[m.seat].address
  pubkey(address)
  return explorer(address,'address',true)
}

export function outcome(winner:number|null,seat:number,margin:number){
  const tie=winner===null,win=winner===seat
  const diff=tie?'':marginText(margin)+' bps'
  return {accent:tie?white:win?lime:ice,title:tie?'Draw':win?'You won':'You lost',margin:diff,
    description:tie?'We drew a 20s SOL/USD duel on TRACE.':'I '+(win?'won':'lost')+' a 20s SOL/USD duel on TRACE by '+diff+'.'}
}

// One synchronous ticket for either seat. All marks and QR modules are
// vectors. Only the six shared observations form the market path.
export function drawDuelCard(canvas:HTMLCanvasElement,m:Match){
  const url=cardProof(m)
  if(!url)throw Error('Devnet proof pending')
  const {ranking,records}=m.result!
  const me=m.seat,them=1-me,r=records[me]
  const {accent,title,margin,description}=outcome(ranking.winner,me,ranking.margin)
  const {focus}=compareCheckpoints(m.result!)
  canvas.width=1200;canvas.height=1500
  const c=canvas.getContext('2d')!
  const box=(x:number,y:number,w:number,h:number,fill:string|CanvasGradient,radius=0)=>{
    c.beginPath();c.roundRect(x,y,w,h,radius);c.fillStyle=fill;c.fill()
  }
  const dot=(x:number,y:number,r:number,color:string)=>{
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
  }
  const line=(p:XY[],color:string,width=2,dash:number[]=[])=>{
    c.beginPath();path(c,p);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
  }
  const label=(s:string,x:number,y:number,size:number,color=white,font='IBM Plex Mono',
               weight=500,align:CanvasTextAlign='left',spacing=0,max=1100)=>{
    c.font=weight+' '+size+'px "'+font+'", sans-serif'
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.letterSpacing=spacing+'px'
    const ratio=Math.min(1,max/Math.max(1,c.measureText(s).width))
    if(ratio<1)c.font=weight+' '+Math.floor(size*ratio)+'px "'+font+'", sans-serif'
    c.fillText(s,x,y)
  }
  c.lineCap=c.lineJoin='round'
  box(0,0,1200,1500,accent)
  box(16,16,1168,1468,paper,34)
  label('TRACE',165,99,51,white,'Sora',800,'left',-2.7)
  drawTrace(c,165,99)
  label('SOL/USD · 20s',1116,99,38,gray,'IBM Plex Mono',600,'right')
  line([[84,163],[1116,163]],'#303741')

  // The outcome is the stamp. A tie leaves the margin completely absent.
  const center=margin?307:600
  for(let i=-16;i<=16;i++)for(let j=-5;j<=5;j++){
    const weight=Math.max(0,1-Math.abs(j)*.15)
    dot(center+15*i,267+j*18,3*weight,accent+'36')
  }
  c.save()
  c.translate(center,267);c.rotate(-.08)
  const half=margin?218:178
  c.strokeStyle=accent
  for(const inset of [0,10]){
    c.lineWidth=inset?2:6
    c.beginPath();c.roundRect(-half+inset,-67+inset,half*2-2*inset,134-2*inset,16-inset/2);c.stroke()
  }
  label(title.toUpperCase(),0,4,70,accent,'Sora',800,'center',-1.6,half*2-58)
  c.restore()
  if(margin)label('by '+margin,1116,266,94,white,'Sora',750,'right',-4,552)

  line([[84,396],[446,396]],'#2a323e')
  line([[754,396],[1116,396]],'#2a323e')
  label('MEAN ERROR',600,396,32,gray,'IBM Plex Mono',600,'center',2)
  const player=(seat:number,name:string,left:number,color:string)=>{
    const p=ranking.players[seat]
    label(name,left,473,41,color,'Instrument Sans',700,'left',-.7)
    label(bpsText(p.mean)+' bps',left+478,473,54,white,'IBM Plex Mono',600,'right',-2,275)
  }
  player(me,'You',84,lime)
  player(them,'Opponent',638,ice)
  line([[600,444],[600,502]],'#303741')
  box(65,536,1070,477,'#0c1118',24)
  const a=relative(r),b=relative(records[them])
  const range=Math.max(VIEW,...a.actual.map(v=>Math.abs(v)+1))
  const x=(t:number)=>140+t*46,y=(v:number)=>740-v*185/range
  for(const z of [-12,-8,-4,0,4,8,12])line([[x(0),y(z)],[x(20),y(z)]],z?'#ffffff10':'#ffffff32',2,z?[]:[7,8])
  if(y(0)-y(SPAN)>42)for(const z of [SPAN,0,-SPAN])
    label((z>0?'+':'')+z,1124,y(z),22,gray,'IBM Plex Mono',500,'right')
  for(let i=0;i<=5;i++){
    const u=x(4*i)
    line([[u,559],[u,926]],i===focus?accent+'85':'#ffffff23',2,[5,9])
    label(i?'+'+i*4+'s':'T0',u,967,37,i===focus?accent:white,'IBM Plex Mono',600,'center')
  }
  const stroke=(values:number[],color:string,step:number,dashed=false)=>{
    const pts=values.map((p,i):XY=>[x(i*step),y(p)])
    const shape=step===4?spline(pts,1.5):predictionPath(pts,1.25)
    c.save();c.shadowColor=color+'4d';c.shadowBlur=14
    line(shape,color,step===4?7:8,dashed?[14,14]:[])
    c.restore()
    for(let i=0;i<6;i++){
      const p=pts[i*4/step],radius=i===focus?15:12
      dot(...p,radius,paper);dot(...p,radius-2,color)
      if(step===1)dot(...p,radius-5,paper)
    }
  }
  stroke(a.predicted,lime,1)
  stroke(b.predicted,ice,1,a.predicted.every((v,i)=>v===b.predicted[i]))
  stroke(a.actual,white,4)
  for(const [x0,color,name] of [[85,white,'SOL/USD · bps'],[500,lime,'You'],[866,ice,'Opponent']] as const){
    line([[x0,1060],[x0+52,1060]],color,6)
    dot(x0+26,1060,9,color)
    label(name,x0+71,1060,36,white,'Instrument Sans',600)
  }
  line([[52,1110],[1148,1110]],'#4b5564',2.5,[9,12])
  for(const x0 of [16,1184]){dot(x0,1110,25,accent);dot(x0,1110,16,paper)}
  label('Round proof',84,1296,54,white,'Sora',700,'left',-1.8)
  line([[459,1296],[703,1296]],'#596678',3)
  line([[686,1279],[703,1296],[686,1313]],'#8794a7',4)
  const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules
  const step=Math.floor(350/(qr.size+8)),dim=step*(qr.size+8),left=1116-dim,top=1296-Math.floor(dim/2)
  box(left,top,dim,dim,white,8)
  for(let i=0;i<qr.size;i++)for(let j=0;j<qr.size;j++)
    if(qr.get(i,j))box(left+step*(j+4),top+step*(i+4),step,step,'#000')
  const encoded=canvas.toDataURL('image/png').split(',')[1]
  if(!encoded)throw Error('PNG unavailable')
  const binary=atob(encoded),bytes=new Uint8Array(binary.length)
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
  return {png:new Blob([bytes],{type:'image/png'}),url,title,margin,description}
}

export function mountShare(getMatch:()=>Match|undefined){
  const open=$('shareDuel') as HTMLButtonElement
  const dialog=$('duelShare') as HTMLDialogElement
  const save=$('saveCard') as HTMLAnchorElement,copy=$('copyCard') as HTMLButtonElement
  const x=$('postCard') as HTMLAnchorElement,feedback=$('shareStatus')
  const canvas=$('duelCard') as HTMLCanvasElement
  let objectUrl='',reset=0
  // Touch browsers can defer :active until release. Keep the write on click.
  copy.onpointerdown=e=>{
    if(e.isPrimary&&e.button===0&&!copy.disabled)copy.dataset.pressed=''
  }
  const release=()=>{delete copy.dataset.pressed}
  copy.onpointerup=copy.onpointercancel=copy.onpointerleave=release
  const resetCopy=()=>{
    release()
    copy.innerHTML=icon('copy',16)+'Copy image'
    copy.removeAttribute('aria-busy')
    copy.disabled=false
  }
  $('closeShare').innerHTML=icon('x')
  $('closeShare').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  dialog.onclose=()=>{
    dialog.classList.remove('shown')
    clearTimeout(reset)
    if(objectUrl)URL.revokeObjectURL(objectUrl)
    objectUrl=''
    save.removeAttribute('href')
    copy.onclick=null
  }
  save.innerHTML=icon('download',16)+'Download PNG'
  x.innerHTML=icon('xmark',14)+'Share on X'
  x.onclick=()=>{feedback.textContent='Attach the PNG in X.'}
  open.onclick=()=>{
    const m=getMatch()
    if(!m||!cardProof(m)||dialog.open)return
    feedback.textContent=''
    const card=drawDuelCard(canvas,m)
    canvas.setAttribute('aria-label','TRACE duel · '+card.title+(card.margin?' by '+card.margin:'')+' · SOL/USD over 20 seconds')
    objectUrl=URL.createObjectURL(card.png)
    save.href=objectUrl
    save.download='TRACE-duel-'+m.scope.id+'-'+m.result!.slots[m.seat].id+'.png'
    const text=card.description+'\nPlay https://trace20.vercel.app/\nMy devnet proof'
    x.href='https://twitter.com/intent/tweet?'+new URLSearchParams({text,url:card.url})
    resetCopy()
    copy.onclick=async()=>{
      copy.disabled=true
      copy.setAttribute('aria-busy','true')
      feedback.textContent=''
      const current=objectUrl
      const outcome=await copyImage(card.png)
      if(!dialog.open||current!==objectUrl)return
      if(outcome==='failed'){
        resetCopy()
        feedback.textContent='Couldn’t copy. Download PNG instead.'
        return
      }
      // Both success outcomes follow a completed PNG write, including Android.
      copy.innerHTML=icon('check',16)+'Copied'
      copy.removeAttribute('aria-busy')
      reset=window.setTimeout(resetCopy,1500)
    }
    dialog.showModal()
    dialog.classList.add('shown')
    dialog.scrollTop=0
  }
  return ()=>{
    const m=getMatch()
    const ready=m&&cardProof(m)
    open.disabled=!ready
    open.title=ready?'Share your result':'Sharing opens after both devnet snapshots finalize'
    open.innerHTML=ready?icon('share',16)+'Share':icon('clock',16)+'Finalizing…'
  }
}
