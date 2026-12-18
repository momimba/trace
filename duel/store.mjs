// One bounded document makes taking a seat and reserving TWO PDAs a single
// compare-and-swap. No instance memory is authoritative. A failed CAS must
// rerun the state checks against the winning version before it can commit.
import {pause} from '../shared/protocol.mjs'

export async function blobStore(path='v1/duels.json'){
  const {get,put,BlobPreconditionFailedError}=await import('@vercel/blob')
  return {
    async read(){
      // Compressed GETs can switch to a weak W/ ETag once the ledger
      // grows beyond 1 KiB. If-Match needs the original strong version.
      const r=await get(path,{access:'private',useCache:false,headers:{'accept-encoding':'identity'}})
      if(!r)return {version:null,data:'{}'}
      if(r.statusCode!==200||!r.blob.etag||r.blob.etag.startsWith('W/'))throw Error('Missing strong store version')
      return {version:r.blob.etag,data:await new Response(r.stream).text()}
    },
    async save(version,data){
      try{
        await put(path,data,{access:'private',addRandomSuffix:false,contentType:'application/json',
          ...(version?{allowOverwrite:true,ifMatch:version}:{allowOverwrite:false})})
        return true
      }catch(e){
        if(e instanceof BlobPreconditionFailedError||(!version&&/already exists/i.test(e.message)))return false
        throw e
      }
    }
  }
}

export async function sqliteStore(file){
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(file)
  db.exec("PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, version INTEGER, data TEXT); INSERT OR IGNORE INTO ledger VALUES(1,1,'{}')")
  const read=db.prepare('SELECT version,data FROM ledger WHERE id=1')
  const save=db.prepare('UPDATE ledger SET version=version+1,data=? WHERE id=1 AND version=?')
  return {read:()=>read.get(),save:(version,data)=>save.run(data,version).changes===1,close:()=>db.close()}
}

export function ledger(store){
  return async mutate=>{
    for(let n=0;n<10;n++){
      const {version,data}=await store.read()
      const rooms=JSON.parse(data)
      const result=await mutate(rooms)
      const updated=JSON.stringify(rooms)
      if(updated===data||await store.save(version,updated))return result
      await pause(12+Math.random()*40)
    }
    throw Error('Concurrent room update')
  }
}
