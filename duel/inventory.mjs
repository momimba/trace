import inventory from './slots.json' with {type:'json'}

// The candidate gets the last unused test pair (19–20) plus the four
// remaining hosted accounts. The hosted builds share a conditional ledger.
// Local development is read-only until it has another dedicated pair.
export const localPairs=[]
export const previewPairs=inventory.duel.filter(s=>
  [11000019,11000020,11000023,11000024,11000027,11000028].includes(s.id))
