// Read-only simulations against the deployed ER program. Never used as round evidence.
import { readFileSync, writeFileSync } from 'node:fs'
import { PublicKey } from '@solana/web3.js'
import { strict as assert } from 'node:assert'
import { key } from './keys.mjs'
import { devnetOnly, erUrl, snapshot, rpc, rawData } from './rpc.mjs'
import { sign, blockhash, account } from './tx.mjs'
import { gameIx, lockData, sampleData, decode } from './series.mjs'

const doc=JSON.parse(readFileSync('evidence/delegation.json'))
const program=new PublicKey(doc.program), state=new PublicKey(doc.state)
const payer=key('payer'), er=erUrl(doc.region)
await devnetOnly(doc.region)
const before=await account(er,state)
assert(rawData(before.value).equals(rawData(doc.initialER.value)))
const feed=await snapshot(er)
const lock=lockData(0,Array(5).fill(feed.price))
const checks=[
  ['live-lock',[lock],null],
  ['relock',[lock,lock],10],
  ['before-T0',[lock,sampleData(0,0)],12],
  ['skip-baseline',[lock,sampleData(0,1)],11],
  ['skip-round',[lockData(1,Array(5).fill(feed.price))],13]
]
const results=[]
for (const [label,payloads,code] of checks) {
  const signed=sign(payer,payloads.map(data=>gameIx(program,payer.publicKey,state,data)),await blockhash(er))
  const result=await rpc(er,'simulateTransaction',[signed.wire,{
    encoding:'base64',commitment:'processed',sigVerify:true,
    accounts:{encoding:'base64',addresses:[String(state)]}
  }])
  results.push({label,expected:code,result})
  writeFileSync('evidence/preflight.json',JSON.stringify({er,feed,results},null,2)+'\n')
  console.log(label,JSON.stringify(result.value.err),result.value.logs)
  if (code===null) {
    assert.equal(result.value.err,null)
    if(result.value.accounts?.[0]){
      const [r]=decode(result.value.accounts[0],program,payer.publicKey,Buffer.from(doc.nonce,'hex'))
      assert.equal(r.status,'LOCKED')
      assert.equal(r.t0-r.lockedAt,3)
    }
  } else assert.equal(result.value.err?.InstructionError?.[1]?.Custom,code)
}
const after=await account(er,state)
assert(rawData(before.value).equals(rawData(after.value)))
console.log('Live preflight checks passed. Delegated state unchanged.')
