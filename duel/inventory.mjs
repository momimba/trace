import inventory from './slots.json' with {type:'json'}

// Only the paired relay can use these slots. No fallback to a different
// pool, even when every account in the chosen partition has been used.
export const localPairs=[]
export const previewPairs=inventory.duel.filter(s=>
  [11000019,11000020,11000023,11000024,11000027,11000028].includes(s.id))
export const qaPairs=inventory.duel.filter(s=>s.id===11000029||s.id===11000030)
export const publicPairs=inventory.duel.filter(s=>s.id>=11000031&&s.id<=11000042)
export const qaLedger='v1/release-qa/duels.json'
export const publicLedger='v1/public-v11/duels.json'
