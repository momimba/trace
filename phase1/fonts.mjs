import {writeFileSync} from 'node:fs'
const ua='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
const f=async url=>{
  const r=await fetch(url,{headers:{'User-Agent':ua}})
  if(!r.ok)throw Error('HTTP '+r.status+' '+url)
  return r
}
const files=new Map()
for(const [dir,family,weights] of [
  ['sora','Sora','600..800'],['instrumentsans','Instrument Sans','400..700'],['ibmplexmono','IBM Plex Mono','400;500;600']]){
  const css=await (await f('https://fonts.googleapis.com/css2?family='+family.replaceAll(' ','+')+':wght@'+weights+'&display=swap')).text()
  const raw=css.split('/* latin */').slice(1).map(a=>a.split('}')[0])
  if(!raw.length)throw Error(css.slice(-500))
  for(const entry of raw){
    const src=entry.match(/url\((.+?)\)/)[1], weight=entry.match(/font-weight: ([0-9 ]+);/)[1]
    if(!src.startsWith('https://fonts.gstatic.com/'))throw Error('Unexpected origin')
    const name=files.get(src)??(dir+'-'+weight.replace(' ','-')+'.woff2')
    const bytes=Buffer.from(await (await f(src)).arrayBuffer())
    if(bytes.subarray(0,4).toString()!=='wOF2')throw Error('Unexpected font format')
    console.log(family,weight,name,bytes.length)
    files.set(src,name)
    writeFileSync('web/fonts/'+name,bytes)
  }
  const license=await (await f('https://raw.githubusercontent.com/google/fonts/main/ofl/'+dir+'/OFL.txt')).text()
  writeFileSync('web/fonts/'+dir+'-OFL.txt',license)
}
