import QRCode from 'qrcode'
import {clamp,spline,predictionPath,path,deviation,relative,VIEW,type XY} from './plot'
import type {Game} from './play'
import {explorer} from '../shared/protocol.mjs'
import {market} from '../shared/markets.mjs'
import {drawToken,drawTrace} from './card-marks'

const ink='#090d12',paper='#07090d',lime='#c8ff2e',white='#f8fafc',gray='#a1acb9'
const tints={CLEAN:'#3bf4b2',SNIPER:lime,SHAKY:'#ffc266',REKT:'#ff5874'}
// Share only the app origin. Never expose a review token, RPC or account query.
export const appURL=()=>location.origin
export const proofURL=(g:Game)=>g.signatures.score?explorer(g.signatures.score):explorer(g.slot.address,'address')

async function bounded<T>(work:Promise<T>,ms:number):Promise<T>{
  let timer=0
  const timeout=new Promise<never>((_,reject)=>{
    timer=window.setTimeout(()=>reject(Error('Card preparation timed out.')),ms)
  })
  try{return await Promise.race([work,timeout])}
  finally{clearTimeout(timer)}
}

// Snapshot the proof before starting. A score signature may arrive while
// fonts or the PNG encoder are busy. The visible canvas and its three
// actions must always represent the same receipt.
export function shareCard(template:HTMLCanvasElement,game:Game,retry=false){
  const g={...game,signatures:{...game.signatures}}
  const prepare=async()=>{
    const fonts=['800 64px Sora','700 40px "Instrument Sans"','500 28px "IBM Plex Mono"']
    try{
      if(!retry&&!fonts.every(f=>document.fonts.check(f)))
        await bounded(Promise.all(fonts.map(f=>document.fonts.load(f))),50)
    }catch{ /* The browser's local fallback fonts are sufficient to export. */ }
    const canvas=template.cloneNode(false) as HTMLCanvasElement
    drawCard(canvas,g)
    if(retry){
      // Some mobile browsers defer toBlob until idle, even across retries.
      // Only a deliberate Retry uses the synchronous PNG encoder. No image
      // decode, font promise or second callback can block recovery.
      const encoded=canvas.toDataURL('image/png').split(',')[1]
      if(!encoded)throw Error('Card export failed.')
      const bytes=atob(encoded),data=new Uint8Array(bytes.length)
      for(let i=0;i<bytes.length;i++)data[i]=bytes.charCodeAt(i)
      return {canvas,png:new Blob([data],{type:'image/png'})}
    }
    const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>
      blob?resolve(blob):reject(Error('Card export failed.')),'image/png'))
    return {canvas,png}
  }
  return bounded(prepare(),340)
}

// The exported graphic uses only the stored user stroke and the six observed
// prices in the Relic. The QR points to its public receipt, never to a private
// preview link, the current user, or the device that rendered the card.
function drawCard(canvas:HTMLCanvasElement,g:Game){
  const r=g.record
  if(r.status!=='SCORED')throw Error('The score has not settled.')
  const ticker=market(r.assetId).ticker
  canvas.width=1200;canvas.height=1500
  const c=canvas.getContext('2d')!
  const rect=(x:number,y:number,w:number,h:number,fill:string,rad=0)=>{
    c.beginPath();c.roundRect(x,y,w,h,rad);c.fillStyle=fill;c.fill()
  }
  const dot=(x:number,y:number,radius:number,fill:string)=>{
    c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fillStyle=fill;c.fill()
  }
  const line=(points:XY[],color:string,width:number,dash:number[]=[])=>{
    c.beginPath();path(c,points)
    c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
  }
  const label=(s:string,x:number,y:number,size:number,color=white,font='IBM Plex Mono',weight=500,
               align:CanvasTextAlign='left',spacing=0)=>{
    c.font=weight+' '+size+'px "'+font+'", '+(font==='IBM Plex Mono'?'monospace':'sans-serif')
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.letterSpacing=spacing+'px'
    c.fillText(s,x,y)
    return c.measureText(s).width
  }
  const mono=(s:string,x:number,y:number,size=24,color=gray,align:CanvasTextAlign='left')=>
    label(s,x,y,size,color,'IBM Plex Mono',500,align)
  const grade=tints[r.grade]
  c.lineCap='round';c.lineJoin='round'
  rect(0,0,1200,1500,lime)
  rect(18,18,1164,1464,paper,33)
  c.save()
  c.clip()
  for(let i=0;i<42;i++)for(let j=0;j<21;j++){
    const px=620+i*14,py=110+j*18
    const weight=clamp((px-620)/540,0,1)*clamp((py-168)/150,0,1)
    if(weight>0)dot(px,py,weight*3.1,'#c8ff2e40')
  }
  c.restore()
  label('TRACE',165,104,51,white,'Sora',800,'left',-2.7)
  drawTrace(c,165,104)
  label('RELIC #'+String(r.id).padStart(4,'0'),1114,103,26,lime,'IBM Plex Mono',500,'right',1.4)
  line([[84,178],[1116,178]],'#303741',2)
  drawToken(c,ticker)
  const pairWidth=label(ticker+'/USD',159,252,44,white,'Sora',700,'left',-1.6)
  mono('20s',Math.max(392,188+pairWidth),251,31)
  mono('5/5 VERIFIED',1114,250,25,gray,'right')
  label('TRAJECTORY ACCURACY',85,353,25,gray,'IBM Plex Mono',500,'left',2.4)
  const digits=(r.score/100).toFixed(2)
  const scoreSize=digits.length>5?156:178
  const len=label(digits,74,485,scoreSize,white,'Sora',800,'left',-4.9)
  label('%',89+len,506,105,lime,'Sora',700,'left',-5)
  c.save();c.translate(929,474);c.rotate(-.11)
  const stamp=r.grade.length>=6?336:300
  c.strokeStyle=grade;c.lineWidth=6;c.beginPath();c.roundRect(-stamp/2,-62,stamp,124,16);c.stroke()
  c.lineWidth=2;c.beginPath();c.roundRect(-stamp/2+9,-53,stamp-18,106,9);c.stroke()
  label(r.grade,0,5,62,grade,'Sora',800,'center',-.6)
  c.restore()

  const X=(sec:number)=>94+sec*46.5
  const unit=198/VIEW,Y=(v:number)=>836-unit*clamp(v,-VIEW,VIEW)
  const data=relative(r)
  const actual:XY[]=data.actual.map((v,i)=>[X(i*4),Y(v)])
  const stroke:XY[]=data.predicted.map((v,i)=>[X(i),Y(v)])
  const forecast=predictionPath(stroke,.8),trace=spline(actual)
  for(let i=0;i<=5;i++){
    const x=X(i*4)
    line([[x,638],[x,1034]],'#2a333b',2,[5,9])
    mono(i?'+'+i*4+'s':'T0',x,1073,23,i?lime:gray,i?'center':'left')
  }
  for(const val of [-12,-6,0,6,12]){
    const y=Y(val)
    line([[94,y],[1024,y]],val===0?'#69717e':'#252d37',2,val===0?[6,8]:[])
    mono((val>0?'+':'')+val,1110,y,23,gray,'right')
  }
  mono('BPS',1110,1073,21,gray,'right')
  deviation(c,forecast,trace,unit)
  c.save();c.shadowColor='#c8ff2e55';c.shadowBlur=18;line(forecast,lime,7);c.restore()
  line(trace,white,6.5)
  for(let i=1;i<=5;i++){
    dot(...stroke[4*i],12,lime);dot(...stroke[4*i],6,ink)
    dot(...actual[i],11,paper);dot(...actual[i],8,white)
  }
  dot(...actual[0],14,lime);dot(...actual[0],10,ink);dot(...actual[0],6,white)
  const breaches=data.actual.filter(v=>Math.abs(v)>VIEW)
  if(breaches.length){
    const worst=breaches.sort((a,b)=>Math.abs(b)-Math.abs(a))[0]
    mono('BREAKOUT '+(worst>0?'+':'−')+(Math.abs(worst)-VIEW).toFixed(1)+' BPS',1110,1146,22,'#ffb469','right')
  }
  for(const [x,color,caption] of [[90,white,ticker+' price'],[335,lime,'Your line']] as const){
    line([[x,1147],[x+42,1147]],color,5);dot(x+21,1147,8,color)
    label(caption,x+60,1147,30,white,'Instrument Sans',600)
  }
  dot(18,1218,23,lime);dot(1182,1218,23,lime)
  line([[73,1218],[1128,1218]],'#515966',2.6,[9,13])
  const date=new Date(r.t0*1000)
  const day=date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})
  label('Verified on MagicBlock ER',88,1278,38,white,'Instrument Sans',700,'left',-.7)
  const stampTime=day.toUpperCase()+'  ·  '+date.toISOString().slice(11,19)+' UTC'
  mono(stampTime,88,1331,25,gray)
  const ref=g.signatures.score??g.slot.address
  const host=new URL(appURL()).host
  mono((g.signatures.score?'SCORE TX  ':'ACCOUNT  ')+ref.slice(0,10)+'…'+ref.slice(-10),88,1385,22,lime)
  mono(host,88,1427,Math.min(22,Math.floor(765/(host.length*.61))),gray)
  // The QR encoder is bundled and synchronous. Render modules directly,
  // without loading a second image or awaiting transaction indexing.
  const qr=QRCode.create(proofURL(g),{errorCorrectionLevel:'M'}).modules
  const dim=qr.size+8,scale=Math.floor(214/dim),size=scale*dim,left=1118-size,top=1345-Math.floor(size/2)
  rect(left,top,size,size,white,5)
  for(let i=0;i<qr.size;i++)for(let j=0;j<qr.size;j++)
    if(qr.get(i,j))rect(left+(4+j)*scale,top+(4+i)*scale,scale,scale,ink)
  canvas.dataset.asset=ticker
  canvas.dataset.proof=proofURL(g)
}
