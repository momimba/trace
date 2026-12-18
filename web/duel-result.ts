import {compareCheckpoints,marginText} from '../duel/lead.mjs'
import {proofHTML,saveProof} from './duel-proof'
import {icon} from './marks'
import {badge} from './market-icons'
import type {DuelChart} from './duel-chart'
import type {Match} from './duel-types'
import {bps,VIEW} from './plot'
import {bpsText,deltaText} from '../shared/display.mjs'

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
    const body=$('proofBody'),pos=dialog.scrollTop
    // Finalization can add record links while someone is reading a proof.
    const expanded=dialog.open&&!!body.querySelector('details[open]')
    const active=body.contains(document.activeElement)?document.activeElement:null
    const target=active?.closest('a')?.href
    const focus=active?.tagName==='SUMMARY'?'summary':active?.id?'#'+active.id:''
    const copied=active?.getAttribute('data-copy')
    body.innerHTML=proofHTML(match)
    if(expanded)body.querySelector('details')!.open=true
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
          const range=document.createRange()
          range.selectNodeContents(field)
          const selection=window.getSelection()
          selection?.removeAllRanges();selection?.addRange(range)
          button.textContent='Selected'
        }
      }
    }
    $('saveDuel').onclick=()=>saveProof(match)
    if(active){
      const el=target?[...body.querySelectorAll('a')].find(a=>a.href===target):
        copied?[...body.querySelectorAll<HTMLButtonElement>('[data-copy]')].find(b=>b.dataset.copy===copied):
        focus?body.querySelector<HTMLElement>(focus):null
      el?.focus({preventScroll:true})
    }
    dialog.scrollTop=pos
  }
  return ()=>{if(dialog.open)proof()}
}

export function inspect(m:Match,i:number){
  const r=m.result!
  const {ranking,records}=r
  const {leader,margin}=compareCheckpoints(r).points[i-1]
  const time='+'+4*i+'s'
  for(const [j,el] of [...$('checks').children].entries())el.setAttribute('aria-pressed',String(j===i-1))
  const error=(seat:number)=>bpsText(ranking.players[seat].deltas[i-1])
  const move=bps(records[0].actual[i],records[0].actual[0])
  const stat=(seat:number,name:string,value:string)=>'<b class="'+(seat===m.seat?'your':'their')+'">'+
    '<span>'+name+'</span> <strong>'+value+' bps</strong></b>'
  const lead=leader===null?'<b>Level</b>':stat(leader,leader===m.seat?'You by':'Opponent by',marginText(margin))
  $('pointSummary').innerHTML='<div class="checkpoint-error"><small>Error at '+time+'</small><div role="group" aria-label="Errors at '+time+'">'+
    stat(m.seat,'You',error(m.seat))+stat(1-m.seat,'Opponent',error(1-m.seat))+'</div></div>'+
    '<div class="checkpoint-lead"><small>Lead through '+time+'</small>'+lead+
    (Math.abs(move)>VIEW?'<small>SOL/USD '+deltaText(move)+' bps</small>':'')+'</div>'
}

// A single timeline owns the cyan clip, the five markers and the verdict.
// Later snapshot receipts only update the proof panel.
export function reveal(m:Match,chart:DuelChart,animate=false,land?:(grade:string)=>void){
  const result=m.result!,{ranking}=result
  const {points,focus}=compareCheckpoints(result)
  const draw=ranking.winner===null,win=ranking.winner===m.seat
  const title=draw?'Draw':(win?'You won by ':'You lost by ')+marginText(ranking.margin)+' bps'
  const body=document.body
  delete body.dataset.winner
  body.dataset.tracing='true'
  text('matchTitle','Comparing lines…')
  text('leadNote','')
  $('roundMeta').innerHTML=pair+'<span>20s duel</span>'
  const players=[ranking.players[m.seat],ranking.players[1-m.seat]]
  $('meanErrors').innerHTML='<thead><tr><td></td><th scope="col" class="your">You</th>'+
    '<th scope="col" class="their">Opponent</th></tr></thead><tbody>'+
    '<tr><th scope="row">Mean error</th>'+players.map(p=>'<td>'+bpsText(p.mean)+'<small> bps</small></td>').join('')+'</tr></tbody>'
  const buttons=points.map(p=>{
    const same=p.closest===null,won=p.closest===m.seat
    const closer=same?'Equal checkpoint error':won?'You were closer':'Opponent was closer'
    const el=document.createElement('button')
    el.dataset.for=same?'tie':won?'you':'them'
    el.setAttribute('aria-label','+'+4*p.i+' seconds. '+closer)
    el.innerHTML='<span>+'+4*p.i+'s</span>'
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
  inspect(m,focus)
  $('showProof').toggleAttribute('disabled',true)
  $('breakdown').inert=true
  chart.present(m,focus,animate,count=>{
    buttons.forEach((b,i)=>b.classList.toggle('lit',i<count))
  },()=>{
    text('matchTitle',title)
    body.dataset.winner=draw?'draw':win?'you':'them'
    delete body.dataset.tracing
    $('showProof').toggleAttribute('disabled',false)
    $('breakdown').inert=false
    buttons.forEach(b=>b.disabled=false)
    land?.(draw?'':win?'SNIPER':'CLEAN')
  })
}
