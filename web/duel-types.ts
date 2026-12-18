import type {RecordState,Slot} from './play'
import type {rankPair} from '../duel/contract.mjs'

export type Seat=0|1
export type Scope={id:string,wallets:string[],binding:string,deadline:number}
export type Lock={offsets:number[],signature:string}
export type Proof={
  slots:Slot[],salt:string,locks:Lock[],records:RecordState[],
  ranking:ReturnType<typeof rankPair>,
  receipts:{lock:string,samples:string[],commits?:string[],snapshots?:string[],complete?:boolean}
}
export type Phase='invite'|'waiting'|'drawing'|'sealed'|'live'|'result'|'expired'|'void'|'full'|'capacity'
export type Match={
  now:number,phase:Phase,seat:Seat,expires:number,scope:Scope,
  locked:boolean[],mine?:number[],t0?:number,actual?:number[],published?:number[],result?:Proof,why?:string
  pairsLeft?:number
  quote?:unknown
  witness?:unknown[]
  relayedProof?:boolean
  receiptDeadline?:number
  receiptsVerified?:boolean
  guest?:{url:string,expiresAt:number|null}
}
