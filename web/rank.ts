// The three podium crests are drawn on a 32px grid. Broken sight lines
// leave the face clear for one numeral even at 1×. The marks at 12 o'clock
// count down from three rising traces to one.
const podium=[
  {
    light:'#fff4bb',metal:'#f7d86a',shade:'#b87a23',gleam:'#c8ff2e',face:'#39301b',
    rim:'M2 9 9 2H23L30 9V21L25 26 16 31 7 26 2 21Z',
    core:'M4 10 10 4H22L28 10V20L23.7 24.3 16 28.5 8.3 24.3 4 20Z',
    bevel:'M6 13V10.8L10.8 6H21.2L26 10.8V13M6 19V19.3L10 23.2 16 26.4 22 23.2 26 19.3V19',
    signals:'M10 5 12 1H15L13 5ZM14.5 5 16.5 1H19.5L17.5 5ZM19 5 21 1H24L22 5Z',
    cut:'M9 1H24L22 6H9Z',tip:'M10 24 16 26.5 22 24 16 28Z',
  },
  {
    light:'#ffffff',metal:'#f1f5f9',shade:'#758399',gleam:'#b7ccdf',face:'#283342',
    rim:'M2 9 10 3H22L30 9V22L16 30 2 22Z',
    core:'M4 10 10.5 5H21.5L28 10V21L16 27.8 4 21Z',
    bevel:'M6 13V11L11 7H21L26 11V13M6 19V20L16 25.7 26 20V19',
    signals:'M12 6 14 2H17L15 6ZM16.5 6 18.5 2H21.5L19.5 6Z',
    cut:'M11 2H22L20 7H10Z',tip:'M12 24 16 25.5 20 24 16 27Z',
  },
  {
    light:'#ffceb0',metal:'#e59a63',shade:'#9e5b32',gleam:'#f1b387',face:'#37241d',
    rim:'M3 9 8 4H24L29 9V21L21 28H11L3 21Z',
    core:'M5 10 9 6H23L27 10V20L20 26H12L5 20Z',
    bevel:'M7 13V11L10 8H22L25 11V13M7 19 13 24H19L25 19',
    signals:'M14 7 16 3H19L17 7Z',
    cut:'M13 3H20L18 8H12Z',tip:'M13 24H19L16 25.5Z',
  },
]

export function rankIcon(rank:number){
  const tier=podium[rank-1]
  if(!tier)return '#'+rank
  const id='rank-'+rank,metal='url(#'+id+')'
  return `<svg role="img" aria-label="Rank ${rank}" class="crest" width="32" height="32" viewBox="0 0 32 32" fill="none">
    <defs>
      <linearGradient id="${id}" x1="20%" y1="0%" x2="65%" y2="100%">
        <stop stop-color="${tier.light}"/><stop offset=".24" stop-color="${tier.metal}"/>
        <stop offset=".49" stop-color="${tier.shade}"/><stop offset=".52" stop-color="${tier.light}"/>
        <stop offset=".75" stop-color="${tier.metal}"/><stop offset="1" stop-color="${tier.gleam}"/>
      </linearGradient>
      <linearGradient id="${id}-face" x2="0%" y2="100%">
        <stop stop-color="${tier.face}"/><stop offset=".9" stop-color="#080b10"/>
      </linearGradient>
    </defs>
    <path d="${tier.rim}" fill="${metal}"/>
    <path d="${tier.core}" fill="url(#${id}-face)" stroke="#07090d" stroke-width=".8"/>
    <path d="${tier.bevel}" stroke="${tier.metal}" stroke-width=".9" opacity=".65"/>
    <path d="${tier.cut}" fill="#10131a"/><path d="${tier.signals}" fill="${metal}"/>
    <path d="M0 16H7M25 16H32" stroke="#090b0f" stroke-width="4"/>
    <path d="M0 16H7M25 16H32" stroke="${tier.metal}" stroke-width="2"/>
    <path d="${tier.tip}" fill="${tier.gleam}"/>
    <text x="16" y="21.5" text-anchor="middle" fill="${tier.light}" font-family="Sora" font-weight="800" font-size="15">${rank}</text>
  </svg>`
}
