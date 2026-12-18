// Fault injection ONLY in a separately started local QA process. Suppress
// the signed paired +12s packet and its retries. The later permissionless
// void is signed separately and reaches the real deployed TRACE program.
import {Transaction} from '@solana/web3.js'
import {ER,PROGRAM} from '../shared/protocol.mjs'
import assert from 'node:assert/strict'
import {localPairs} from '../duel/inventory.mjs'
assert.equal(process.env.PORT,'4322')
assert(!process.env.VERCEL)
const upstream=globalThis.fetch
let withheld
globalThis.fetch=(url,options)=>{
  if(url===ER&&options?.method==='POST'){
    const {method,params}=JSON.parse(options.body)
    if(method==='sendTransaction'){
      const tx=Transaction.from(Buffer.from(params[0],'base64'))
      if(tx.instructions.length===2&&tx.instructions.every(ix=>String(ix.programId)===PROGRAM&&
        ix.data.equals(Buffer.of(2,3))&&localPairs.some(s=>s.address===String(ix.keys[1].pubkey)))){
        withheld??=params[0]
        if(params[0]===withheld){
          console.log('Withheld local QA packet at +12s')
          return Promise.reject(Error('Intentional QA drop'))
        }
      }
    }
  }
  return upstream(url,options)
}
