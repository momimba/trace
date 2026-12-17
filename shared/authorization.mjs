import {CLOCK,PROGRAM,programFor,supportsMessages,check,concat,numberAt,pubkey,u64} from './protocol.mjs'
import {market,SOL} from './markets.mjs'

export const ED25519='Ed25519SigVerify111111111111111111111111111'
export const INSTRUCTIONS='Sysvar1nstructions1111111111111111111111111'
export const SESSION_SECONDS=900
export const TRANSFER_SECONDS=120
const encoder=new TextEncoder()
const domain='TRACE | Solana devnet | MagicBlock EU | v1\n'
const scope=(owner,expires,program)=>'\nOwner: '+owner+'\nProgram: '+program+'\nExpires (Unix): '+expires
export const lockApproval=(owner,session,expires,program=PROGRAM)=>encoder.encode(domain+
  'Allow this session to lock predictions and assign checkpoint keys for 15 minutes. No transfers.\nSession: '+
  session+scope(owner,expires,program))
export const transferApproval=(owner,relay,expires,slot,receiver,sequence)=>encoder.encode(domain+
  'Transfer Relic #'+slot.id+' to:\n'+receiver+'\nRelic: '+slot.address+'\nSequence: '+sequence+
  '\nRelay: '+relay+scope(owner,expires,programFor(slot.address)))

const length=n=>n<128?[n]:[128|(n&127),n>>7]
// This legacy transaction is signed only by a local key. Its first instruction
// verifies the wallet's exact text, the second consumes it in the Relic program.
// The wallet never receives this transaction, its blockhash or any fee request.
export function authorizedMessage(signer,slot,hash,data,{owner,expires,signature},receiver,assetId=SOL.id){
  check(signature.length===64&&owner!==signer,'Invalid wallet approval.')
  const transfer=receiver!==undefined
  const program=programFor(slot.address)
  check(supportsMessages(slot.address)&&(program===PROGRAM||transfer),'Unsupported approval')
  check(transfer?data[0]===3&&data.length===9:data[0]===1&&data.length===201)
  const text=transfer?transferApproval(owner,signer,expires,slot,receiver,numberAt(data,1)):
    lockApproval(owner,signer,expires)
  // Ed25519Program's single-signature layout. 0xffff = this instruction.
  const proof=concat([1,0,48,0,255,255,16,0,255,255,112,0,text.length&255,text.length>>8,255,255],
    pubkey(owner),signature,text)
  const keys=[signer,slot.address,transfer?receiver:market(assetId).feed,CLOCK,INSTRUCTIONS,ED25519,program]
  check(new Set(keys).size===keys.length,'Invalid account for this action.')
  const action=concat([transfer?6:5],data.subarray(1),u64(expires))
  const bytes=concat([1,0,5,7],...keys.map(pubkey),pubkey(hash),
    [2,5,0],length(proof.length),proof,[6,5,0,1,2,3,4],length(action.length),action)
  check(bytes.length+65<=1232)
  return bytes
}
