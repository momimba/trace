import {DuelChart} from '../web/duel-chart.ts'
import {inspect,mountProof,reveal} from '../web/duel-result.ts'
import {mountShare} from '../web/duel-card.ts'

const $=id=>document.getElementById(id)
const captures=JSON.parse($('captures').textContent)
const round=$('round'),perspective=$('perspective')
let m
const chart=new DuelChart($('duelChart'),undefined,()=>{},i=>inspect(m,i))
mountProof(()=>m)
const refreshShare=mountShare(()=>m)
const labels={rc:'Candidate','judge-live':'Judging QA','public-90631d':'Public · 90631D','release-qa':'Release · wide move',gate:'Gate',local:'Local',away:'WebKit'}
for(const [i,c] of captures.entries()){
  const label=labels[c.name]??c.name.replace('guest-','Duel ').replace('series-','Trial ')
  round.add(new Option(label,String(i)))
  if(c.name==='rc')round.value=String(i)
}
for(const id of ['roundClock','playControls','opponentStatus'])$(id).hidden=true
for(const id of ['meanErrors','rivalKey','showProof','breakdown'])$(id).hidden=false
function render(){
  const {scope,result}=captures[Number(round.value)]
  const seat=Number(perspective.value)
  // The offline builder audits each signed capture before embedding it.
  m={scope,seat,phase:'result',result,mine:result.locks[seat].offsets,receiptsVerified:true}
  const time=new Date(result.records[0].t0*1000).toISOString().slice(11,19)
  $('readout').textContent='Devnet replay · '+time+' UTC · Read only'
  document.body.dataset.capture=captures[Number(round.value)].name
  reveal(m,chart,!matchMedia("(prefers-reduced-motion: reduce)").matches)
  refreshShare()
}
round.onchange=perspective.onchange=render
document.fonts.ready.then(render)
