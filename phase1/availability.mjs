import {fmt, POOL,ACTIVE_POOL,rpc,decode} from '../shared/protocol.mjs'
let rows=[]
for(let i=0;i<POOL.length;i+=75){
  const part=POOL.slice(i,i+75)
  const {value}=await rpc('getMultipleAccounts',[part.map(r=>r.address),fmt],9000)
  rows=rows.concat(value.map((v,j)=>decode(v,part[j].id)))
}
const active=rows.filter(r=>ACTIVE_POOL.some(s=>s.id===r.id))
console.log('Available',active.filter(r=>r.status==='EMPTY').length,'of',active.length,'multi-asset preview rounds')
for(const r of rows.filter(r=>r.status!=='EMPTY'))console.log(r.id,r.status,r.owner,r.t0,r.accepted,r.score,r.grade,r.committed,r.transfers,r.reason)
