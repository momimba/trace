import {getWallets} from '@wallet-standard/app'
import {check, equal, localSign, makeKey, pubkey} from '../shared/protocol.mjs'
import {lockApproval,transferApproval,SESSION_SECONDS,TRANSFER_SECONDS} from '../shared/authorization.mjs'
import type {Slot} from './play'

type DeviceKey = Awaited<ReturnType<typeof makeKey>>
type Approval = {key:DeviceKey,owner:string,expires:number,signature:Uint8Array}
type External = {device:false,hasSession:(now:number)=>boolean,session:(now:()=>number)=>Promise<Approval>,
  transfer:(now:()=>number,slot:Slot,to:string,sequence:number)=>Promise<Approval>,
  watch:(changed:()=>void)=>()=>void,assertActive:()=>void}
export type Signer = {address:string,name:string,temporary?:boolean} & (External |
  {device:true,sign:(message:Uint8Array)=>ReturnType<typeof localSign>})
const registry=getWallets()
const chain='solana:devnet'
export const installed=()=>registry.get().filter(w=>w.features['solana:signMessage']
  && w.features['standard:connect'] && w.chains.includes(chain))
const preference='trace.devnet.provider'
export const providerName=(name:string)=>name.trim().replace(/ (mobile|wallet)$/i,'').toLowerCase()
export function preferredProvider(){
  try{
    const name=localStorage.getItem(preference)
    if(name&&['phantom','solflare','backpack','jupiter'].includes(name))return name
  }catch{ /* Storage may be disabled in an in-app browser. */ }
}
export function rememberProvider(signer:Signer){
  try{
    if(signer.device)localStorage.removeItem(preference)
    else localStorage.setItem(preference,providerName(signer.name))
  }catch{ /* A connection still works for the current page. */ }
}
export function onRegistration(check:()=>void){return registry.on('register',check)}
export async function reconnect(){
  const name=preferredProvider()
  const adapter=name&&installed().find(w=>providerName(w.name)===name)
  if(!adapter)return
  // Never retry an untrusted, locked or revoked account interactively.
  return connect(adapter,true).catch(()=>undefined)
}

// The guest key is a real Solana keypair. Its private key is a nonextractable
// browser CryptoKey, separate from the per-round sampling key.
async function persistent(candidate:DeviceKey):Promise<DeviceKey>{
  return new Promise((resolve,reject)=>{
    // Keep the original DB name across the TRACE rebrand. Changing it
    // would silently replace existing players' nonextractable device keys.
    const req=indexedDB.open('draw-tomorrow-devnet',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('wallet')
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(Error('Storage blocked'))
    req.onsuccess=()=>{
      const db=req.result
      const t=db.transaction('wallet','readwrite')
      const store=t.objectStore('wallet')
      const r=store.get('owner')
      r.onsuccess=()=>{if(!r.result)store.add(candidate,'owner')}
      t.oncomplete=()=>{db.close();resolve(r.result||candidate)}
      t.onabort=()=>{db.close();reject(t.error)}
    }
  })
}
export async function deviceWallet():Promise<Signer>{
  const candidate=await makeKey()
  let owner=candidate, temporary=false
  try {owner=await persistent(candidate)}catch{temporary=true}
  return {address:owner.address,name:temporary?'Temporary wallet':'Device wallet',temporary,
    device:true,sign:m=>localSign(owner,m)}
}
export async function connect(w:ReturnType<typeof installed>[number],trusted=false):Promise<Signer>{
  const features=w.features as any
  // Wallet Standard calls this option silent. Phantom calls it onlyIfTrusted.
  const connector=features['standard:connect']
  const {accounts}=trusted?await connector.connect({silent:true,onlyIfTrusted:true}):await connector.connect()
  const account=accounts.find(a=>a.chains.includes(chain))
  check(account,'No devnet account connected')
  const owner=account.address
  const publicKey=await crypto.subtle.importKey('raw',new Uint8Array(pubkey(owner)),'Ed25519',false,['verify'])
  let cached:Approval|undefined,active=true
  const hasSession=(now:number)=>!!cached&&cached.expires*1000>now+12000
  const assertActive=()=>check(active,'Wallet changed. Reconnect and try again.')
  async function approve(now:()=>number,seconds:number,build:(key:string,expires:number)=>Uint8Array){
    const key=await makeKey()
    // Leave room for subsecond ER clock skew. Time comes from the live feed.
    const expires=Math.floor(now()/1000)+seconds-2
    const message=build(key.address,expires)
    assertActive()
    const [result]=await features['solana:signMessage'].signMessage({account,chain,message:message.slice()})
    const signature=new Uint8Array(result.signature)
    check(signature.length===64&&(!result.signedMessage||equal(result.signedMessage,message))
      &&await crypto.subtle.verify('Ed25519',publicKey,signature,message as Uint8Array<ArrayBuffer>),
      'Could not verify the wallet approval. Nothing was sent.')
    assertActive()
    check(expires*1000>now()+3000,'Approval expired. Please try again.')
    return {key,owner,expires,signature}
  }
  return {device:false,name:w.name,address:owner,assertActive,hasSession,
    async session(now){
      assertActive()
      if(!cached||!hasSession(now()))
        cached=await approve(now,SESSION_SECONDS,(key,expires)=>lockApproval(owner,key,expires))
      return cached
    },
    transfer:(now,slot,to,sequence)=>approve(now,TRANSFER_SECONDS,
      (key,expires)=>transferApproval(owner,key,expires,slot,to,sequence)),
    watch(changed){
      const off=features['standard:events']?.on('change',({accounts})=>{
        if(active&&accounts&&!accounts.some(a=>a.address===owner&&a.chains.includes(chain)))changed()
      })
      return ()=>{active=false;cached=undefined;off?.()}
    }
  }
}
