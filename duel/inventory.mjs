import inventory from './slots.json' with {type:'json'}

// 01–02 are the feasibility gate, 03–06 are recorded local tests. Keep
// a spare private pair (19–20) for a clean checkout and its SQLite store.
// Neither partition can allocate an account used by the other.
export const localPairs=inventory.duel.filter(s=>s.id===11000019||s.id===11000020)
export const previewPairs=inventory.duel.filter(s=>s.id>=11000007&&!localPairs.includes(s))
