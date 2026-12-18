import {dollars} from './markets.mjs'

// Presentation only. BTC and ETH are quoted in cents, SOL and HYPE in
// ten-thousandths. Receipts and comparisons keep their original integers.
export const usdText=(price,assetId)=>dollars(price,assetId).toFixed(assetId===1||assetId===2?2:4)
export const rawUSD=price=>Math.floor(price/1e8)+'.'+String(price%1e8).padStart(8,'0')

export function bpsText(value){
  const magnitude=Math.abs(value).toFixed(2)
  return value!==0&&magnitude==='0.00'?'<0.01':magnitude
}
export const deltaText=value=>(value>0?'+':value<0?'-':'')+bpsText(value)
