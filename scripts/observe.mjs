import { erUrl, FEED, ORACLE, delay } from './rpc.mjs'
import { readFileSync } from 'node:fs'

// Subscriptions accelerate observation only. The program always reads the
// canonical oracle account on the ER. HTTP account reads provide a fallback.
export function observe(region,state,handler) {
  const subs = new Set()
  const ws = new WebSocket(erUrl(region).replace('https:', 'wss:'))
  const fmt={encoding:'base64',commitment:'processed'}
  const requests=[
    ['accountSubscribe',[String(state),fmt]],
    ['logsSubscribe',[{mentions:[String(state)]},{commitment:'processed'}]],
    ['accountSubscribe',[String(FEED),fmt]]
  ]
  ws.addEventListener('open',()=>{
    for (const [i,[method,params]] of requests.entries()) {
      ws.send(JSON.stringify({jsonrpc:'2.0',id:i+1,method,params}))
    }
  })
  ws.addEventListener('error',()=>handler('warning','ER subscription error'))
  ws.addEventListener('message',({data})=>{
    const msg=JSON.parse(data)
    if(msg.error){handler('warning',msg.error);return}
    if(msg.id){subs.add(msg.id); handler('subscribed',msg.id);return}
    const result=msg.params?.result
    if(!result?.value)return
    if(msg.method==='logsNotification') handler('logs',result)
    else if(result.value.owner===String(ORACLE)) handler('oracle',result)
    else handler('state',result)
  })
  return {subs,close:()=>ws.close()}
}
if(import.meta.main) {
  const doc=JSON.parse(readFileSync('evidence/delegation.json'))
  const started=Date.now(), rows=[]
  const listener=observe(doc.region,doc.state,(type,x)=>{
    if(type==='oracle') {
      const feed=Buffer.from(x.value.data[0],'base64')
      rows.push({received:Date.now(),publish:Number(feed.readBigInt64LE(93)),slot:x.context.slot})
    } else console.log(type,x)
  })
  await delay(8000)
  listener.close()
  const gaps=rows.slice(1).map((r,i)=>r.received-rows[i].received)
  console.log('events',rows.length,'ms',Date.now()-started,'max gap',Math.max(...gaps),'first',rows[0],'last',rows.at(-1))
}
