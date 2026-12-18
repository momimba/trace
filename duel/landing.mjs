import assert from 'node:assert/strict'

// Keep the signed-out entry immediately after the draw prompt. No wallet,
// invite or capacity lookup is needed to show it on the solo page.
export function withDuelEntry(html,preview=false){
  const dock='aria-label="Round controls"></section>'
  assert.equal(html.split(dock).length,2)
  assert(!html.includes('id="createDuel"'))
  const link='<a id="createDuel"'+(preview?' data-preview':'')+' href="/duel.html#new">Create duel</a>'
  // Both links back to solo perform a normal document navigation. Set the
  // canvas color before the stylesheet arrives, including on a cold load.
  return html.replace('<head>','<head>\n  <meta name="color-scheme" content="dark">\n  <style>html{background:#07090d}</style>')
    .replace('</head>','<link rel="stylesheet" href="/duel.css"></head>')
    .replace(dock,dock+'\n    '+link)
}
