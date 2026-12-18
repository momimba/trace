// Read-only evidence capture. Run from the repository after a full QA pass.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {PublicKey} from '@solana/web3.js'
import {rpc,delay,L1,DLP,REGIONS,devnetOnly} from '../scripts/rpc.mjs'
import {programHash} from '../scripts/tx.mjs'
import {POOL,ER,PROGRAM,programFor,decode,explorer} from '../shared/protocol.mjs'
const root=process.argv[2]||'build/final'
const read=path=>JSON.parse(readFileSync(path))
const matrix=read(root+'/matrix.json')
assert(matrix.every(v=>v.pass)&&matrix.length>0)
const program=programFor(POOL[matrix[0].id-1].address)
const preview=program===PROGRAM
const dest=process.argv[3]||(preview?'qa/finish-evidence/receipts':'phase1/evidence')
mkdirSync(dest,{recursive:true})
const retry=async cb=>{
  let last
  for(const ms of [0,1100,3600,8500]){
    await delay(ms)
    try{return await cb()}catch(e){last=e}
  }
  throw last
}
const query=(url,method,args)=>retry(()=>rpc(url,method,args,12500))
const receipt=(url,sig)=>retry(async()=>{
  const tx=await rpc(url,'getTransaction',[sig,{encoding:'json',maxSupportedTransactionVersion:url===L1?1:0,commitment:'finalized'}])
  assert(tx?.meta&&!tx.meta.err,'Receipt unavailable '+sig)
  assert.equal(tx.transaction.signatures[0],sig)
  return tx
})
const cluster=await retry(()=>devnetOnly('eu'))
const hash=await retry(()=>programHash(new PublicKey(program),'finalized'))
const deploy=['deployment','session-deployment','multi-deployment'].map(f=>read('phase1/evidence/'+f+'.json')).find(d=>d.program===program)
const active=deploy.upgrades?.at(-1)??deploy
assert.equal(hash.hash,active.sha256)
assert.equal(hash.deployedSlot,active.onchain.deployedSlot)
const report={created:new Date().toISOString(),cluster,hash,program,entries:[]}
const extra=root+'/resilience/audit.json'
if(existsSync(extra)){
 const row=read(extra)
 assert(row.pass&&row.before===0&&row.afterBalance===0)
 matrix.push({label:'tab-closed',shape:'recovery',id:row.slot.id,record:row.after,device:'keyboard'})
}
assert(matrix.every(({id})=>programFor(POOL[id-1].address)===program),'Capture each program separately')
for(const {label,shape,device,id,record,transferred,links} of matrix){
  const slot=POOL.find(s=>s.id===id)
  const key=new PublicKey(slot.address)
  const delegate=PublicKey.findProgramAddressSync([Buffer.from('delegation'),key.toBuffer()],DLP)[0]
  const [er,base,history,l1History]=await Promise.all([
    query(ER,'getAccountInfo',[key,{commitment:'confirmed',encoding:'base64'}]),
    query(L1,'getMultipleAccounts',[[key,delegate,record.creator,record.session,(transferred||record).owner],{commitment:'finalized',encoding:'base64'}]),
    query(ER,'getSignaturesForAddress',[key,{limit:70}]),
    query(L1,'getSignaturesForAddress',[key,{limit:25,commitment:'finalized'}])
  ])
  const r=decode(er.value,id)
  assert.equal(r.status,'SCORED')
  for(const [k,v] of Object.entries(transferred||record))if(!['committed','roundMs','transferMs'].includes(k))assert.deepEqual(r[k],v,label+' '+k)
  assert.equal(r.committed,1+r.transfers,'commit not yet complete')
  assert.equal(base.value[0].owner,DLP.toBase58())
  assert.equal(base.value[1].owner,DLP.toBase58())
  assert.equal(new PublicKey(Buffer.from(base.value[1].data[0],'base64').subarray(8,40)).toBase58(),REGIONS.eu)
  assert.equal(er.value.data[0],base.value[0].data[0],'L1 is still catching up for '+id)
  const balances=base.value.slice(2).map(v=>v?.lamports??0)
  assert(balances.every(n=>n===0))
  const ok=history.filter(h=>h.err===null)
  const candidates=ok.filter(h=>h.slot>=r.lockSlot).reverse()
  const txs=[]
  for(let i=0;i<candidates.length;i+=3){
    const group=candidates.slice(i,i+3)
    const settled=await Promise.all(group.map(v=>receipt(ER,v.signature)))
    txs.push(...settled)
  }
  const matching=txs.filter(v=>v.transaction.message.accountKeys.includes(program))
  const event=tag=>matching.find(tx=>tx.meta.logMessages.some(x=>x.startsWith('Program log: '+tag+' |')))
  const signature=key=>event(key)?.transaction.signatures[0]
  const primary={program:explorer(program,'address',true),delegation:explorer(slot.delegation,'tx',true),
    lock:explorer(signature('LOCK')),score:explorer(signature('SCORE')),account:explorer(slot.address,'address'),
    snapshot:explorer(l1History.find(h=>h.err===null).signature,'tx',true)}
  if(r.transfers)primary.transfer=explorer(signature('TRANSFER'))
  if(links)for(const [k,v] of Object.entries(primary)){
    if(k!=='snapshot')assert(links.some(([,url])=>url===v),'Missing link '+k)
  }
  const delegation=await receipt(L1,slot.delegation)
  const snapshot=await receipt(L1,l1History.find(h=>h.err===null).signature)
  report.entries.push({label,shape,device,slot,primary,er,base,history,l1History,balances,state:r,
    txs:matching,delegation,snapshot})
  console.log(label,id,'ER transactions',matching.length,'score',r.score,'version',r.committed,'matched L1','balances',balances)
  writeFileSync(dest+'/verified.json',JSON.stringify(report,null,2)+'\n')
  await delay(700)
}
