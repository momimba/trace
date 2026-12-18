#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { FEED } from './scripts/rpc.mjs'
import { decode } from './shared/protocol.mjs'
// Public ER accounts captured before the T0 fix. Keep all oracle fields intact.
for (const raw of JSON.parse(readFileSync('tests/t0-accounts.json')).records) {
  const r=decode(raw,raw.id)
  const words=[r.center,...r.stroke,r.lockedAt,r.lockSlot,r.lockPrice,r.lockPublish,r.lockPostedSlot]
  for(let i=0;i<6;i++)words.push(r.executed[i],r.slots[i],r.actual[i],r.published[i],r.postedSlots[i])
  const fixture=Buffer.alloc(62*8)
  words.forEach((v,i)=>fixture.writeBigUInt64LE(BigInt(v),8*i))
  fixture.writeBigUInt64LE(BigInt(r.score),61*8)
  writeFileSync('build/relic-'+r.id+'.bin',fixture)
}
const source=JSON.parse(readFileSync('tests/eu-probe.json'))
const rows=source.map(row=>{
  const data=Buffer.from(row.feed,'base64'), clock=Buffer.from(row.clock,'base64')
  assert.equal(data.length,134)
  assert.equal(clock.length,40)
  assert(data.subarray(41,73).equals(FEED.toBuffer()))
  assert(data.readBigInt64LE(73)>0n)
  return Buffer.concat([data,clock])
})
writeFileSync('build/test-readings.bin', Buffer.concat(rows))
// Binary fixtures are derived only from captured devnet transactions.
// 1 center, 20 prediction points, 7 five-word observations, 6 progress scores.
for(const id of [1,2]){
  const {events}=JSON.parse(readFileSync('phase1/evidence/probe-'+id+'.json'))
  const r=events.find(e=>e.type===(id===1?'tick5':'tick0')).result
  const words=[r.center,...r.stroke,r.lockedAt,r.lockSlot,r.lockPrice,r.lockPublish,r.lockPostedSlot]
  for(let i=0;i<6;i++)words.push(r.executed[i],r.slots[i],r.actual[i],r.published[i],r.postedSlots[i])
  for(let i=0;i<6;i++)words.push(events.find(e=>e.type==='tick'+i)?.result.score??65535)
  assert.equal(words.length,62)
  const fixture=Buffer.alloc(8*words.length)
  words.forEach((v,i)=>fixture.writeBigUInt64LE(BigInt(v),8*i))
  writeFileSync('build/relic-'+id+'.bin',fixture)
}
JS
compiler="${PLATFORM_TOOLS:-build/toolchain}/rust/bin/rustc"
if [ ! -x "$compiler" ]; then compiler="${RUSTC:-rustc}"; fi
"$compiler" --edition=2021 --test tests/check.rs -o build/check
build/check
"$compiler" --edition=2021 --test tests/relic.rs -o build/check-relic
build/check-relic
node_modules/.bin/esbuild web/motion.ts --format=esm --outfile=build/test-motion.mjs --log-level=error
node_modules/.bin/esbuild web/plot.ts --format=esm --outfile=build/test-plot.mjs --log-level=error
node_modules/.bin/esbuild web/play.ts --format=esm --outfile=build/test-play.mjs --log-level=error
node --test tests/*.test.mjs
