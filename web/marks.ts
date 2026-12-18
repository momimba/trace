import Phantom from './wallets/phantom.svg'
import Solflare from './wallets/solflare.svg'
import Backpack from './wallets/backpack.svg'
import Jupiter from './wallets/jupiter.svg'

const paths={
  contract:'<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10ZM13 3v7h7M10 13l-2.5 2.5L10 18m4-5 2.5 2.5L14 18"/>',
  rollup:'<path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  github:'<path stroke="none" fill="currentColor" d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.8-.25.8-.56v-2.18c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.69-1.29-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.2 1.78 1.2 1.04 1.77 2.72 1.26 3.38.96.1-.75.41-1.26.74-1.55-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.31 1.2-3.12-.12-.29-.52-1.48.11-3.08 0 0 .98-.31 3.2 1.19a11 11 0 0 1 5.82 0c2.22-1.5 3.19-1.19 3.19-1.19.64 1.6.24 2.79.12 3.08.75.81 1.19 1.85 1.19 3.12 0 4.45-2.72 5.43-5.31 5.72.42.36.79 1.07.79 2.16v3.19c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z"/>',
  back:'<path d="M20 12H4m7 7-7-7 7-7"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted:'<path d="M3 9h4l5 5v5l-5-4H3zM10 6.6 12 5v3.6M16 8a6 6 0 0 1 1.4 5.3M19 5a10 10 0 0 1 1.5 11.4M2 2l20 20"/>',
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
