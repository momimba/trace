// Canonical Pyth Lazer IDs and USD scales pinned to MagicBlock's list.
// These are the four PDAs verified by qa/feeds.mjs on the EU devnet ER.
export const MARKETS = [
  {id:6, ticker:'SOL', exponent:-8, feed:'ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu'},
  {id:1, ticker:'BTC', exponent:-8, feed:'71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr'},
  {id:2, ticker:'ETH', exponent:-8, feed:'5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG'},
  {id:110, ticker:'HYPE', exponent:-8, feed:'CxEkVoCUwSAprvAhdWRPH63JeioQVNDtyZYEMRXuLu6x'}
]
export const SOL = MARKETS[0]
export function market(id) {
  const match=MARKETS.find(m=>m.id===id)
  if(!match)throw Error('Unsupported TRACE market')
  return match
}
export const dollars=(price,id)=>price/10**(-market(id).exponent)
