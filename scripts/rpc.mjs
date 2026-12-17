import { PublicKey } from '@solana/web3.js'
import { setTimeout as delay } from 'node:timers/promises'

export { delay }
export const L1 = 'https://api.devnet.solana.com'
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
export const REGIONS = {
  eu: 'MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e',
  us: 'MUS3hc9TCw4cGC12vHNoYcCGzJG1txjgQLZWVoeNHNd',
  as: 'MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57'
}
export const ORACLE = new PublicKey('PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd')
export const [FEED] = PublicKey.findProgramAddressSync(
  ['price_feed','pyth-lazer','6'].map(s=>Buffer.from(s)), ORACLE)
export const DLP = new PublicKey('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh')
export const CLOCK = 'SysvarC1ock11111111111111111111111111111111'
export function erUrl(region) {
  if (!Object.hasOwn(REGIONS, region)) throw Error('Unknown devnet region')
  return 'https://devnet-' + region + '.magicblock.app'
}
let id = 0
export async function rpc(url, method, params = [], timeout = 12000) {
  const requestId = ++id
  const response = await fetch(url, {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({jsonrpc:'2.0', id:requestId, method, params}),
    signal: AbortSignal.timeout(timeout)
  })
  const raw = await response.text()
  if (!response.ok) throw Error(method + ' HTTP ' + response.status + ' ' + raw.slice(0,200))
  const result = JSON.parse(raw)
  if (result.id !== requestId || result.error) {
    throw Error(method + ' ' + JSON.stringify(result.error ?? 'mismatched RPC id'))
  }
  return result.result
}
export async function devnetOnly(region) {
  const [genesis, {identity}] = await Promise.all([
    rpc(L1,'getGenesisHash'), rpc(erUrl(region),'getIdentity')])
  if (genesis !== DEVNET_GENESIS || identity !== REGIONS[region]) throw Error('Wrong cluster or validator')
  return {genesis, identity}
}
export const rawData = info => Buffer.from(info.data[0], 'base64')
export async function snapshot(url) {
  const before = Date.now()
  const {context, value:[a,c]} = await rpc(url,'getMultipleAccounts',[[FEED,CLOCK],{encoding:'base64',commitment:'processed'}])
  const after = Date.now()
  if (!a || a.owner !== ORACLE.toBase58() || !c) throw Error('Oracle or clock missing on ER')
  const feed = rawData(a)
  if (feed.length !== 134 || feed[40] !== 1 || !feed.subarray(41,73).equals(FEED.toBuffer())) throw Error('Invalid feed layout')
  const price = Number(feed.readBigInt64LE(73)), publish = Number(feed.readBigInt64LE(93))
  const postedSlot = Number(feed.readBigUInt64LE(125)), clock = Number(rawData(c).readBigInt64LE(32))
  if (!Number.isSafeInteger(price) || price <= 0) throw Error('Invalid SOL/USD price')
  return {before,after,rtt:after-before,slot:context.slot,clock,publish,price,postedSlot,raw:a.data[0],clockRaw:c.data[0]}
}
