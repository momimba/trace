import {POOL, ACTIVE_POOL, PROGRAM, programFor, supportsMessages, fmt, check, decode, read, rpc, latest, sendWire, lockData, sampleData, message,
  transferData, makeKey, localSign, commitRelic, pause} from '../shared/protocol.mjs'
import {authorizedMessage} from '../shared/authorization.mjs'
import type {LiveFeed} from './feed'
import type {Signer} from './wallet'
export type Slot=typeof POOL[number]
export type RecordState=ReturnType<typeof decode>
type Key=Awaited<ReturnType<typeof makeKey>>
type Tx=Awaited<ReturnType<typeof localSign>>
export type Receipt={lock?:string,score?:string,transfer?:string,commit?:string,void?:string}
export type Game={slot:Slot, record:RecordState, signatures:Receipt, inspecting?:boolean,confirming?:boolean,
  observed?:number[],sent?:{from:string,sequence:number,signature:string,ms:number}}
type Reporter=Key|Extract<Signer,{device:true}>
// First broadcast to first validated ER state transition, including retries.
// A suspended tab cannot supply a reliable sample. Leave that cell missing.
function elapsed(start:number){
  const ms=Math.round(performance.now()-start)
  return ms>0&&ms<=60000?ms:0
}

async function retry<T>(action:(attempt:number)=>Promise<T>,limit=3):Promise<T>{
  for(let n=0;;n++){
    try {return await action(n)}
    catch(e){if(n>=limit-1)throw e;await pause(120*(2**n))}
  }
}
// Wallet opens and the initial standings read can overlap. Share the raw
// finalized responses only while in flight. Leave room for quotes and locks.
async function inventory(){
  const size=75,parallel=5
  const finalized={...fmt,commitment:'finalized'}
  const rows:{slot:Slot,info:unknown}[]=[]
  for(let offset=0;offset<POOL.length;offset+=parallel*size){
    const groups:Slot[][]=[]
    for(let i=offset;i<Math.min(POOL.length,offset+parallel*size);i+=size)groups.push(POOL.slice(i,i+size))
    const batch=await Promise.all(groups.map(async slots=>{
      const addresses=slots.map(s=>s.address)
      const {value}=await retry(n=>rpc('getMultipleAccounts',[addresses,finalized],n?18000:7000),2)
      return slots.map((slot,i)=>({slot,info:value[i]}))
    }))
    rows.push(...batch.flat())
  }
  return rows
}
let reading:ReturnType<typeof inventory>|undefined
export async function scan(complete=false){
  reading??=inventory().finally(()=>{reading=undefined})
  const rows=await reading
  const records:{slot:Slot,record:RecordState}[]=[]
  // Checking hundreds of receipts in one task can block chart frames.
  // Yield between small groups, keeping the complete result in serial order.
  for(const [index,{slot,info}] of rows.entries()){
    if(index%48===0&&!globalThis.document?.hidden)await pause(0)
    try{records.push({slot,record:decode(info,slot.id)})}
    catch(error){if(complete)throw error}
  }
  return records
}
async function available(){
  // Allocate in serial order so a new Relic sorts above earlier rounds.
  for(let offset=0;offset<ACTIVE_POOL.length;offset+=75){
    const candidates=ACTIVE_POOL.slice(offset,offset+75)
    const {value}=await retry(()=>rpc('getMultipleAccounts',[candidates.map(s=>s.address),fmt]))
    const idx=value.findIndex((v,i)=>v&&decode(v,candidates[i].id).status==='EMPTY')
    if(idx!==-1)return candidates[idx]
  }
  throw Error('All sponsored devnet rounds have been used.')
}
// Only race read-only preparation. A late read cannot sign or broadcast a
// lock, and an already submitted transaction still uses normal recovery.
async function lockInputs(next:Promise<Slot>|undefined,refresh?:Promise<void>){
  const empty=async()=>{
    if(!next)return available()
    const slot=await next
    return (await retry(()=>read(slot))).status==='EMPTY'?slot:available()
  }
  let timer=0
  const deadline=new Promise<never>((_,reject)=>{
    timer=window.setTimeout(()=>reject(new DOMException('ER preparation timed out','TimeoutError')),2000)
  })
  try{
    return await Promise.race([Promise.all([makeKey(),retry(latest),empty(),refresh]),deadline])
  }finally{window.clearTimeout(timer)}
}
export const slotById=(id:number)=>POOL.find(s=>s.id===id)
export async function signaturesFor(game:Game){
  const r=game.record
  const items=await rpc('getSignaturesForAddress',[game.slot.address,{limit:70}])
  const success=items.filter(x=>x.err===null)
  const sig=(slot:number)=>success.find(x=>x.slot===slot)?.signature
  const result={...game.signatures}
  if(sig(r.lockSlot))result.lock=sig(r.lockSlot)
  if(r.status==='SCORED'&&sig(r.slots[5]))result.score=sig(r.slots[5])
  if(r.status==='VOID')result.void=sig(r.slots[r.accepted]||r.lockSlot)
  const changes=success.filter(x=>x.slot>r.slots[5]&&r.status==='SCORED').slice(0,6)
  const receipts=await Promise.allSettled(changes.map(item=>rpc('getTransaction',[
    item.signature,{encoding:'json',maxSupportedTransactionVersion:0}]).then(tx=>({tx,item}))))
  for(const entry of receipts){
    if(entry.status!=='fulfilled')continue
    const {item,tx}=entry.value
    if(!tx||tx.meta.err)continue
    const has=(label:string)=>tx.meta.logMessages.some(x=>x.includes(label+' |'))
    if(has('TRANSFER')&&!result.transfer)result.transfer=item.signature
    if(has('COMMIT')&&!result.commit)result.commit=item.signature
  }
  return result
}
async function confirmed(slot:Slot,tx:Tx,predicate:(s:RecordState)=>boolean,done=()=>false){
  const start=performance.now()
  for(let step=0;step<24&&performance.now()-start<10000;step++){
    if(done())break
    if(step===0||step===4||step===11){
      void sendWire(tx).catch(()=>{})
    }
    await pause(step?160:120)
    if(done())break
    const result=await read(slot).catch(()=>null)
    if(result&&predicate(result))return result
  }
  throw Error('Could not confirm on ER. Check the receipt before retrying.')
}
export class Player {
  constructor(public feed:LiveFeed,public update:(g:Game)=>void,public stalled:()=>void){}
  game?:Game
  get selectedRelic(){return this.game?.inspecting?this.game:undefined}
  private next?:Promise<Slot>
  private run=0
  private sampler?:Key
  private submitted=new Map<number,number>()
  private sending?:{game:Game,from:string,to:string,sequence:number,signature:string,start:number}
  private finalizing=false
  private fallbackAt=0
  private timeoutFlag=false
  private poll?:number
  private currentAt=0
  private saving=new Set<string>()
  prepare(){
    if(!this.next){
      const request=this.next=available()
      request.catch(()=>{if(this.next===request)this.next=undefined})
    }
  }
  reset(){
    this.run++
    this.feed.watch()
    window.clearInterval(this.poll)
    this.game=undefined
    this.sampler=undefined
    this.submitted.clear()
    this.sending=undefined
    this.timeoutFlag=false
    this.finalizing=false
    this.fallbackAt=0
    this.currentAt=0
  }
  private accept(r:RecordState,run:number){
    const g=this.game
    if(!g||run!==this.run||g.slot.id!==r.id||r.status==='EMPTY')return
    const old=g.record
    if(old.creator!==r.creator||old.session!==r.session||old.assetId!==r.assetId||r.accepted<old.accepted||
       r.transfers<old.transfers||r.committed<old.committed||
       (old.status!=='LOCKED'&&r.status!==old.status))return
    if(old.status==='SCORED'&&(r.score!==old.score||r.grade!==old.grade||r.t0!==old.t0||r.slots[5]!==old.slots[5]))return
    this.currentAt=Date.now()
    const changed=r.accepted!==old.accepted||r.status!==old.status||r.transfers!==old.transfers||
      r.committed!==old.committed||this.timeoutFlag
    if(r.transfers!==old.transfers){
      const request=this.sending
      g.sent=request?.game===g&&request.sequence===r.transfers&&request.to===r.owner?
        {from:request.from,sequence:r.transfers,signature:request.signature,ms:elapsed(request.start)}:undefined
      g.signatures.transfer=g.sent?.signature
      g.signatures.commit=undefined
    }
    if(g.observed&&r.accepted>old.accepted){
      const start=this.submitted.get(r.accepted-1)
      if(start!==undefined)g.observed[r.accepted]=elapsed(start)
      this.submitted.delete(r.accepted-1)
    }
    this.timeoutFlag=false
    g.record=r
    if(r.status==='SCORED'&&old.status==='LOCKED'){
      // Show the fifth hit immediately. Only a separate, finalized ER read
      // can release a live round into the result screen.
      g.confirming=true
      void this.confirmScore(g,run)
    }
    if(r.status==='SCORED'&&old.status==='LOCKED'&&this.sampler&&g.observed){
      void this.commit(this.sampler,g.observed).catch(()=>{})
      this.sampler=undefined
    }
    if(changed)this.update(g)
    if(r.status!=='LOCKED'&&!this.finalizing){
      this.finalizing=true
      window.clearInterval(this.poll)
      void this.receipts()
    }
  }
  private async confirmScore(g:Game,run:number){
    const expected=g.record
    try{
      await retry(async()=>{
        if(this.run!==run)return
        const final=await read(g.slot,'finalized')
        check(final.status==='SCORED'&&final.session===expected.session&&final.t0===expected.t0&&
          final.slots[5]===expected.slots[5]&&final.score===expected.score&&final.grade===expected.grade)
      },5)
    }catch{
      if(this.run===run&&this.game===g)this.stalled()
      return
    }
    if(this.run!==run||this.game!==g)return
    g.confirming=false
    this.update(g)
  }
  async receipts(){
    const g=this.game
    if(!g)return
    const transferCount=g.record.transfers
    const proof=await retry(()=>signaturesFor(g),2).catch(()=>null)
    if(g===this.game&&proof&&transferCount===g.record.transfers){
      Object.assign(g.signatures,proof)
      this.update(g)
    }
  }
  private observe(g:Game){
    const run=this.run
    this.game=g
    this.feed.watch(g.slot,r=>this.accept(r,run))
    this.update(g)
    this.accept(g.record,run)
    if(g.record.status!=='LOCKED')return
    let reading=false
    this.poll=window.setInterval(()=>{
      if(run!==this.run||g.record.status!=='LOCKED')return
      const elapsed=this.feed.now()/1000-g.record.t0-g.record.accepted*4
      if(!reading&&(Date.now()-this.currentAt>1250||elapsed>0.65)){
        reading=true
        void read(g.slot).then(r=>this.accept(r,run)).catch(()=>{}).finally(()=>{reading=false})
      }
      if(elapsed>3.1&&this.fallbackAt!==g.record.accepted+1){
        this.fallbackAt=g.record.accepted+1
        void this.expire(g).catch(()=>{})
      }
      if(elapsed>8&&!this.timeoutFlag){
        this.timeoutFlag=true
        window.clearInterval(this.poll)
        this.stalled()
      }
    },360)
  }
  // An overdue round is voided by the program against Clock and the live
  // account. Never display a local timeout as a confirmed VOID.
  private async expire(g:Game){
    const index=g.record.accepted
    const key=await makeKey()
    const tx=await localSign(key,message(key.address,g.slot.address,await latest(),sampleData(index),undefined,g.record.assetId))
    const state=await confirmed(g.slot,tx,r=>r.status!=='LOCKED'||r.accepted>index)
    if(g===this.game)this.accept(state,this.run)
  }
  // The Wallet scan has already decoded and validated this account. Switch
  // synchronously, then refresh ownership in case another device sent it.
  inspect(slot:Slot,record:RecordState){
    check(record.id===slot.id&&record.status==='SCORED','Relic unavailable.')
    this.reset()
    const run=this.run
    this.observe({slot,record,signatures:{},inspecting:true})
    void retry(()=>read(slot),2).then(r=>this.accept(r,run)).catch(()=>{})
  }
  async open(slot:Slot,fromScan?:()=>RecordState|undefined){
    const run=this.run
    const r=await retry(async()=>fromScan?.()??read(slot,'finalized'))
    if(run!==this.run)return
    check(r.status!=='EMPTY','This round has not started.')
    this.reset()
    this.observe({slot,record:r,signatures:{},inspecting:r.status==='SCORED'})
    if(r.status==='LOCKED')void this.receipts()
  }
  pending(){
    try{return JSON.parse(sessionStorage.getItem('pending')||'null')}catch{return null}
  }
  async recover(){
    const marker=this.pending()
    if(!marker)return false
    const slot=slotById(marker.id)
    if(!slot)return false
    const r=await retry(()=>read(slot,'finalized'),2)
    if(r.status==='EMPTY'||r.creator!==marker.owner||r.session!==marker.session)return false
    this.reset()
    this.observe({slot,record:r,signatures:{lock:marker.signature}})
    try{sessionStorage.removeItem('pending')}catch{}
    return true
  }
  async lock(owner:Signer,center:number,stroke:number[]){
    if(this.pending()&&await this.recover())return
    this.reset()
    const assetId=this.feed.asset.id
    // Approve once per connected session. Pick a fresh ER hash *after* the
    // wallet popup. Each round still gets an independent sampling key.
    const approving=!owner.device&&!owner.hasSession(this.feed.now())
    const signer=owner.device?owner:await owner.session(()=>this.feed.now())
    // Phantom can suspend both transports without a visibility event.
    // Start the batch immediately on return, in parallel with fresh ER reads.
    const refresh=approving?this.feed.resume():undefined
    const next=this.next
    this.next=undefined
    const [session,hash,slot]=await lockInputs(next,refresh)
    const data=lockData(session.address,center,stroke)
    const tx='sign' in signer?await signer.sign(message(owner.address,slot.address,hash,data,undefined,assetId)):
      await localSign(signer.key,authorizedMessage(signer.key.address,slot,hash,data,signer,undefined,assetId))
    // The pair (stroke, center) encodes the exact relative drawing. The
    // program applies that ratio to its own sample 0, even after a slow
    // wallet approval. Only broadcast when the selected feed is fresh.
    if(!this.feed.canLock)void this.feed.poll()
    const until=performance.now()+900
    while(!this.feed.canLock&&performance.now()<until)await pause(40)
    check(this.feed.canLock&&this.feed.asset.id===assetId,'Wait for a fresh oracle update, then lock again.')
    if(!owner.device)owner.assertActive()
    const marker={id:slot.id,owner:owner.address,session:session.address,signature:tx.signature}
    try{sessionStorage.setItem('pending',JSON.stringify(marker))}catch{}
    // A getAccountInfo timeout must not block T0. Race the subscription and
    // HTTP for the signed lock, then retire the losing wait.
    let complete=false
    const viaWS=new Promise<RecordState>(resolve=>this.feed.watch(slot,r=>{
      if(!complete&&r.status!=='EMPTY')resolve(r)
    }))
    const sentAt=performance.now()
    const viaHTTP=confirmed(slot,tx,r=>r.status!=='EMPTY',()=>complete)
    const record=await Promise.race([viaWS,viaHTTP]).finally(()=>{
      complete=true
      this.feed.watch()
    })
    if(record.creator!==owner.address||record.session!==session.address){
      this.next=undefined
      throw Error('Someone locked that slot first. Tap Lock again.')
    }
    check(record.assetId===assetId&&record.center===center&&stroke.every((p,i)=>record.stroke[i]===p),'Prediction mismatch')
    try{sessionStorage.removeItem('pending')}catch{}
    this.sampler=session
    this.observe({slot,record,signatures:{lock:tx.signature},observed:[elapsed(sentAt),0,0,0,0,0,0]})
    if(record.status==='LOCKED')void this.crank(session,this.run,hash).catch(()=>{})
  }
  private async crank(key:Key,run:number,lockHash:string){
    const g=this.game!
    // Reuse the still-valid ER blockhash to avoid another blocking network
    // round trip before T0.
    const hash=await Promise.race([latest().catch(()=>lockHash),pause(240).then(()=>lockHash)])
    const tick=(i:number,h:string)=>localSign(key,message(key.address,g.slot.address,h,sampleData(i),undefined,g.record.assetId))
    const signed=await Promise.all(Array.from({length:6},(_,i)=>tick(i,hash)))
    if(run!==this.run)return
    const body=JSON.stringify({id:g.slot.id,hash,wires:signed.map(t=>t.wire)})
    void retry(async()=>{
      const response=await fetch('/api/crank',{method:'POST',headers:{'Content-Type':'application/json'},
        body,keepalive:true,signal:AbortSignal.timeout(5500)})
      check(response.ok&&(await response.json()).ok,'ER backup unavailable')
    },2).catch(()=>{})
    for(let i=0;i<=5;i++){
      const target=(g.record.t0+i*4)*1000
      await pause(this.feed.clock.until(target+180))
      if(run!==this.run||g.record.status!=='LOCKED')return
      if(g.record.accepted>i)continue
      // The scheduled backup sends the very same signed message. Only
      // measure foreground dispatches, never substitute a target timestamp.
      for(let attempt=0;attempt<3;attempt++){
        if(run!==this.run||g.record.status!=='LOCKED')return
        if(g.record.accepted>i)break
        const tx=attempt===2?await tick(i,await latest().catch(()=>hash)):signed[i]
        if(!attempt&&this.feed.now()<target+700)this.submitted.set(i,performance.now())
        void sendWire(tx).catch(()=>{})
        await pause(160)
        if(run===this.run&&g.record.accepted===i)
          void read(g.slot).then(r=>this.accept(r,run)).catch(()=>{})
        await pause(240)
      }
    }
  }
  async commit(signer?:Reporter,ms?:number[]){
    const g=this.game
    if(!g||g.record.status!=='SCORED'||g.record.committed>g.record.transfers)return
    const version=g.record.transfers+1
    const identity=g.slot.id+'-'+version
    if(this.saving.has(identity))return
    this.saving.add(identity)
    try {
      if(!signer)await pause(950)
      for(let i=0;i<2;i++){
        const current=await read(g.slot).catch(()=>null)
        if(current&&current.committed>=version)break
        if(current&&current.transfers+1!==version)break
        const observation=signer&&ms&&programFor(g.slot.address)===PROGRAM?{version,signer,ms}:undefined
        await commitRelic(g.slot,observation).catch(()=>{})
        await pause(1300)
      }
      const state=await read(g.slot)
      if(this.game===g)this.accept(state,this.run)
    }finally{
      this.saving.delete(identity)
    }
  }
  async transfer(owner:Signer,to:string){
    const g=this.game!
    const prior=await retry(()=>read(g.slot))
    check(prior.owner===owner.address&&prior.status==='SCORED','Only the current owner can transfer.')
    const data=transferData(prior.transfers)
    let tx:Tx,reporter:Reporter
    if(owner.device){
      reporter=owner
      tx=await owner.sign(message(owner.address,g.slot.address,await retry(latest),data,to))
    }else{
      check(supportsMessages(g.slot.address),'This older Relic requires a direct owner signature. Wallet messages only work for new rounds.')
      // A gameplay approval cannot transfer. This signature is for one exact
      // recipient, Relic, transfer sequence and short-lived relay key.
      const approval=await owner.transfer(()=>this.feed.now(),g.slot,to,prior.transfers)
      void this.feed.resume()
      reporter=approval.key
      const msg=authorizedMessage(approval.key.address,g.slot,await retry(latest),data,approval,to)
      tx=await localSign(approval.key,msg)
      owner.assertActive()
    }
    const run=this.run
    this.sending={game:g,from:owner.address,to,sequence:prior.transfers+1,signature:tx.signature,start:performance.now()}
    try{
      const next=await confirmed(g.slot,tx,r=>r.transfers>prior.transfers)
      check(next.owner===to&&next.transfers===prior.transfers+1,'Ownership changed. Reopen this Relic.')
      this.accept(next,run)
      if(this.game===g&&g.sent)void this.commit(reporter,[g.sent.ms]).catch(()=>{})
      return tx.signature
    }finally{this.sending=undefined}
  }
}
