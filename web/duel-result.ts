import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {headerText,priceText,proofHTML,saveProof} from './duel-proof'
import {icon} from './marks'
import {badge} from './market-icons'
import type {DuelChart} from './duel-chart'
import type {Match} from './duel-types'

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
    $('proofBody').innerHTML=proofHTML(match)
    $('saveDuel').onclick=()=>saveProof(match)
  }
  return ()=>{if(dialog.open)proof()}
}

export function inspect(m:Match,i:number){
  const r=m.result!
  const {ranking,records}=r
  const {leader,margin}=compareCheckpoints(r).points[i-1]
  const lead=leader===null?'Level on mean error':(leader===m.seat?'You led by ':'Opponent led by ')+marginText(margin)+' bps'
  $('runningLead').className=leader===null?'':leader===m.seat?'your':'their'
  text('runningLead','+'+4*i+'s · '+lead)
  for(const [j,el] of [...$('checks').children].entries())el.setAttribute('aria-pressed',String(j===i-1))
  const error=(seat:number)=>Math.abs(ranking.players[seat].deltas[i-1]).toFixed(4)
  $('pointSummary').innerHTML='<div><small>+'+4*i+'s · SOL/USD</small><b>'+priceText(records[0].actual[i])+'</b></div>'+
    '<div><small>Your error</small><b class="your">'+error(m.seat)+' bps</b></div>'+
    '<div><small>Their error</small><b class="their">'+error(1-m.seat)+' bps</b></div>'
}
export function reveal(m:Match,chart:DuelChart){
  const result=m.result!,{ranking}=result
  const {points,decisive,win,lead}=headerText(result,m.seat)
  const title=ranking.winner===null?'Exact draw':(win?'You won by ':'You lost by ')+marginText(ranking.margin)+' bps'
  text('matchTitle',title)
  text('leadNote',lead)
  document.body.dataset.winner=ranking.winner===null?'draw':win?'you':'them'
  $('roundMeta').innerHTML=pair+'<span>20s duel</span>'
  const value=(seat:number)=>ranking.players[seat].mean.toFixed(3)
  $('meanErrors').innerHTML='<div><span class="your">You</span><strong>'+value(m.seat)+'</strong></div>'+
    '<div><span class="their">Opponent</span><strong>'+value(1-m.seat)+'</strong></div>'+
    '<small>Mean error (bps) · Ranked off-chain</small>'
  $('checks').innerHTML=points.map(p=>{
    const same=p.closest===null,won=p.closest===m.seat
    const name=same?'Tie':won?'You':'Opponent'
    return '<button data-for="'+(same?'tie':won?'you':'them')+'" aria-label="+'+4*p.i+' seconds. '+
      (same?'Equal errors':name+' closer')+'"><span>+'+4*p.i+'s</span><b>'+name+'</b></button>'
  }).join('')
  for(const [i,el] of [...$('checks').querySelectorAll('button')].entries())el.onclick=()=>chart.select(i+1)
  chart.select(decisive)
  return ranking.winner===null?'':win?'SNIPER':'CLEAN'
}
