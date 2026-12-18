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
  return {accent:tie?white:win?lime:ice,stamp:tie?'DEAD HEAT':win?'VICTORY':'OUTPLAYED',
    title:tie?'EXACT DRAW':(win?'WON BY ':'LOST BY ')+marginText(margin)+' BPS'}
}

// One synchronous ticket for either seat. All marks and QR modules are
// vectors. Only the six shared observations form the market path.
export function drawDuelCard(canvas:HTMLCanvasElement,m:Match){
  const url=cardProof(m)
  if(!url)throw Error('Devnet proof pending')
  const {slots,ranking,records}=m.result!
  const me=m.seat,them=1-me,r=records[me]
  const {accent,stamp,title}=outcome(ranking.winner,me,ranking.margin)
  const {decisive}=compareCheckpoints(m.result!)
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
  label('TRACE',165,106,51,white,'Sora',800,'left',-2.7)
  drawTrace(c,165,106)
  label('SOL/USD    ·    20s DUEL',1116,106,28,accent,'IBM Plex Mono',600,'right',.6)
  line([[84,175],[1116,175]],'#2a323e')
  for(let i=0;i<17;i++)for(let j=0;j<9;j++)dot(807+i*19,209+j*18,1.9,accent+'30')
  label(title,79,283,88,accent,'Sora',800,'left',-4,715)
  c.save()
  c.translate(964,279);c.rotate(-.108)
  box(-158,-47,316,94,paper,11)
  c.strokeStyle=accent;c.lineWidth=5;c.stroke()
  label(stamp,0,3,44,accent,'Sora',800,'center',-1,281)
  c.restore()
  const player=(seat:number,name:string,left:number,color:string)=>{
    const p=ranking.players[seat]
    dot(left+7,408,8,color)
    label(name,left+28,409,27,color,'IBM Plex Mono',600,'left',1)
    label(p.mean.toFixed(2)+' bps',left,473,53,white,'Sora',700,'left',-2,315)
    label((p.score/100).toFixed(1)+'%',left+456,473,37,gray,'IBM Plex Mono',500,'right')
    label('Mean error',left,531,27,gray,'Instrument Sans',500)
    label('Accuracy',left+456,531,27,gray,'Instrument Sans',500,'right')
  }
  player(me,'YOU',86,lime)
  player(them,'OPPONENT',654,ice)
  line([[600,395],[600,550]],'#28313c')
  box(72,599,1056,448,'#0c1118',24)
  const a=relative(r),b=relative(records[them])
  const range=Math.max(VIEW,...a.actual.map(v=>Math.abs(v)+1))
  const x=(t:number)=>123+t*47.7,y=(v:number)=>802-v*158/range
  for(const z of [-8,-4,0,4,8])line([[x(0),y(z)],[x(20),y(z)]],z?'#ffffff10':'#ffffff32',2,z?[]:[7,8])
  for(let i=0;i<=5;i++){
    const u=x(4*i)
    line([[u,638],[u,958]],i===decisive?accent+'85':'#ffffff23',2,[5,9])
    label(i?'+'+i*4+'s':'T0',u,997,24,i===decisive?accent:gray,'IBM Plex Mono',500,'center')
  }
  const stroke=(values:number[],color:string,step:number,dashed=false)=>{
    const pts=values.map((p,i):XY=>[x(i*step),y(p)])
    const shape=step===4?spline(pts,1.5):predictionPath(pts,1.25)
    c.save();c.shadowColor=color+'4d';c.shadowBlur=14
    line(shape,color,step===4?5:6,dashed?[10,12]:[])
    c.restore()
    for(let i=0;i<6;i++){
      const p=pts[i*4/step],radius=i===decisive?12:9
      dot(...p,radius,paper);dot(...p,radius-2,color)
      if(step===1)dot(...p,radius-5,paper)
    }
  }
  stroke(a.predicted,lime,1)
  stroke(b.predicted,ice,1,a.predicted.every((v,i)=>v===b.predicted[i]))
  stroke(a.actual,white,4)
  for(const [x0,color,name] of [[88,white,'SOL/USD'],[483,lime,'You'],[837,ice,'Opponent']] as const){
    line([[x0,1106],[x0+44,1106]],color,4)
    dot(x0+22,1106,7,color)
    label(name,x0+63,1106,31,white,'Instrument Sans',600)
  }
  line([[44,1170],[1156,1170]],'#424957',2,[9,12])
  for(const x0 of [16,1184]){dot(x0,1170,25,accent);dot(x0,1170,16,paper)}
  label('Shared Pyth Lazer · SOL/USD',85,1238,35,white,'Sora',700,'left',-1)
  label('Individual scores verified on MagicBlock ER',85,1291,27,gray,'Instrument Sans',600)
  label('Duel ranking computed off-chain',85,1326,27,gray,'Instrument Sans',600)
  label('ER #'+slots[me].id+'  /  ER #'+slots[them].id,85,1382,23,white)
  label('Room '+m.scope.id,85,1417,21,gray)
  const time=new Date(r.t0*1000).toISOString().slice(0,19).replace('T',' ')
  label(time+' UTC   ·   trace20.vercel.app',85,1450,21,gray)
  const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules
  const step=Math.floor(221/(qr.size+8)),dim=step*(qr.size+8),left=1012-Math.floor(dim/2),top=1312-Math.floor(dim/2)
  box(left,top,dim,dim,white,8)
  for(let i=0;i<qr.size;i++)for(let j=0;j<qr.size;j++)
    if(qr.get(i,j))box(left+step*(j+4),top+step*(i+4),step,step,paper)
  label('DEVNET RECORD',1012,1443,21,accent,'IBM Plex Mono',600,'center',1)
  const encoded=canvas.toDataURL('image/png').split(',')[1]
  if(!encoded)throw Error('PNG unavailable')
  const binary=atob(encoded),bytes=new Uint8Array(binary.length)
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
  return {png:new Blob([bytes],{type:'image/png'}),url,title}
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
    canvas.setAttribute('aria-label','TRACE duel · '+card.title+' · SOL/USD over 20 seconds')
    objectUrl=URL.createObjectURL(card.png)
    save.href=objectUrl
    save.download='TRACE-duel-'+m.scope.id+'-'+m.result!.slots[m.seat].id+'.png'
    const text='TRACE · SOL/USD duel · '+card.title+' · Ranked off-chain. My devnet record'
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
