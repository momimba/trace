import QRCode from 'qrcode'
import {explorer,pubkey} from '../shared/protocol.mjs'
import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {path,relative,predictionPath,spline,VIEW,type XY} from './plot'
import {drawTrace} from './trace-logo'
import {icon} from './marks'
import type {Match} from './duel-types'

const white='#FFFFFF',lime='#C8FF2E',ice='#38BDF8',gray='#AAB6C7',paper='#07090D'
const $=(id:string)=>document.getElementById(id)!

// A durable per-player devnet account survives room closure and preview
// revocation. Never construct this URL from the current page or invitation.
export function cardProof(m:Match){
  const r=m.result
  if(m.phase!=='result'||!r?.receipts.complete||r.receipts.snapshots?.length!==2||
    !r.records.every(v=>v.status==='SCORED'&&v.accepted===6))return
  const address=r.slots[m.seat].address
  pubkey(address)
  return explorer(address,'address',true)
}

export function outcome(winner:number|null,seat:number,margin:number){
  const tie=winner===null,win=winner===seat
  const diff=marginText(margin)+' bps'
  return {accent:tie?white:win?lime:ice,title:tie?'Exact draw':win?'You won':'You lost',margin:diff,
    description:tie?'We drew a 20s SOL/USD duel on TRACE.':'I '+(win?'won':'lost')+' a 20s SOL/USD duel on TRACE by '+diff+'.'}
}

// One synchronous ticket for either seat. All marks and QR modules are
// vectors. Only the six shared observations form the market path.
export function drawDuelCard(canvas:HTMLCanvasElement,m:Match){
  const url=cardProof(m)
  if(!url)throw Error('Devnet proof pending')
  const {slots,ranking,records}=m.result!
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
  label('SOL/USD  ·  20s DUEL',1116,99,31,gray,'IBM Plex Mono',600,'right',.6)
  line([[84,163],[1116,163]],'#2a323e')
  label(title,77,260,104,accent,'Sora',800,'left',-5,635)
  label('MARGIN',1116,219,25,gray,'IBM Plex Mono',500,'right',2)
  label(margin,1116,282,59,accent,'IBM Plex Mono',600,'right',-2.5,382)
  const player=(seat:number,name:string,left:number,color:string)=>{
    const p=ranking.players[seat]
    dot(left+9,390,9,color)
    label(name,left+35,390,36,color,'Instrument Sans',700,'left',-.6)
    label('Mean error',left,463,32,gray,'Instrument Sans',500)
    label(p.mean.toFixed(2)+' bps',left+462,463,46,white,'IBM Plex Mono',600,'right',-1.6,289)
    label('Accuracy',left,528,32,gray,'Instrument Sans',500)
    label((p.score/100).toFixed(2)+'%',left+462,528,40,white,'IBM Plex Mono',500,'right',-1,298)
  }
  player(me,'You',84,lime)
  player(them,'Opponent',654,ice)
  line([[600,371],[600,548]],'#28313c')
  for(const [x0,color,name] of [[88,white,'SOL/USD'],[483,lime,'You'],[837,ice,'Opponent']] as const){
    line([[x0,630],[x0+44,630]],color,5)
    dot(x0+22,630,8,color)
    label(name,x0+63,630,34,white,'Instrument Sans',600)
  }
  box(65,686,1070,447,'#0c1118',24)
  const a=relative(r),b=relative(records[them])
  const range=Math.max(VIEW,...a.actual.map(v=>Math.abs(v)+1))
  const x=(t:number)=>146+t*45.4,y=(v:number)=>860-v*144/range
  for(const z of [-8,-4,0,4,8])line([[x(0),y(z)],[x(20),y(z)]],z?'#ffffff10':'#ffffff32',2,z?[]:[7,8])
  for(let i=0;i<=5;i++){
    const u=x(4*i)
    line([[u,710],[u,1006]],i===focus?accent+'85':'#ffffff23',2,[5,9])
    label(i?'+'+i*4+'s':'T0',u,1051,34,i===focus?accent:white,'IBM Plex Mono',600,'center')
    label('$'+(r.actual[i]/1e8).toFixed(4),u,1097,26,gray,'IBM Plex Mono',500,'center',-.6,150)
  }
  const stroke=(values:number[],color:string,step:number,dashed=false)=>{
    const pts=values.map((p,i):XY=>[x(i*step),y(p)])
    const shape=step===4?spline(pts,1.5):predictionPath(pts,1.25)
    c.save();c.shadowColor=color+'4d';c.shadowBlur=14
    line(shape,color,step===4?6:7,dashed?[10,12]:[])
    c.restore()
    for(let i=0;i<6;i++){
      const p=pts[i*4/step],radius=i===focus?12:9
      dot(...p,radius,paper);dot(...p,radius-2,color)
      if(step===1)dot(...p,radius-5,paper)
    }
  }
  stroke(a.predicted,lime,1)
  stroke(b.predicted,ice,1,a.predicted.every((v,i)=>v===b.predicted[i]))
  stroke(a.actual,white,4)
  line([[44,1170],[1156,1170]],'#424957',2,[9,12])
  for(const x0 of [16,1184]){dot(x0,1170,25,accent);dot(x0,1170,16,paper)}
  const time=new Date(r.t0*1000).toISOString().slice(0,19).replace('T',' ')
  label('trace20.vercel.app',84,1232,39,white,'Sora',700,'left',-1.4)
  label(time+' UTC',84,1293,27,gray)
  label('ER #'+slots[me].id+'  /  #'+slots[them].id,84,1336,27,gray)
  label('Individual scores verified on MagicBlock ER',84,1401,28,white,'Instrument Sans',500)
  label('Duel ranked off-chain.',84,1440,28,gray,'Instrument Sans',500)
  const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules
  const step=Math.floor(249/(qr.size+8)),dim=step*(qr.size+8),left=993-Math.floor(dim/2),top=1309-Math.floor(dim/2)
  box(left,top,dim,dim,white,8)
  for(let i=0;i<qr.size;i++)for(let j=0;j<qr.size;j++)
    if(qr.get(i,j))box(left+step*(j+4),top+step*(i+4),step,step,paper)
  label('DEVNET PROOF',993,1456,23,accent,'IBM Plex Mono',600,'center',1)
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
  const resetCopy=()=>{
    copy.innerHTML=icon('copy',16)+'Copy image'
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
  open.onclick=()=>{
    const m=getMatch()
    if(!m||!cardProof(m)||dialog.open)return
    feedback.textContent=''
    const card=drawDuelCard(canvas,m)
    canvas.setAttribute('aria-label','TRACE duel · '+card.title+' · Margin '+card.margin+' · SOL/USD over 20 seconds')
    objectUrl=URL.createObjectURL(card.png)
    save.href=objectUrl
    save.download='TRACE-duel-'+m.scope.id+'-'+m.result!.slots[m.seat].id+'.png'
    const text=card.description+'\nPlay https://trace20.vercel.app/\nMy devnet proof'
    x.href='https://twitter.com/intent/tweet?'+new URLSearchParams({text,url:card.url})
    resetCopy()
    copy.onclick=async()=>{
      copy.disabled=true
      try{
        await navigator.clipboard.write([new ClipboardItem({'image/png':card.png})])
        copy.innerHTML=icon('check',16)+'Copied'
        feedback.textContent=''
      }catch{
        feedback.textContent='Image copy is unavailable here. Download the PNG instead.'
      }
      reset=window.setTimeout(resetCopy,2000)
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
    open.innerHTML=ready?icon('share',16)+'Share duel':icon('clock',16)+'Finalizing…'
  }
}
