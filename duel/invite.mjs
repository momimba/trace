// The optional guest URL belongs to ONE immutable Vercel Preview. It is
// stored separately from rooms, revocable and never bundled.
// Only an authenticated host in the waiting room receives a guest invite.
export function guestInvite(entry,host,id,now=Date.now()){
  if(!entry||!/^[a-f0-9]{32}$/.test(id))return
  const judging=entry.purpose==='judging'&&entry.expiresAt===null
  if(!judging&&(!Number.isSafeInteger(entry.expiresAt)||entry.expiresAt<=now||
    entry.expiresAt-now>23*3600000))return
  const u=new URL(entry.url)
  if(u.origin!=='https://'+host||u.username||u.password||u.pathname!=='/'||u.hash||
    u.searchParams.size!==1||!u.searchParams.get('_vercel_share'))return
  u.pathname='/duel.html'
  u.hash=id
  return {url:u.href,expiresAt:entry.expiresAt}
}

export async function previewInvite(id,host){
  if(!host||host!==process.env.VERCEL_URL||process.env.VERCEL_ENV!=='preview')return
  const {get}=await import('@vercel/blob')
  const r=await get('v1/guest/'+host+'.json',{access:'private',useCache:false,abortSignal:AbortSignal.timeout(2400)})
  if(!r||r.statusCode!==200)return
  return guestInvite(await new Response(r.stream).json(),host,id)
}
