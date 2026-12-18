import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import history from '../api/history.mjs'
import crank from '../api/crank.mjs'
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.json':'application/json'}
export function serve({dir='dist',port=Number(process.env.PORT||4317),handlers={'/api/history':history,'/api/crank':crank}}={}){
  return http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1:'+port)
      const name=url.pathname==='/'?'/index.html':url.pathname
      const handle=handlers[name]
      if(handle){
        let body=''
        for await (const chunk of req){body+=chunk;if(body.length>5000){res.writeHead(413);res.end();return}}
        const response=await handle.fetch(new Request(url,{method:req.method,headers:req.headers,body:body||undefined}))
        res.writeHead(response.status,Object.fromEntries(response.headers.entries()))
        res.end(Buffer.from(await response.arrayBuffer()))
        return
      }
      if(!/^\/(?:fonts\/)?[a-zA-Z0-9._-]+$/.test(name)||!(extname(name) in types))throw Error('missing')
      const data=await readFile(dir+name)
      res.writeHead(200,{'Content-Type':types[extname(name)],'Cache-Control':'no-store'})
      res.end(data)
    }catch(e){res.writeHead(404);res.end('Not found')}
  }).listen(port,'127.0.0.1',()=>console.log('TRACE devnet preview at http://127.0.0.1:'+port))
}
if(import.meta.main)serve()
