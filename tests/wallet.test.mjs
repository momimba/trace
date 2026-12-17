import {test} from 'node:test'
import assert from 'node:assert/strict'
import {connect} from '../web/wallet.ts'
import {ACTIVE_POOL,makeKey} from '../shared/protocol.mjs'
import {lockApproval,transferApproval,SESSION_SECONDS,TRANSFER_SECONDS} from '../shared/authorization.mjs'

// No network, extensions, or persistent secrets. The device clock is advanced
// explicitly so expiry and a late wallet reply are deterministic.
async function fixture(){
  const owner=await makeKey()
  const chain='solana:devnet',account={address:owner.address,chains:[chain]}
  const messages=[]
  let time=1800000000000,change
  const wallet={name:'Phantom',features:{
    'standard:connect':{connect:async()=>({accounts:[{chains:['solana:mainnet']},account]})},
    'standard:events':{on:(event,fn)=>{
      assert.equal(event,'change')
      change=fn
      return ()=>{change=undefined}
    }},
    'solana:signTransaction':{signTransaction:()=>assert.fail('External transaction request')},
    'solana:signMessage':{signMessage:async request=>{
      assert.equal(request.account,account)
      assert.equal(request.chain,chain)
      assert(!('transaction' in request))
      const {message}=request
      messages.push(message.slice())
      const signature=new Uint8Array(await crypto.subtle.sign('Ed25519',owner.key,message))
      const result={signedMessage:message,signature}
      wallet.onReply?.(result)
      return [result]
    }}
  }}
  const signer=await connect(wallet)
  const off=signer.watch(()=>off())
  return {signer,wallet,messages,account,now:()=>time,advance:ms=>{time+=ms},replace:accounts=>change({accounts})}
}

test('trusted restoration neither asks for a signature nor retries a revoked connection interactively',async()=>{
  const {wallet,account,messages}=await fixture()
  const calls=[]
  let trusted=true
  wallet.features['standard:connect'].connect=async options=>{
    calls.push(options)
    if(!trusted)throw Error('Trust revoked')
    return {accounts:[account]}
  }
  const restored=await connect(wallet,true)
  assert.equal(restored.address,account.address)
  assert.equal(restored.hasSession(Date.now()),false)
  trusted=false
  await assert.rejects(connect(wallet,true),/Trust revoked/)
  assert.deepEqual(calls,Array(2).fill({silent:true,onlyIfTrusted:true}))
  assert.deepEqual(messages,[])
})

test('one lock approval is reused, expires and never authorizes a transfer',async()=>{
  const {signer,messages,now,advance,account,replace}=await fixture()
  const a=await signer.session(now)
  assert.equal(a.key.key.extractable,false)
  assert.equal(a.owner,account.address)
  assert(a.expires*1000<=now()+SESSION_SECONDS*1000)
  assert.deepEqual(messages[0],lockApproval(account.address,a.key.address,a.expires))
  advance(60000)
  replace([account])
  assert.equal(await signer.session(now),a)
  assert.equal(messages.length,1)
  const recipient=(await makeKey()).address,slot=ACTIVE_POOL[0]
  const transfer=await signer.transfer(now,slot,recipient,4)
  assert.notEqual(transfer.key.address,a.key.address)
  assert(transfer.expires*1000<=now()+TRANSFER_SECONDS*1000)
  assert.deepEqual(messages[1],transferApproval(account.address,transfer.key.address,transfer.expires,slot,recipient,4))
  assert.equal(await signer.session(now),a)
  advance(SESSION_SECONDS*1000)
  assert.equal(signer.hasSession(now()),false)
  assert.notEqual((await signer.session(now)).key.address,a.key.address)
  assert.equal(messages.length,3)
  replace([])
  assert.equal(signer.hasSession(now()),false)
  await assert.rejects(signer.session(now),/Wallet changed/)
  assert.equal(messages.length,3)
})

test('a replaced account or a stale prompt cannot finish approval',async()=>{
  const {wallet,now,signer,replace,advance}=await fixture()
  wallet.onReply=()=>advance(SESSION_SECONDS*1000)
  await assert.rejects(signer.session(now),/Approval expired/)
  assert.equal(signer.hasSession(now()),false)
  const other=(await makeKey()).address
  wallet.onReply=()=>replace([{address:other,chains:['solana:devnet']}])
  await assert.rejects(signer.session(now),/Wallet changed/)
  assert.equal(signer.hasSession(now()),false)
})

test('modified bytes and invalid signatures do not populate the session cache',async()=>{
  const {wallet,now,signer,messages}=await fixture()
  for(const field of ['signedMessage','signature']){
    wallet.onReply=reply=>{reply[field][0]^=1}
    await assert.rejects(signer.session(now),/Could not verify/)
    assert.equal(signer.hasSession(now()),false)
  }
  wallet.onReply=undefined
  await signer.session(now)
  assert.equal(messages.length,3)
})
