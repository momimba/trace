import SOL from './markets/sol.svg'
import BTC from './markets/btc.svg'
import ETH from './markets/eth.svg'
import HYPE from './markets/hype.svg'
import Solana from './markets/solana.svg'
import MagicBlock from './markets/magicblock.svg'
import Pyth from './markets/pyth.svg'
import {market} from '../shared/markets.mjs'

export const tokens={SOL,BTC,ETH,HYPE}
const src=(svg:string)=>'data:image/svg+xml;base64,'+svg
export const tokenURL=(id:number)=>src(tokens[market(id).ticker])
export function badge(id:number){
  const symbol=market(id).ticker
  return '<span class="asset-badge" data-asset="'+symbol+'"><img alt="" width="18" height="18" src="'+tokenURL(id)+'">'+symbol+'</span>'
}
export const partners=[
  {name:'Solana',href:'https://solana.com',logo:src(Solana)},
  {name:'MagicBlock',href:'https://magicblock.gg',logo:src(MagicBlock)},
  {name:'Pyth',href:'https://www.pyth.network',logo:src(Pyth)}
]
