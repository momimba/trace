// The first browser read can start while the app and registry download.
// Keep this module independent of wallets, account lists and transaction code.
import {MARKETS} from './markets.mjs'

export const ER = 'https://devnet-eu.magicblock.app'
export const CLOCK = 'SysvarC1ock11111111111111111111111111111111'
export const fmt = {encoding:'base64',commitment:'processed'}
let seq=0
export async function rpc(method,params=[],timeout=3500,signal=AbortSignal.timeout(timeout)) {
  const id=++seq
  const res=await fetch(ER,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id,method,params}),signal})
  if(!res.ok){
    const retry=res.headers.get('Retry-After')
    const retryAt=retry&&/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry||'')
    throw Object.assign(Error('ER HTTP '+res.status),{status:res.status,retryAt})
  }
  const row=await res.json()
  if(row.error||row.id!==id)throw Error('ER '+method+' '+(row.error?.message??'invalid response'))
  return row.result
}

const keys=[...MARKETS.map(m=>m.feed),CLOCK]
export function quoteBatch(){
  const begin=Date.now(),request=new AbortController()
  const response=rpc('getMultipleAccounts',[keys,fmt],undefined,request.signal)
    .then(({value})=>({value,received:Date.now()}))
  // A preloaded response can fail before the feed has attached its handler.
  // Preserve the original rejection, including rate-limit information.
  response.catch(()=>{})
  return {begin,request,response}
}
