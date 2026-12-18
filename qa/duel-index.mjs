// Publish only links and values from verified, finalized public captures.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {explorer} from '../shared/protocol.mjs'
import {compareCheckpoints} from '../duel/lead.mjs'
import {audit} from './duel-verify.mjs'

const dir='qa/duel-evidence/'
const labels={
  'judge-live':'Judging preview QA',
  'public-90631d':'Recorded public duel 90631D',
  'release-qa':'Public launch QA',
  rc:'Release candidate',
  'guest-1':'Guest duel 1','guest-2':'Guest duel 2','guest-3':'Guest duel 3',
  away:'WebKit reconnect',missing:'Missing checkpoint',gate:'Feasibility gate',
  'series-1':'Trial 1','series-2':'Trial 2','series-3':'Trial 3',local:'Local browser run'
}
const link=(text,tx,base=false)=>'['+text+']('+explorer(tx.transaction.signatures[0],'tx',base)+')'
const out=['# TRACE · Shared devnet receipts','',
  'Each row links to one transaction covering both Relics on MagicBlock EU. The timestamps are Unix seconds. Prices are raw SOL/USD × 10⁸, Lazer feed 6. Errors are absolute basis points. The lock and T0 are separate observations. Only the next five observations contribute to the mean.','',
  'The leader column uses the exact cumulative error. The program scores each account, and the coordinator ranks the pair. [Exact errors and slots](checkpoints.csv) · [Verification boundary](GATE.md) · [Browser checks](README.md)','']
for(const [name,title] of Object.entries(labels)){
  const c=JSON.parse(readFileSync(dir+name+'-receipt.json'))
  const ranking=await audit(c)
  const a=c.records[0],points=ranking?compareCheckpoints(c).points:[]
  out.push('## '+title,'','Room `'+c.scope.id+'` · [Signed capture]('+name+'-receipt.json) · T0 `'+a.t0+'`','',
    '| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- |')
  for(const [j,tx] of c.txs.entries()){
    const k=j-1,lock=k<0,voided=k===a.accepted
    const label=lock?'Lock':!k?'T0':'+'+4*k+'s'+(voided?' VOID':'')
    const price=lock?a.lockPrice:a.actual[k],pub=lock?a.lockPublish:a.published[k]
    const row=[link(label,tx),lock?a.lockedAt:a.t0+4*k,pub,price]
    const lead=points[k-1]?.leader
    if(k>0&&ranking)row.push(...ranking.players.map(p=>Math.abs(p.deltas[k-1]).toFixed(6)),lead===null?'Tie':'AB'[lead])
    else row.push('—','—','—')
    out.push('| '+row.join(' | ')+' |')
  }
  if(!ranking){
    out.push('','Both accounts logged reason 4 and score sentinel 65535. A late observation is visible for diagnosis. Neither side received a final score or commit.','')
    continue
  }
  out.push('','| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |',
    '| --- | --- | ---: | ---: | --- | --- | --- |')
  for(const [i,s] of c.slots.entries()){
    const {snapshot,commit,delegation}=c.receipts[i]
    const p=ranking.players[i]
    out.push('| '+['AB'[i]+' · `'+c.scope.wallets[i]+'`','[#'+s.id+']('+explorer(s.address,'address')+')',
      (p.score/100).toFixed(2)+'%',p.mean.toFixed(9),link('Delegate',delegation,true),
      link('Commit',commit),link('Snapshot',snapshot,true)].join(' | ')+' |')
  }
  out.push('',ranking.winner===null?'Exact tie.':'**'+'AB'[ranking.winner]+' won by '+ranking.margin.toFixed(9)+
    ' bps off-chain.** The final lead began at +'+4*compareCheckpoints(c).decisive+'s.','')
}
const markdown=out.join('\n')
if(process.argv.includes('--write'))writeFileSync(dir+'RECEIPTS.md',markdown)
else assert.equal(readFileSync(dir+'RECEIPTS.md','utf8'),markdown)
