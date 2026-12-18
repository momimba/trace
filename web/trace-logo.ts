// One 36-unit drawing for the inline mark, icons and synchronous Relic export.
const white='#FFFFFF',lime='#C8FF2E'
// Trace both edges of the hollow T so the right tip follows the ray's angle.
// The stem ends at y=32. Its 21 units span 76% of the solid artwork.
const letter=(w:number)=>`M17 11H1.5V19H11V32H20V20.5l-${w} ${w}
  V${32-w}H${11+w}V${19-w}H${1.5+w}V${11+w}H17Z`
const ticks='M24.5 8.75V12M24.5 17V20.25M18.75 14.5H22M27 14.5H30.25'
const ray='M13.5 25.5L31.5 7.5'
const target=31.5,top=7.5,haloRadius=4.5,nodeRadius=3,coreRadius=1.6
const standard={stem:2.55,ring:1.75,tick:1.8,beam:2}
const compact={stem:2.8,ring:1.95,tick:2,beam:2.25}

export function TraceLogo(id:string,size:number,background=false){
  const {stem,ring,tick,beam}=size<=18||(background&&size<=32)?compact:standard
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 36 36" fill="none">
    <defs>
      <linearGradient id="${id}-ray" gradientUnits="userSpaceOnUse" x1="13.5" y1="25.5" x2="24.5" y2="14.5">
        <stop stop-color="${lime}" stop-opacity="0"/><stop offset="1" stop-color="${lime}"/>
      </linearGradient>
      <radialGradient id="${id}-glow">
        <stop stop-color="${lime}" stop-opacity=".7"/><stop offset="1" stop-color="${lime}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    ${background?'<rect width="36" height="36" fill="#07090D"/>':''}
    <g>
      <circle cx="${target}" cy="${top}" r="${haloRadius}" fill="url(#${id}-glow)"/>
      <path d="${ray}" stroke="url(#${id}-ray)" stroke-width="${beam}"/>
      <path d="${letter(stem)}" fill="${white}"/>
      <circle cx="24.5" cy="14.5" r="4.1" stroke="${white}" stroke-width="${ring}"/>
      <path d="${ticks}" stroke="${lime}" stroke-width="${tick}"/>
      <circle cx="24.5" cy="14.5" r="1.4" fill="${lime}"/>
      <circle cx="${target}" cy="${top}" r="${nodeRadius}" fill="${lime}"/>
      <circle cx="${target}" cy="${top}" r="${coreRadius}" fill="${white}"/>
    </g>
  </svg>`
}

export function drawTrace(c:CanvasRenderingContext2D,x:number,y:number){
  const dot=(x:number,y:number,r:number,fill:string|CanvasGradient)=>{
    c.beginPath()
    c.arc(x,y,r,0,Math.PI*2)
    c.fillStyle=fill
    c.fill()
  }
  const stroke=(path:string,width:number,color:string|CanvasGradient)=>{
    c.lineWidth=width
    c.strokeStyle=color
    c.stroke(new Path2D(path))
  }
  c.save()
  // The preceding TRACE label sets the font and middle text baseline.
  const cap=c.measureText('T')
  const scale=(cap.actualBoundingBoxAscent+cap.actualBoundingBoxDescent)*.875/21
  c.translate(x-10,y+cap.actualBoundingBoxDescent)
  c.scale(scale,scale)
  c.translate(-34.5,-32)
  c.lineCap='butt'
  const halo=c.createRadialGradient(target,top,0,target,top,haloRadius)
  halo.addColorStop(0,lime+'B3')
  halo.addColorStop(1,lime+'00')
  dot(target,top,haloRadius,halo)
  const tail=c.createLinearGradient(13.5,25.5,24.5,14.5)
  tail.addColorStop(0,lime+'00')
  tail.addColorStop(1,lime)
  stroke(ray,standard.beam,tail)
  c.fillStyle=white
  c.fill(new Path2D(letter(standard.stem)))
  c.strokeStyle=white
  c.beginPath()
  c.arc(24.5,14.5,4.1,0,Math.PI*2)
  c.lineWidth=standard.ring
  c.stroke()
  stroke(ticks,standard.tick,lime)
  dot(24.5,14.5,1.4,lime)
  dot(target,top,nodeRadius,lime)
  dot(target,top,coreRadius,white)
  c.restore()
}
