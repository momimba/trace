# TRACE verification · 17 December 2026

[Live Relic #0192](https://trace20.vercel.app/?relic=192) · [ER score transaction](https://explorer.solana.com/tx/2NzsJJAS2oguSW3Px3GRQKQ7v4dm5ivfLpjJFBpFSKBYhjq1b4jdjRdBThHgt9j1o6buXJnFxChKeeCmKR365TUD?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) · [Solana devnet snapshot](https://explorer.solana.com/tx/4HnJW5sVAqCMdWanxnUdFEptSqyGN82i44NtCorGTpHKfxSTMJ6pj7ijdLSYiL2KEQunZbqVgqQCLowX9T9sKto7?cluster=devnet) · [Checkpoint CSV](receipts/checkpoints.csv) · [Signed capture](receipts/verified.json) · [Browser measurements](measurements.json)

## What changed at T0

The [in-place upgrade](https://explorer.solana.com/tx/2UKk7TyBZJ63Nhf8WiT7ELvFAVBUPFV7ojV58KrMf7L2ZUDfQ4wTnhoQcB2KSAgde33txgJuTV4VCJ6EtD7mrPj?cluster=devnet) finalized at Solana devnet slot **534149380**. The address, account layout, signed drawing and Ed25519 authorization are unchanged. The [deployment history](../../phase1/evidence/multi-deployment.json) includes the loader receipt and executable hash.

All 224 registered accounts had the same address, owner and bytes immediately before and after the upgrade. The SHA-256 digests in [measurements.json](measurements.json) cover the ordered arrays of these three fields. Both reads found 148 scored Relics and 33 free slots in the active pool. The only subsequent change at the time of verification was the test round #0192. It brought the total to 149 scored, 150 settled and **32 of 64 sponsored slots free**. #0107 stayed first at 92.85%.

New locks use formula 3. T0 is the first accepted oracle sample, two seconds after the lock instruction. The program treats each signed vertex as a ratio to the drawing center. The verifier applies the same ratios to the T0 price. The USD prediction shown in the drawer is rounded only for display.

```text
delta[i] = 10000 × (actual[i] / actual[0] − stroke[4i−1] / center)
mean     = sum(abs(delta[i])) / number of verified checkpoints
score    = max(0, 10000 − floor(mean × 10000 / 12)) / 100
```

The [program](../../relic/src/round.rs) uses integer cross-products and truncates the penalty once. The [client](../../shared/scoring.mjs) validates the same integer score on every receipt. The [Python verifier](../../phase1/recompute.py) independently recomputes it with rational arithmetic. A late or invalid oracle update still voids the round.

| Historical capture | Draw-to-T0 move | Original score retained | Same signed data replayed under formula 3 |
|---|---:|---:|---:|
| [BTC #0187](https://trace20.vercel.app/?relic=187) | +6.51181 bps | 29.13% REKT | 83.39% CLEAN |
| [SOL #0189](https://trace20.vercel.app/?relic=189) | −1.54823 bps | 51.61% SHAKY | 64.51% SHAKY |

The nearly flat BTC drawing encoded a +0.20056 bps offset at each checkpoint. The replay keeps that offset. A separate [Rust control](../../tests/relic.rs) encoded exactly zero at the drawing, lock and T0 prices. Each scored 81.72% against the same BTC samples.

## Three-second signing delay

The [compiled-program test](../session-program.mjs) advances the VM by 3,000 ms between drawing and approval. The unmodified EU feed accounts show a +1.84935 bps price move. Two Ed25519-authorized locks, one delayed and one immediate, received the same six oracle observations. Both produced **79.74%, 54.24%, 39.80%, 29.10%, 13.06%**. Drift was **0.00 percentage points** at all five checkpoints. The legacy formula produced different scores for these controls.

The [single live run](../t0-live.mjs) used Chromium at 390×844, an isolated Wallet Standard adapter and a real Ed25519 key. It delayed the one Sign Message approval by 3,000 ms. There were zero wallet transaction prompts. BTC moved from $46,169.05 at drawing time to $46,164.67235512 at lock and $46,164.28795769 at T0. ER verified all six publications at their exact target seconds.

| #0192 | Live delta pill | ER accuracy |
|---|---:|---:|
| +4s | −0.4155 bps | 96.54% |
| +8s | +0.1679 bps | 97.57% |
| +12s | +0.7358 bps | 96.34% |
| +16s | +1.3003 bps | 94.55% |
| +20s | +5.2430 bps | **86.90% SNIPER** |

The full-precision mean is 1.57247384 bps. The four-decimal pills give 1.57250 bps. Both produce **86.90%**, matching ER, Result and PNG exactly. Eight ER signatures, the score logs and the byte-identical finalized base account are in the capture. The card QR resolves to the ER score transaction. The missing +16s browser latency is excluded from medians. That sample has its own verified price, slot and signature.

## Browser checks

Chromium and WebKit ran at 390×844, 360×780, 390×720, 1280×800 and 1440×900. The protected preview was checked with live markets and each of the three Relics above. The final client includes the switcher, connection recovery, cache finality and initial time-cursor refinements made after the live round. Chromium reproduced the original PNG byte for byte at every size. WebKit produced its own consistent rasterization.

Each pair lists Chromium first and WebKit second. The guide columns count canvas repaints per second. The replay column measures animation frames over 21 seconds. Switch handler time measures the synchronous market change. The visible capsule travels for 240 ms while live data is already available.

| Viewport | Guide 1 fps | Guide 2 fps | Replay fps | Slowest warm switch |
|---|---:|---:|---:|---:|
| 390×844 | 60.01 / 60.02 | 60.04 / 60.02 | 60.00 / 59.95 | 1.0 / 2.0 ms |
| 360×780 | 59.97 / 60.39 | 60.01 / 59.92 | 60.00 / 60.02 | 0.9 / 2.0 ms |
| 390×720 | 59.98 / 60.73 | 59.96 / 59.97 | 60.00 / 60.02 | 1.1 / 2.0 ms |
| 1280×800 | 59.98 / 60.06 | 60.02 / 60.02 | 60.00 / 60.03 | 1.0 / 2.0 ms |
| 1440×900 | 59.95 / 60.11 | 59.97 / 60.19 | 60.00 / 60.02 | 1.0 / 2.0 ms |

Across all ten replays there were zero stationary playhead frames. The first interval in the 390×844 WebKit run took 43 ms. During the 300 ms before each crossing through one second after it, the longest intervals were 16.8 ms in Chromium and 20 ms in WebKit.

- The live run measured 60.0 fps. The final code also replayed the signed observations at normal speed with 700 ms delivery delays. The time cursor moved through every crossing. A separate three-second hold kept Result hidden pending the finalized read. The 220 ms roll landed in the final color before the grade appeared.
- The guide uses real SOL observations. Smoothing affects pixels only. The market switch tests measure fixed button positions, rapid reversals, immediate reduced-motion selection, four warm subscriptions and zero blank charts. Each browser completed the five sizes without horizontal overflow or console errors.
- The 21-sample header median counts available round measurements once. The activity rail includes all recorded confirmations, including transfers. The impact colors use absolute error bands ending at 3, 6 and 9 bps, with pink above 9.
- Mobile Web Share success, cancellation, rejection and missing support were exercised with browser capability stubs. The long-press image, clipboard and desktop download matched the PNG. The checks did not use a physical Phantom WebView or open a native share sheet.

## Repeat without spending a slot

```sh
npm test
npm run verify:t0
npm run verify:board
```

For the sBPF replay, use the local toolchain described in [the test](../session-program.mjs). With the app running locally, run the following in a second terminal. The drawing check uses an isolated Playwright browser installation and the `--dry` flag prevents any lock.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/browsers"
npx playwright install chromium webkit
npm run qa:instant
ENGINE=webkit npm run qa:instant
npm run qa:checkpoints -- --cadence
ENGINE=webkit npm run qa:checkpoints -- --cadence
node qa/matrix.mjs --dry
```
