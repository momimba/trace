import {REGIONS, erUrl, snapshot, delay, FEED} from './rpc.mjs'
import {writeFileSync} from 'node:fs'

console.log('SOL/USD',FEED.toBase58())
const records = {}
await Promise.all(Object.keys(REGIONS).map(async region => {
  const rows = records[region] = []
  for (let i=0;i<16;i++) {
    try {
      const row = await snapshot(erUrl(region))
      rows.push(row)
      console.log(region, i, row.rtt+'ms', 'ER',row.clock, 'pub',row.publish,'slot',row.postedSlot, row.price/1e8, 'local−pub',row.after-1000*row.publish)
    } catch (e) {console.error(region,e.message,e.cause?.message)}
    await delay(400)
  }
}))
writeFileSync('build/probe.json', JSON.stringify(records,null,2))
