import {decodeSlot,fmt,rpc} from '../shared/protocol.mjs'

// The lobby needs one whole pair, the operator needs a census. In both
// cases check the actual finalized accounts, never just the registry size.
export async function emptySlots(slots,limit=Infinity){
  const found=[]
  const batchSize=limit===2?16:64
  for(let offset=0;offset<slots.length;offset+=batchSize){
    const batch=slots.slice(offset,offset+batchSize)
    const {value}=await rpc('getMultipleAccounts',[batch.map(s=>s.address),
      {...fmt,commitment:'finalized'}],limit===2?2800:6000)
    if(value?.length!==batch.length)throw Error('Incomplete inventory read')
    for(const [i,s] of batch.entries()){
      if(decodeSlot(value[i],s).status==='EMPTY')found.push(s)
      if(found.length===limit)return found
    }
  }
  return found
}
