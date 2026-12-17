import { randomBytes } from 'node:crypto'
import { existsSync,readFileSync,writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { key } from './keys.mjs'
import { L1, DLP, devnetOnly, erUrl, rawData, rpc, delay, FEED } from './rpc.mjs'
import { programHash, baseTransaction, account } from './tx.mjs'
import { addresses, delegateIx, decode } from './series.mjs'

const region='eu', er=erUrl(region)
const {genesis,identity}=await devnetOnly(region)
const payer=key('payer'), program=key('program').publicKey
const deployment=JSON.parse(readFileSync('evidence/deployment.json'))
const verified=await programHash(program)
assert.equal(deployment.sha256,verified.hash)
assert.equal(deployment.program,String(program))
const path='evidence/delegation.json'
const existing=existsSync(path)?JSON.parse(readFileSync(path)):null
const nonce=existing?Buffer.from(existing.nonce,'hex'):randomBytes(8)
const {state,record,metadata,buffer}=addresses(program,payer.publicKey,nonce)
const doc=existing??{
  region,er,identity,genesis,program:String(program),payer:String(payer.publicKey),
  feed:String(FEED),nonce:nonce.toString('hex'),state:String(state),record:String(record),
  metadata:String(metadata),buffer:String(buffer),delegationProgram:String(DLP),verified
}
assert.equal(doc.state,String(state))
const save=()=>writeFileSync(path,JSON.stringify(doc,null,2)+'\n')
console.log('state',String(state),'owner program',String(program),'validator',identity)
save()
if (!doc.transaction) {
  const prior=await account(L1,state)
  if (prior.value) throw Error('Existing state, inspect delegation signature before proceeding')
  doc.transaction=await baseTransaction(payer,[delegateIx(program,payer.publicKey,nonce,region)])
  save()
}
console.log(doc.transaction.receipt.meta.logMessages)
const base=await rpc(L1,'getMultipleAccounts',[[state,record,metadata],{encoding:'base64',commitment:'confirmed'}])
assert(base.value.every(a=>a.owner===String(DLP)))
doc.base=base
save()
for (let i=0;i<60;i++) {
  const live=await account(er,state)
  if (live.value?.owner===String(program)) {
    const rounds=decode(live.value,program,payer.publicKey,nonce)
    console.log('ER slot',live.context.slot,'rounds',rounds.map(r=>r.status))
    if (!doc.initialER) {
      assert(rounds.every(r=>r.status==='EMPTY'))
      assert(rawData(live.value).equals(rawData(base.value[0])))
      doc.initialER=live
      save()
    }
    process.exit(0)
  }
  await delay(700)
}
throw Error('Delegation did not propagate to the ER')
