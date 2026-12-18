import {tokens} from './market-icons'

// Use the very same local path data as the market buttons. These four
// source files contain only solid paths, one SOL gradient and affine
// transforms. No image, rasterizer, URL fetch or decode promise is involved.
const vectors=new Map<string,SVGSVGElement>()

export function drawToken(c:CanvasRenderingContext2D,symbol:string){
  let svg=vectors.get(symbol)
  if(!svg){
    const doc=new DOMParser().parseFromString(atob(tokens[symbol as keyof typeof tokens]),'image/svg+xml')
    svg=doc.querySelector('svg')!
    vectors.set(symbol,svg)
  }
  const {width,height}=svg.viewBox.baseVal
  const scale=54/Math.max(width,height)
  c.save()
  c.translate(114,251)
  c.scale(scale,scale)
  c.translate(-width/2,-height/2)
  for(const path of svg.querySelectorAll('path')){
    c.save()
    // Apply enclosing groups first (Bitcoin), then the path itself (HYPE).
    const transforms:DOMMatrix[]=[]
    for(let node:SVGGraphicsElement|null=path;node&&node!==svg;node=node.parentElement as SVGGraphicsElement|null){
      const transform=node.transform.baseVal.consolidate()
      if(transform)transforms.unshift(transform.matrix)
    }
    for(const m of transforms)c.transform(m.a,m.b,m.c,m.d,m.e,m.f)
    const fill=path.getAttribute('fill')!
    if(fill.startsWith('url(')){
      const source=svg.querySelector('linearGradient')!
      const gradient=c.createLinearGradient(source.x1.baseVal.value,source.y1.baseVal.value,
        source.x2.baseVal.value,source.y2.baseVal.value)
      for(const stop of source.querySelectorAll('stop'))
        gradient.addColorStop(stop.offset.baseVal,stop.getAttribute('stop-color')!)
      c.fillStyle=gradient
    }else c.fillStyle=fill
    c.fill(new Path2D(path.getAttribute('d')!))
    c.restore()
  }
  c.restore()
}

export {drawTrace} from './trace-logo'
