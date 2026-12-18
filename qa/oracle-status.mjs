// Read-only drift check for the four TRACE feeds. This never selects a new
// region for gameplay. Base-layer timestamps are delegated snapshots only.
import {MARKETS} from '../shared/markets.mjs'
import {ER,fmt,point,isPriceAccount,numberAt} from '../shared/protocol.mjs'
import {DLP,L1,erUrl,rawData,delay} from '../scripts/rpc.mjs'

const endpoints=[ER,erUrl('us'),'https://devnet-router.magicblock.app',L1]
const keys=MARKETS.map(m=>m.feed)
async function sample(url){
  const row={sent:Date.now()}
  try{
    const response=await fetch(url,{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(6000),
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getMultipleAccounts',params:[keys,fmt]})
    })
    row.http=response.status
    const raw=await response.text()
    row.received=Date.now()
    if(!response.ok)throw Error('HTTP '+response.status)
    const {result,error}=JSON.parse(raw)
    if(error)throw Error(error.code+' '+error.message)
    row.slot=result.context.slot
    row.feeds=MARKETS.map(m=>{
      const info=result.value[keys.indexOf(m.feed)]
      try{
        const data=rawData(info)
        const delegated=url===L1&&info.owner===DLP.toBase58()
        // Never pass delegated account bytes as a verified oracle quote.
        const publish=delegated&&isPriceAccount(data,m.feed,m.exponent)
          ?numberAt(data,93):point(info,m.id).publish
        return {ticker:m.ticker,bytes:data.length,delegated,publish,age:(row.received-publish*1000)/1000}
      }catch(e){return {ticker:m.ticker,error:info?e.message:'Account missing'}}
    })
  }catch(e){row.error=e.name+' '+e.message}
  return row
}
async function watch(url){
  const socket=new WebSocket(url.replace('https:','wss:'))
  const stream={subscriptions:0,errors:[],frames:Object.fromEntries(MARKETS.map(m=>[m.ticker,0]))}
  const tickers=new Map()
  socket.onopen=()=>keys.forEach((key,i)=>socket.send(JSON.stringify({
    jsonrpc:'2.0',id:i+1,method:'accountSubscribe',params:[key,fmt]
  })))
  socket.onerror=e=>stream.errors.push(e.message||'WebSocket error')
  socket.onclose=e=>stream.errors.push('Closed '+e.code)
  socket.onmessage=e=>{
    const msg=JSON.parse(e.data)
    if(msg.error)stream.errors.push({ticker:MARKETS[msg.id-1]?.ticker,...msg.error})
    else if(msg.id){
      tickers.set(msg.result,MARKETS[msg.id-1].ticker)
      stream.subscriptions++
    }else if(msg.method==='accountNotification'){
      const ticker=tickers.get(msg.params.subscription)
      if(ticker)stream.frames[ticker]++
    }
  }
  await delay(10500)
  if(socket.readyState===WebSocket.CONNECTING)stream.errors.push('WebSocket handshake timeout')
  socket.onclose=socket.onerror=null
  socket.close()
  return stream
}
const probes=await Promise.all(endpoints.map(async url=>{
  const socket=watch(url)
  const first=await sample(url)
  await delay(10000)
  const last=await sample(url)
  return {url,first,last,socket:await socket}
}))
if(process.argv.includes('--json'))console.log(JSON.stringify(probes,null,2))
else for(const {url,first,last,socket} of probes){
  console.log(url,'HTTP',first.http,last.http,new Date(last.received??last.sent).toISOString())
  if(first.error||last.error)console.log('RPC',first.error,last.error)
  console.table(MARKETS.map(({ticker},i)=>{
    const a=first.feeds?.[i],b=last.feeds?.[i]
    return {ticker,start:a?.publish,publish_ts:b?.publish,age_s:b?.age,
      advanced_s:a?.publish&&b?.publish?b.publish-a.publish:undefined,
      websocket:socket.frames[ticker],source:a?.error||b?.error||(b?.delegated?'delegated snapshot':b?'ER':'unavailable')}
  }))
  console.log('WebSocket subscriptions',socket.subscriptions,'errors',socket.errors)
}
