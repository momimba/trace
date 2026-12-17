import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import { createHash } from 'node:crypto'
import bs58 from 'bs58'
import { rpc, L1, delay, rawData } from './rpc.mjs'

export const meta = (pubkey, isWritable=false, isSigner=false) => ({pubkey:new PublicKey(pubkey),isWritable,isSigner})
export const instruction = (programId, keys, data) => new TransactionInstruction({programId,keys,data})
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
export const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
export const programData = program => PublicKey.findProgramAddressSync([program.toBuffer()],loader)[0]
export async function account(url, address, commitment=url === L1?'confirmed':'processed') {
  return rpc(url,'getAccountInfo',[address,{encoding:'base64',commitment}])
}
export async function programHash(program, commitment='confirmed') {
  const {context,value} = await account(L1,programData(program),commitment)
  if (value?.owner !== loader.toBase58()) throw Error('Missing program data')
  const data = rawData(value)
  if (data.readUInt32LE(0)!==3) throw Error('Invalid program data layout')
  return {slot:context.slot,deployedSlot:Number(data.readBigUInt64LE(4)),
          authority:data[12]===1?bs58.encode(data.subarray(13,45)):null,
          hash:sha256(data.subarray(45)), bytes:data.length-45}
}
export async function blockhash(url) {
  return (await rpc(url,'getLatestBlockhash',[{commitment:url === L1?'confirmed':'processed'}])).value.blockhash
}
export function sign(payer, instructions, recentBlockhash, signers=[]) {
  const tx = new Transaction({recentBlockhash,feePayer:payer.publicKey}).add(...instructions)
  tx.sign(payer,...signers)
  return {signature:bs58.encode(tx.signature), wire:tx.serialize().toString('base64')}
}
export async function send(url, signed, skipPreflight=false, timeout=12000) {
  const signature = await rpc(url,'sendTransaction',[signed.wire, {
    encoding:'base64', skipPreflight, preflightCommitment:url===L1?'confirmed':'processed',
    ...(url===L1?{maxRetries:5}:{})
  }],timeout)
  if (signature !== signed.signature) throw Error('RPC returned unexpected signature')
  return signature
}
export async function receipt(url, signature, deadlineMs=20000) {
  const stop = Date.now()+deadlineMs
  let reason,attempt=0
  do {
    try {
      const result = await rpc(url,'getTransaction',[signature,{
        encoding:'json', commitment:'confirmed', maxSupportedTransactionVersion:0
      }])
      if (result?.meta) {
        if (result.meta.err) throw Error('Execution failed '+JSON.stringify(result.meta))
        if (result.transaction.signatures[0] !== signature) throw Error('Receipt signature mismatch')
        return result
      }
    } catch (e) {
      if (/Execution failed|signature mismatch/.test(e.message)) throw e
      reason = e.message
    }
    // Let the public base validator catch up without sending another burst
    // of identical receipt requests from concurrent provisioning workers.
    const wait = url===L1 ? (/429/.test(reason??'')?5100:Math.min(3600,600*2**attempt++)) : 350
    await delay(Math.min(wait,Math.max(0,stop-Date.now())))
  } while (Date.now()<stop)
  throw Error('Receipt missing for '+signature+' '+(reason??''))
}
export async function baseTransaction(payer, ixs, extra=[]) {
  const signed = sign(payer,ixs,await blockhash(L1),extra)
  console.log('devnet transaction',signed.signature)
  await send(L1,signed)
  return {signature:signed.signature, receipt:await receipt(L1,signed.signature,45000)}
}
