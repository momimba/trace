import {decode,ER,programFor,POOL,commitRelic,pause,read} from '../shared/protocol.mjs'
import {receipt,account} from '../scripts/tx.mjs'
import {L1,rpc} from '../scripts/rpc.mjs'
import {writeFileSync} from 'node:fs'
const slot=POOL[Number(process.argv[2])-1]
const er=await read(slot)
if(er.status!=='SCORED')throw Error('Only completed Relics can be committed')
const proof={slot,er}
if(er.committed<=er.transfers){
  const signature=await commitRelic(slot)
  console.log('snapshot',signature)
  proof.receipt=await receipt(ER,signature)
  console.log(proof.receipt.meta.logMessages.slice(-12))
}
for(let n=0;n<18;n++){
  await pause(1700)
  try {
    const base=await account(L1,slot.address)
    const b=decode({...base.value,owner:programFor(slot.address)},slot.id)
    console.log('base',b.status,b.transfers,b.owner)
    if(b.status==='SCORED'&&b.owner===er.owner&&b.transfers===er.transfers){
      proof.base=base
      proof.history=await rpc(L1,'getSignaturesForAddress',[slot.address,{limit:12}])
      console.log('confirmed',proof.history[0].signature)
      break
    }
  }catch(e){console.warn(e.message.slice(0,100))}
}
writeFileSync('phase1/evidence/snapshot-'+slot.id+'.json',JSON.stringify(proof,null,2))
if(!proof.base)throw Error('No matching L1 snapshot observed yet')
