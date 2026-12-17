import {PROGRAM,explorer} from '../shared/protocol.mjs'
import {summarize,netMove,award} from '../shared/ranking.mjs'
import {badge,partners} from './market-icons'
import {icon} from './marks'
import {rankIcon} from './rank'
import {scan,type RecordState,type Slot} from './play'
import {offset} from './plot'

type Row={slot:Slot,record:RecordState}
const $=(id:string)=>document.getElementById(id)!
const count=10
const pct=(score:number)=>(score/100).toFixed(2)+'%'
const address=(s:string)=>s.slice(0,4)+'…'+s.slice(-4)
const serial=(id:number)=>'#'+String(id).padStart(4,'0')
const external=(href:string,label:string)=>'<a target="_blank" rel="noopener noreferrer" href="'+href+'">'+label+'</a>'

export class Board{
  private rows=new Map<number,Row>()
  private loaded=false
  private loading?:Promise<void>
  private lastRead=0
  private recent=false
  private page=0
  private visible=false
  private allowed=true
  private lastHTML=''
  constructor(private wallet:()=>string|undefined,private inspect:(row:Row)=>void){
    $('partners').innerHTML=partners.map(p=>external(p.href,'<img src="'+p.logo+'" alt="'+p.name+'">')).join('')
    $('resources').innerHTML=[
      external(explorer(PROGRAM,'address',true),'Program ID'+icon('link',13)),
      external(explorer(PROGRAM,'address'),'ER Node'+icon('link',13)),
      external('https://github.com/momimba/trace','GitHub'+icon('link',13))
    ].join('')
    for(const id of ['topSnipers','recentRelics'])$(id).onclick=()=>{
      this.recent=id==='recentRelics'
      this.page=0
      this.render()
      if(Date.now()-this.lastRead>8000)void this.refresh()
    }
    $('nextPage').onclick=()=>{this.page++;this.render()}
    $('prevPage').onclick=()=>{this.page--;this.render()}
    $('refreshBoard').onclick=()=>void this.refresh()
    $('leaders').onclick=e=>{
      const button=(e.target as Element).closest<HTMLElement>('[data-relic]')
      const row=button&&this.rows.get(Number(button.dataset.relic))
      if(row&&this.allowed)this.inspect(row)
    }
  }
  start(){
    void this.refresh()
    const refreshVisible=()=>{
      if(this.visible&&!document.hidden&&Date.now()-this.lastRead>12000)void this.refresh()
    }
    new IntersectionObserver(([entry])=>{this.visible=entry.isIntersecting;refreshVisible()})
      .observe($('protocol'))
    document.addEventListener('visibilitychange',refreshVisible)
    setInterval(refreshVisible,15000)
  }
  enable(allowed:boolean){
    if(allowed===this.allowed)return
    this.allowed=allowed
    for(const button of $('leaders').querySelectorAll('button'))button.disabled=!allowed
    $('boardHint').hidden=allowed
  }
  private merge(row:Row){
    const old=this.rows.get(row.slot.id)?.record
    const r=row.record
    if(old&&(r.transfers<old.transfers||r.committed<old.committed||r.accepted<old.accepted||
       (['SCORED','VOID'].includes(old.status)&&old.status!==r.status)))return
    this.rows.set(row.slot.id,{slot:row.slot,record:r})
  }
  observe(row:Row){
    this.merge(row)
    if(this.loaded)this.render()
  }
  // A deep link and the protocol strip can finish reading the very same
  // account in either order. Reuse only a just-validated, complete scan.
  fresh(id:number){
    if(this.loaded&&Date.now()-this.lastRead<5000)return this.rows.get(id)?.record
  }
  async refresh(){
    if(this.loading)return this.loading
    $('refreshBoard').toggleAttribute('disabled',true)
    this.loading=scan(true).then(rows=>{
      for(const row of rows)this.merge(row)
      this.loaded=true
      this.lastRead=Date.now()
      $('syncStatus').textContent='Live on devnet'
      $('syncStatus').className='online'
      this.render()
    }).catch(()=>{
      $('syncStatus').textContent=this.loaded?'Last synced data':'ER unavailable'
      $('syncStatus').className='offline'
      if(!this.loaded)$('leaders').innerHTML='<p class="board-empty">Couldn’t load the ER records. Use refresh to retry.</p>'
    }).finally(()=>{
      $('refreshBoard').toggleAttribute('disabled',false)
      this.loading=undefined
    })
    return this.loading
  }
  milestone(record:RecordState){
    // The +16s refresh runs before the reveal. Never award a podium
    // position on a stale or incomplete board if that read failed.
    return this.loaded&&Date.now()-this.lastRead<8000?award([...this.rows.values()],record):''
  }
  render(){
    $('topSnipers').setAttribute('aria-pressed',String(!this.recent))
    $('recentRelics').setAttribute('aria-pressed',String(this.recent))
    if(!this.loaded)return
    const s=summarize([...this.rows.values()])
    $('minted').textContent=s.top.length.toLocaleString('en-US')
    $('rate').textContent=s.rate===undefined?'—':Number(s.rate.toFixed(2))+'%'
    $('ratio').textContent=s.top.length+' of '+s.complete+' settled rounds'
    $('latency').textContent=s.latency===undefined?'—':s.latency+' ms'
    $('measures').textContent=s.measurements?s.measurements+' client confirmations':'No recorded timings'
    $('topScore').textContent=s.top.length?pct(s.top[0].record.score):'—'
    $('sniper').textContent=s.top.length?serial(s.top[0].slot.id)+' · '+address(s.top[0].record.owner):'No settled scores'
    const rows:Row[]=this.recent?s.recent:s.top
    const pages=Math.max(1,Math.ceil(rows.length/count))
    this.page=Math.max(0,Math.min(pages-1,this.page))
    const start=this.page*count
    $('pagePosition').textContent=(rows.length?start+1:0)+'–'+Math.min(start+count,rows.length)+' of '+rows.length
    $('nextPage').toggleAttribute('disabled',this.page===pages-1)
    $('prevPage').toggleAttribute('disabled',!this.page)
    $('rankLabel').textContent=this.recent?'Relic':'Rank'
    const html=rows.slice(start,start+count).map(({slot,record:r},i)=>{
      const move=netMove(r),rank=start+i+1,you=r.owner===this.wallet()
      const place=this.recent?'data-serial':rank<=3?'data-place="'+rank+'"':''
      return '<button class="leader" data-relic="'+slot.id+'" '+place+' '+(this.allowed?'':'disabled')+'>'+
        '<span class="position">'+(this.recent?serial(slot.id):rankIcon(rank))+'</span>'+
        '<span class="holding">'+badge(r.assetId)+
        '<span class="holder">'+address(r.owner)+(you?'<b>YOU</b>':'')+'</span></span>'+
        '<span class="leader-score">'+pct(r.score)+'</span>'+
        '<b class="grade-badge" data-rank="'+r.grade+'">'+r.grade+'</b>'+
        '<span class="move" data-dir="'+(move>0?'up':move<0?'down':'even')+'">'+offset(move,1)+' bps</span>'+
        '<span class="inspect">Inspect'+icon('right',15)+'</span></button>'
    }).join('')
    const list=$('leaders')
    const next=html||'<p class="board-empty">No scored Relics yet.</p>'
    if(this.lastHTML!==next){
      const current=document.activeElement as HTMLElement
      const focused=list.contains(current)?current.dataset.relic:undefined
      this.lastHTML=next
      list.dataset.page=String(this.page)
      list.innerHTML=next
      if(focused)list.querySelector<HTMLElement>('[data-relic="'+focused+'"]')?.focus({preventScroll:true})
    }
  }
}
