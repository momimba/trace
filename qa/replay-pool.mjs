import {strict as assert} from 'node:assert'
import {decode,POOL} from '../shared/protocol.mjs'
import standings from './finish-evidence/standings.json' with {type:'json'}

// Extend the archived board with empty replay accounts for newer serials.
// Existing scores and the original empty #0192 remain as captured.
export function replayPool(){
  const rows=standings.batches.flatMap(b=>b.accounts)
  const accounts=Object.fromEntries(rows.map(a=>[a.address,a]))
  const template=accounts[POOL[191].address]
  assert.equal(decode(template,192).status,'EMPTY')
  for(const slot of POOL.slice(rows.length)){
    const data=Buffer.from(template.data[0],'base64')
    data.writeBigUInt64LE(BigInt(slot.id),8)
    accounts[slot.address]={owner:template.owner,data:[data.toString('base64'),'base64']}
  }
  return accounts
}
