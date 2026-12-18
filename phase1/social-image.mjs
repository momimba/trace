// Rebuild the static social preview using the shipped logo and typefaces.
// Run only when the design changes. The app build copies the finished PNG.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {TraceLogo} from '../web/trace-logo.ts'

const data=(name,mime)=>'data:'+mime+';base64,'+readFileSync('web/'+name,'base64')
const sora=data('fonts/sora-600-800.woff2','font/woff2')
const mono=data('fonts/ibmplexmono-500.woff2','font/woff2')
const css=`
  @font-face{font-family:Sora;font-weight:600 800;src:url("${sora}")}
  @font-face{font-family:Mono;font-weight:500;src:url("${mono}")}
  *{box-sizing:border-box}
  body{margin:0;padding:11px;background:#c8ff2e;color:#f8fafc;font:700 33px Sora}
  main{position:relative;height:608px;border-radius:28px;background:#07090d;overflow:hidden;padding:0 62px}
  header,header div,footer{display:flex;align-items:center}
  header{height:143px;border-bottom:2px solid #252b34;justify-content:space-between}
  header div{gap:16px;letter-spacing:-.04em}
  header div:first-child{font-size:52px;font-weight:800;gap:14px}
  #socialMark{transform:translate(6px,-6.5px)}
  #socialMark>g{transform-origin:100% 50%;transform:scale(.82)}
  h1{position:relative;font-size:72px;line-height:1.13;letter-spacing:-.042em;word-spacing:.04em;margin:93px 0 0;font-weight:800}
  h1 span{color:#c8ff2e}
  footer{position:absolute;bottom:62px;gap:13px;font:500 22px Mono;letter-spacing:-.025em;color:#adb8c7}
  footer b{font-weight:500;color:#e3eaf4}
  .chart{position:absolute;right:0;top:143px}
  text{fill:#9ca8b8;font:500 18px Mono;text-anchor:middle}
`
const call='M55 272 C90 272 103 154 151 154 S200 232 247 232 S299 102 343 102 S396 161 439 161 S494 57 535 57'
const sol='M55 272 C90 272 104 234 151 234 S201 162 247 162 S296 209 343 209 S393 115 439 115 S486 129 535 129'
const grid=Array.from({length:6},(_,i)=>{
  const x=55+i*96
  return `<path d="M${x} 42V345" stroke="#38404b" stroke-dasharray="5 7"/>
    <text x="${x}" y="385">${i?'+'+i*4+'s':'T0'}</text>`
}).join('')
const nodes=(ys,actual=false)=>ys.map((y,i)=>
  `<circle cx="${55+i*96}" cy="${y}" r="${actual?7:9}" stroke="${actual?'#07090d':'#c8ff2e'}"
    stroke-width="${actual?3:5}" fill="${actual?'#f8fafc':'#07090d'}"/>`).join('')
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL})
try{
  const page=await browser.newPage({viewport:{width:1200,height:630}})
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>
    <main>
      <header><div>${TraceLogo('socialMark',72)}TRACE</div><div>
        <svg width="40" height="34" viewBox="0 0 26 23"><defs><linearGradient id="sol" x1="0" x2=".45" y1="1" y2="0"><stop stop-color="#9945ff"/><stop offset="1" stop-color="#14f195"/></linearGradient></defs>
        <path fill="url(#sol)" d="M4 1h22l-4 4.5H0zM0 9h22l4 4.5H4zM4 17h22l-4 4.5H0z"/></svg>SOL/USD</div></header>
      <svg class="chart" width="600" height="465" viewBox="0 0 600 465" fill="none">
        <defs>
          <pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.6" fill="#c8ff2e" opacity=".27"/></pattern>
          <radialGradient id="fade" cx="96%" cy="17%" r="80%"><stop stop-color="white"/><stop offset="1"/></radialGradient>
          <mask id="wash"><rect width="600" height="465" fill="url(#fade)"/></mask>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#c8ff2e" stop-opacity=".17"/><stop offset="1" stop-color="#3bf4c5" stop-opacity="0"/></linearGradient>
        </defs>
        <rect width="600" height="465" fill="url(#dots)" mask="url(#wash)"/>
        ${grid}
        <path d="M55 80H535 M55 144H535 M55 208H535 M55 272H535 M55 336H535" stroke="#242b33"/>
        <path d="${call}V345H55Z" fill="url(#area)"/>
        <path d="${call}" stroke="#c8ff2e" stroke-width="7" style="filter:drop-shadow(0 0 9px #c8ff2e59)"/>
        <path d="${sol}" stroke="#f8fafc" stroke-width="6"/>
        ${nodes([272,154,232,102,161,57])}${nodes([272,234,162,209,115,129],true)}
      </svg>
      <h1>Draw the next<br><span>20 seconds.</span></h1>
      <footer><svg width="27" height="27" stroke="#3bf4c5" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Z"/><path d="m8.5 11.5 2.5 2.5 4.5-5"/></svg><b>MagicBlock ER</b> · Solana devnet</footer>
    </main>`)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:'web/og.png'})

  // ICO directory followed by one PNG for each native tab size.
  const sizes=[16,32]
  const header=Buffer.alloc(6+16*sizes.length)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(sizes.length,4)
  const images=[]
  let offset=header.length
  for(const [i,size] of sizes.entries()){
    await page.setContent(TraceLogo('tab',size,true))
    const png=await page.locator('#tab').screenshot()
    const entry=6+i*16
    header[entry]=header[entry+1]=size
    header.writeUInt16LE(1,entry+4)
    header.writeUInt16LE(32,entry+6)
    header.writeUInt32LE(png.length,entry+8)
    header.writeUInt32LE(offset,entry+12)
    images.push(png)
    offset+=png.length
  }
  writeFileSync('web/favicon.ico',Buffer.concat([header,...images]))
  await page.setContent(TraceLogo('apple',180,true))
  await page.locator('#apple').screenshot({path:'web/apple-touch-icon.png'})
}finally{await browser.close()}
