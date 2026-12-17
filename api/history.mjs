// Display-only history. SOL, BTC and ETH are co-published with Lazer #4.
// Query that low-noise index, but only decode the selected feed's own
// successful oracle instruction. HYPE is published in a different batch.
import bs58 from 'bs58'
import {ER,ORACLE,rpc,equal,numberAt} from '../shared/protocol.mjs'
import {MARKETS,SOL} from '../shared/markets.mjs'
const batchIndex='4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x'
const prefix=Buffer.from('1c095d965699bc730a000000707974682d6c617a6572','hex')
const headers=new Map(MARKETS.map(asset=>{
  const id=Buffer.from(String(asset.id))
  const size=Buffer.alloc(4)
  size.writeUInt32LE(id.length)
  return [asset.id,Buffer.concat([prefix,size,id])]
}))
export function extract(tx,signature,asset=SOL) {
  if(!tx||tx.meta?.err!==null||tx.transaction.signatures[0]!==signature)return
  const m=tx.transaction.message,index=m.accountKeys.indexOf(asset.feed)
  if(index<0)return
  const ix=m.instructions.find(i=>m.accountKeys[i.programIdIndex]===ORACLE&&i.accounts[1]===index)
  if(!ix)return
  const b=bs58.decode(ix.data),header=headers.get(asset.id)
  if(!header||b.length!==header.length+185||!equal(b.subarray(0,header.length),header))return
  const off=header.length
  if(numberAt(b,off)!==asset.id)return
  const price=numberAt(b,off+40)
  const time=Number(new DataView(b.buffer,b.byteOffset,b.byteLength).getBigUint64(off+32,true)/1_000_000n)
  if(price>0&&Math.abs(tx.blockTime*1000-time)<2100)return {time,price,slot:tx.slot}
}
async function batch(items,assets){
  if(!items.length)return []
  const payload=items.map(({signature},id)=>({jsonrpc:'2.0',id,method:'getTransaction',
    params:[signature,{encoding:'json',maxSupportedTransactionVersion:0}]}))
  const res=await fetch(ER,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(4200)})
  if(!res.ok)throw Error('History HTTP '+res.status)
  const data=await res.json()
  return data.map(r=>assets.map(a=>extract(r.result,items[r.id].signature,a)))
}
async function recent(hype){
  const assets=MARKETS.filter(a=>(a.ticker==='HYPE')===hype)
  let history
  for(let n=0;n<2;n++){
    try {history=await rpc('getSignaturesForAddress',[hype?assets[0].feed:batchIndex,{limit:hype?135:540}],3200);break}
    catch(e){if(n)throw e}
  }
  const picked=history.filter((r,i)=>!r.err&&i%(hype?2:6)===0)
  const settled=await Promise.allSettled([batch(picked.slice(0,45),assets),batch(picked.slice(45),assets)])
  const rows=settled.flatMap(x=>x.status==='fulfilled'?x.value:[])
  return new Map(assets.map((a,i)=>[a.id,rows.map(row=>row[i]).filter(Boolean).sort((a,b)=>a.time-b.time)]))
}
const warm=new Map()
export default {
  async fetch(req){
    if(req.method!=='GET')return new Response(null,{status:405})
    const ticker=new URL(req.url).searchParams.get('asset')??'SOL'
    const asset=MARKETS.find(a=>a.ticker===ticker)
    if(!asset)return Response.json({error:'Unknown asset'},{status:400})
    const hype=asset.ticker==='HYPE'
    try{
      if(!warm.has(hype)||Date.now()-warm.get(hype).at>2800)warm.set(hype,{at:Date.now(),data:recent(hype)})
      const samples=(await warm.get(hype).data).get(asset.id)
      return Response.json({assetId:asset.id,samples},{headers:{'Cache-Control':'public, max-age=1, s-maxage=2'}})
    } catch(e) {
      console.warn('Live history temporarily unavailable',String(e))
      return Response.json({assetId:asset.id,samples:[]},{headers:{'Cache-Control':'no-store'}})
    }
  }
}
