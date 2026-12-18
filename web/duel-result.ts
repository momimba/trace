import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {headerText,proofHTML,saveProof} from './duel-proof'
import {icon} from './marks'
import {badge} from './market-icons'
import type {DuelChart} from './duel-chart'
import type {Match} from './duel-types'
import {bps,offset,VIEW} from './plot'

const $=(id:string)=>document.getElementById(id)!
const text=(id:string,s:string)=>{$(id).textContent=s}
export const pair=badge(6).replace('</span>','/USD</span>')

export function mountProof(getMatch:()=>Match|undefined){
  const dialog=$('duelProof') as HTMLDialogElement
  $('showProof').innerHTML=icon('verify',15)+'Round proof'+icon('caret',12)
  $('hideProof').innerHTML=icon('x')
  $('showProof').onclick=()=>{
    proof()
    dialog.showModal()
    dialog.classList.add('shown')
    dialog.scrollTop=0
  }
  $('hideProof').onclick=()=>dialog.close()
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()})
  dialog.addEventListener('close',()=>dialog.classList.remove('shown'))
  function proof(){
    const match=getMatch()
    if(!match?.result)return
    const pos=dialog.scrollTop
    $('proofBody').innerHTML=proofHTML(match)
    for(const button of $('proofBody').querySelectorAll<HTMLButtonElement>('[data-copy]')){
      button.onclick=async()=>{
        const key=button.dataset.copy!
        const original=button.innerHTML
        try{
          await navigator.clipboard.writeText(key)
          button.innerHTML=icon('check',14)+'Copied'
          button.disabled=true
          setTimeout(()=>{button.innerHTML=original;button.disabled=false},1800)
        }catch{
          const field=button.previousElementSibling as HTMLElement
          field.textContent=key
          field.classList.add('expanded')
          const range=document.createRange()
          range.selectNodeContents(field)
          const selection=window.getSelection()
          selection?.removeAllRanges();selection?.addRange(range)
          button.textContent='Selected'
        }
      }
    }
    dialog.scrollTop=pos
    $('saveDuel').onclick=()=>saveProof(match)
  }
  return ()=>{if(dialog.open)proof()}
}

export function inspect(m:Match,i:number){
  const r=m.result!
  const {ranking,records}=r
  const {leader,margin}=compareCheckpoints(r).points[i-1]
  const lead=leader===null?'Level':(leader===m.seat?'You':'Opponent')+' by '+marginText(margin)+' bps'
  $('runningLead').className=leader===null?'':leader===m.seat?'your':'their'
  text('runningLead','+'+4*i+'s · Overall lead · '+lead)
  for(const [j,el] of [...$('checks').children].entries())el.setAttribute('aria-pressed',String(j===i-1))
  const error=(seat:number)=>Math.abs(ranking.players[seat].deltas[i-1]).toFixed(2)
  const price='$'+(records[0].actual[i]/1e8).toFixed(4)
  const move=bps(records[0].actual[i],records[0].actual[0])
  const asset=Math.abs(move)>VIEW?offset(move)+' bps':'+'+4*i+'s · SOL/USD'
  $('pointSummary').innerHTML='<div><small>'+asset+'</small><b>'+price+'</b></div>'+
    '<div class="checkpoint-error"><small>Checkpoint error</small><div>'+
    '<b class="your"><span>You </span>'+error(m.seat)+' bps</b>'+
    '<b class="their"><span>Opponent </span>'+error(1-m.seat)+' bps</b></div></div>'
}

// A single timeline owns the cyan clip, the five markers and the verdict.
// Later snapshot receipts only update the proof panel.
export function reveal(m:Match,chart:DuelChart,animate=false,land?:(grade:string)=>void){
  const result=m.result!,{ranking}=result
  const {points,decisive,win,lead}=headerText(result,m.seat)
  const draw=ranking.winner===null
  const title=draw?'Exact draw':(win?'You won by ':'You lost by ')+marginText(ranking.margin)+' bps'
  const body=document.body
  delete body.dataset.winner
  body.dataset.tracing='true'
  text('matchTitle','Comparing lines…')
  text('leadNote','')
  $('roundMeta').innerHTML=pair+'<span>20s duel</span>'
  const players=[ranking.players[m.seat],ranking.players[1-m.seat]]
  $('meanErrors').innerHTML='<thead><tr><td></td><th scope="col" class="your">You</th>'+
    '<th scope="col" class="their">Opponent</th></tr></thead><tbody>'+
    '<tr><th scope="row">Mean error</th>'+players.map(p=>'<td>'+p.mean.toFixed(2)+'<small> bps</small></td>').join('')+'</tr>'+
    '<tr><th scope="row">Accuracy</th>'+players.map(p=>'<td>'+(p.score/100).toFixed(2)+'%</td>').join('')+'</tr></tbody>'
  const buttons=points.map(p=>{
    const same=p.closest===null,won=p.closest===m.seat
    const name=same?'Tie':won?'You':'Opponent'
    const el=document.createElement('button')
    el.dataset.for=same?'tie':won?'you':'them'
    el.setAttribute('aria-label','+'+4*p.i+' seconds. '+(same?'Equal checkpoint error':name+' closer at this checkpoint'))
    el.innerHTML='<span>+'+4*p.i+'s</span><b>'+name+'</b>'
    el.disabled=true
    const choose=()=>{if(!el.disabled&&chart.selected!==p.i)chart.select(p.i)}
    el.onclick=choose
    el.onfocus=choose
    el.onpointerenter=e=>{if(e.pointerType==='mouse')choose()}
    return el
  })
  $('checks').replaceChildren(...buttons)
  // Reserve the exact final row height before the first cyan pixel.
  // The summary and verdict remain hidden for the entire sweep.
  inspect(m,decisive)
  $('showProof').toggleAttribute('disabled',true)
  $('breakdown').inert=true
  chart.present(m,decisive,animate,count=>{
    buttons.forEach((b,i)=>b.classList.toggle('lit',i<count))
  },()=>{
    text('matchTitle',title)
    text('leadNote',lead)
    body.dataset.winner=draw?'draw':win?'you':'them'
    delete body.dataset.tracing
    $('showProof').toggleAttribute('disabled',false)
    $('breakdown').inert=false
    buttons.forEach(b=>b.disabled=false)
    land?.(draw?'':win?'SNIPER':'CLEAN')
  })
}
