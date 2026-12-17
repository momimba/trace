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

// mark.svg in its native 32 × 32 coordinates.
export function drawTrace(c:CanvasRenderingContext2D){
  c.save()
  c.translate(78,67)
  c.scale(72/32,72/32)
  c.lineCap='butt'
  c.lineJoin='round'
  c.lineWidth=3.25
  c.strokeStyle='#F8FAFC'
  c.stroke(new Path2D('M1 17H6L10 6.5L16 16L22 25.5L26 15H31'))
  c.lineWidth=4
  c.strokeStyle='#C8FF2E'
  c.stroke(new Path2D('M1 26C8 26 12.2 21.3 16 16S24 6 31 6'))
  c.beginPath()
  c.arc(16,16,4.3,0,Math.PI*2)
  c.fillStyle='#C8FF2E'
  c.fill()
  c.lineWidth=1.6
  c.strokeStyle='#07090D'
  c.stroke()
  c.beginPath()
  c.arc(16,16,1.7,0,Math.PI*2)
  c.fillStyle='white'
  c.fill()
  c.restore()
}
