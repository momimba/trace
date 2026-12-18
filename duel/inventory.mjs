import inventory from './slots.json' with {type:'json'}

// Only the paired relay can use these slots. No fallback to a different
// pool, even when every account in the chosen partition has been used.
export const localPairs=[]
export const previewPairs=inventory.duel.filter(s=>
  [11000019,11000020,11000023,11000024,11000027,11000028].includes(s.id))
export const qaPairs=inventory.duel.filter(s=>s.id===11000043||s.id===11000044)
// Keep the initial release in the shared pool, including its used records.
// 43–46 belong to isolated judging and recording sessions.
export const publicPairs=inventory.duel.filter(s=>
  s.id>=11000031&&s.id<=11000042||s.id>=11000047&&s.id<=11000536)
export const publicSlotCount=12+490
export const qaLedger='v1/judging-qa/duels.json'
export const publicLedger='v1/public-v11/duels.json'

// The duel function receives a registry with no solo entries. Only the
// isolated solo bundle and its QA checks need these slots.
export function testSoloPool({qa,preview}){
  if(qa)return inventory.solo.filter(s=>s.id===11100006)
  return preview?inventory.solo.slice(1).filter(s=>s.id!==11100006):inventory.solo.slice(0,1)
}
