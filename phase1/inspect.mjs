import {readFileSync,writeFileSync} from 'node:fs'
import {L1,DLP,devnetOnly,REGIONS,rawData,rpc,delay} from '../scripts/rpc.mjs'
import {POOL,ER,programFor,decode} from '../shared/protocol.mjs'
import {PublicKey} from '@solana/web3.js'
const retry=async cb=>{let e;for(let i=0;i<3;i++){try{return await cb()}catch(err){e=err;await delay(400)}}throw e}
for (const n of process.argv.slice(2).map(Number)) {
 const slot=POOL[n-1]
 const record=PublicKey.findProgramAddressSync([Buffer.from('delegation'),new PublicKey(slot.address).toBuffer()],DLP)[0]
 const read=async(url,key)=>retry(()=>rpc(url,'getAccountInfo',[key,{encoding:'base64',commitment:'confirmed'}],6000))
 const [er,base,rec]=await Promise.all([read(ER,slot.address),read(L1,slot.address),read(L1,record)])
 const state=decode(er.value,n)
 console.log(n,'ER',state.status,state.accepted,state.transfers,state.reason,'L1',decode({...base.value,owner:programFor(slot.address)},n).status,'equal',base.value.data[0]===er.value.data[0],'record',rawData(rec.value).toString('hex'))
 const history=await Promise.all([ER,L1].map(url=>retry(()=>rpc(url,'getSignaturesForAddress',[slot.address,{limit:30}]))))
 console.log('ER tx',history[0].length,history[0][0],'L1',history[1].length,history[1][0])
 let receipt
 if(state.status==='VOID'){
   receipt=await retry(()=>rpc(ER,'getTransaction',[history[0][0].signature,{encoding:'json',maxSupportedTransactionVersion:0}]))
   console.log(receipt.meta.logMessages.slice(-7))
 }
 writeFileSync('phase1/evidence/read-'+n+'.json',JSON.stringify({time:new Date().toISOString(),slot,er,base,rec,state,history,receipt},null,2)+'\n')
}
