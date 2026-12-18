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
// MagicBlock UpdatePythFeeds carries a signed Pyth envelope followed by
// (feed id, bump) targets in PDA order. The payload is in feed-id order.
// Match both independently. Never use delivery time for a carried price.
const updatePythFeeds=Buffer.from('ae368df2637fb2de','hex')
const solanaEnvelope=Buffer.from('b9011a82','hex')
const pythPayload=Buffer.from('75d3c793','hex')
function batchPoint(b,ix,index,asset){
  const target=ix.accounts.indexOf(index)-3 // payer, Pyth storage, Instructions
  if(target<0||b.length<128||!b.subarray(12,16).equals(solanaEnvelope))return
  const end=12+b.readUInt32LE(8),payload=b.subarray(114,end)
  if(end!==114+b.readUInt16LE(112)||end+6>b.length||
     !payload.subarray(0,4).equals(pythPayload))return
  const count=b.readUInt32LE(end)
  if(count!==ix.accounts.length-3||b.length!==end+4+5*count+2||
     b.readUInt32LE(end+4+5*target)!==asset.id)return
  // Only accept the observed [Price, Exponent, FeedUpdateTimestamp] shape.
  if(payload.length!==14+27*payload[13])return
  for(let off=14;off<payload.length;off+=27){
    if(payload.readUInt32LE(off)!==asset.id)continue
    if(payload[off+4]!==3||payload[off+5]!==0||payload[off+14]!==4||
       payload.readInt16LE(off+15)!==asset.exponent||
       payload[off+17]!==12||payload[off+18]!==1)return
    return {price:Number(payload.readBigInt64LE(off+6)),time:Number(payload.readBigUInt64LE(off+19)/1000n)}
  }
}
export function extract(tx,signature,asset=SOL) {
  if(!tx||tx.meta?.err!==null||tx.transaction.signatures[0]!==signature)return
  const m=tx.transaction.message,index=m.accountKeys.indexOf(asset.feed)
  if(index<0)return
  const ix=m.instructions.find(i=>m.accountKeys[i.programIdIndex]===ORACLE&&i.accounts.includes(index))
  if(!ix)return
  const b=Buffer.from(bs58.decode(ix.data)),header=headers.get(asset.id)
  let sample
  if(b.subarray(0,8).equals(updatePythFeeds)){
    sample=batchPoint(b,ix,index,asset)
  }else if(ix.accounts[1]===index&&header&&b.length===header.length+185&&
           equal(b.subarray(0,header.length),header)&&numberAt(b,header.length)===asset.id){
    sample={price:numberAt(b,header.length+40),time:Number(b.readBigUInt64LE(header.length+32)/1_000_000n)}
  }
  if(sample&&sample.price>0&&sample.price<=100_000_000_000_000&&
     Math.abs(tx.blockTime*1000-sample.time)<2100)return {...sample,slot:tx.slot}
}
async function batch(items,assets){
  if(!items.length)return []
  const payload=items.map(({signature},id)=>({jsonrpc:'2.0',id,method:'getTransaction',
    params:[signature,{encoding:'json',maxSupportedTransactionVersion:0}]}))
  const res=await fetch(ER,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(4200)})
  if(!res.ok)throw Error('History HTTP '+res.status)
  const data=await res.json()
  return data.map(r=>assets.map(a=>extract(r.result,items[r.id]?.signature,a)))
}
async function recent(hype){
  const assets=MARKETS.filter(a=>(a.ticker==='HYPE')===hype)
  const history=await rpc('getSignaturesForAddress',[hype?assets[0].feed:batchIndex,{limit:hype?132:528}],3200)
  const picked=history.filter((r,i)=>!r.err&&i%(hype?3:12)===0)
  const rows=await batch(picked,assets)
  return new Map(assets.map((a,i)=>[a.id,rows.map(row=>row[i]).filter(Boolean).sort((a,b)=>a.time-b.time)]))
}
const warm=new Map()
async function load(hype){
  try{
    if(!warm.has(hype)||Date.now()-warm.get(hype).at>2800)warm.set(hype,{at:Date.now(),data:recent(hype)})
    return await warm.get(hype).data
  }catch(e){
    console.warn('Live history temporarily unavailable',String(e))
    return new Map()
  }
}
export default {
  async fetch(req){
    if(req.method!=='GET')return new Response(null,{status:405})
    const ticker=new URL(req.url).searchParams.get('asset')??'SOL'
    const all=ticker==='all'
    const assets=MARKETS.filter(a=>all||a.ticker===ticker)
    if(!assets.length)return Response.json({error:'Unknown asset'},{status:400})
    const groups=await Promise.all([...new Set(assets.map(a=>a.ticker==='HYPE'))].map(load))
    const history=assets.map(({id:assetId})=>({assetId,samples:groups.find(g=>g.has(assetId))?.get(assetId)??[]}))
    const cache=history.every(h=>h.samples.length)?'public, max-age=1, s-maxage=2':'no-store'
    return Response.json(all?history:history[0],{headers:{'Cache-Control':cache}})
  }
}
