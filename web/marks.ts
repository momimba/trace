import Phantom from './wallets/phantom.svg'
import Solflare from './wallets/solflare.svg'
import Backpack from './wallets/backpack.svg'
import Jupiter from './wallets/jupiter.svg'

const paths={
  back:'<path d="M20 12H4m7 7-7-7 7-7"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  paste:'<rect x="8" y="2" width="8" height="5" rx="1.7"/><path d="M8 5H5a1 1 0 0 0-1 1v15h16V6a1 1 0 0 0-1-1h-3M8 12h8M8 16h6"/>',
  xmark:'<path d="M4 3h4.8L20 21h-4.8L4 3ZM4 21l6.9-8.1M13.2 10.1 19.5 3"/>',
  pencil:'<path d="m15 5 4 4M4 20l5-1L21 7a2.8 2.8 0 0 0-4-4L5 15zM12 20h8"/>',
  lock:'<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3"/>',
  clock:'<circle cx="12" cy="13" r="8.5"/><path d="M12 13V8m-3-7h6m-3 0v3m6 3 2-2"/>',
  wallet:'<path d="M20 8H5a2 2 0 0 1-.5-4L17 2v6"/><path d="M3 6v12a3 3 0 0 0 3 3h14V8"/><rect x="14" y="12" width="7" height="5" rx="1.5"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  again:'<path d="M3 11a9 9 0 1 1 2.3 7M3 4v7h7"/>',
  undo:'<path d="m9 4-6 6 6 6m-5-6h10a7 7 0 0 1 7 7v2"/>',
  share:'<circle cx="5" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8 10.5 7-4M8 13.5l7 4"/>',
  send:'<path d="m3 10 18-7-7 18-3-8-8-3ZM11 13 21 3"/>',
  right:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  link:'<path d="M13 4h7v7m0-7L10 14m-1-9H5v15h15v-5"/>',
  x:'<path d="M6 6 18 18M6 18 18 6"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  verify:'<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Z"/><path d="m8.5 11.5 2.5 2.5 4.5-5"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M15 5V3H4v12h1"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  warn:'<path d="M12 8v5m0 4h.01M2 20 12 3l10 17Z"/>',
  pulse:'<path d="M2 13h5l4-9 4 16 3-7h4"/>',
  caret:'<path d="m9 6 6 6-6 6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
  ticket:'<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 5v3m0 3v2m0 3v3"/>'
}
export function icon(name:keyof typeof paths,size=18){
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>'
}

// Bundle official vectors for the picker, even without an installed adapter.
// Never inject extension-supplied markup. Source notes live in wallets/.
const walletMarks={Phantom,Solflare,Backpack,Jupiter}
export const providers=Object.keys(walletMarks) as (keyof typeof walletMarks)[]
export const walletMark=(name:typeof providers[number])=>
  '<img data-wallet="'+name+'" alt="" width="23" height="23" src="data:image/svg+xml;base64,'+walletMarks[name]+'">'
