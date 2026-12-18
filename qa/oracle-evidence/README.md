# TRACE oracle recovery · 17 December 2026

[Protected live preview](https://trace20.vercel.app/) · [Relic #184](https://trace20.vercel.app/?relic=184) · [Browser and RPC observations](diagnostics.json) · [Signed receipts](receipts/verified.json) · [Checkpoint values](receipts/checkpoints.csv)

## Why the page paused and a lock would void

On the original deployment, headless Chrome counted 829 incoming frames on one socket over about 13 seconds. Four subscriptions were acknowledged. All 29 observed batched account reads returned HTTP 200. No HTTP 429, CORS, console or socket error explained the pause. The client was using the intended EU endpoint. The EU and US price accounts were advancing.

MagicBlock's [PriceUpdateV3 definition](https://github.com/magicblock-labs/real-time-pricing-oracle/blob/ab7f02e7fd7933363a4a9a99aa621e65e2b202d8/program/ephemeral-oracle/programs/ephemeral-oracle/src/state.rs) allocates 144 bytes and retains a 134-byte legacy layout. All four live accounts were 144 bytes. The browser required exactly 134 and silently discarded every quote on both transports. With no valid quote, the startup timer changed SYNCING to PAUSED after 4.2 seconds. Separately, the history decoder missed the [batched Pyth format](https://github.com/magicblock-labs/real-time-pricing-oracle/blob/ab7f02e7fd7933363a4a9a99aa621e65e2b202d8/program/ephemeral-oracle/programs/ephemeral-oracle/src/wire.rs). All 12 original history requests succeeded with empty samples.

The deployed round program also required exactly 134 bytes. Its observation had `valid=false` and zero price fields. That made the lock instruction record terminal `VOID` with reason 1, invalid oracle data, even when the transaction itself succeeded. Read-only simulations on all four markets reproduced it. Replaying a captured EU lock with the previous compiled program reproduced the same error locally.

## Integrity and availability

The [client](../../shared/protocol.mjs) and [program](../../relic/src/lib.rs) recognize both account lengths. They check MagicBlock ownership, the discriminator, full verification, the selected feed address and embedded ID, and the USD scale. The timestamps, raw prices and posting slots come from the verified account prefix. The [round rules](../../relic/src/round.rs) still require new timestamps and slots, publication within one second of both ER time and the checkpoint, and a posting slot no later than execution. Display history never supplies a quote, lock or checkpoint. No oracle value is generated or interpolated.

The [in-place upgrade](https://explorer.solana.com/tx/5in5NuQc31BuN3mxXedWndfTLhMoR3Lq4Pa6ihju6uRLZjLG598mrekCJqEJAg17RbGLLYm1qfQUrxo5TFunCijr?cluster=devnet) finalized at slot `534127380`. The [deployment record](../../phase1/evidence/multi-deployment.json) retains the original deployment and adds the signed upgrade. The live program hash matched the tested 43,656-byte binary. All 224 registered accounts had identical addresses, owners and data immediately before and after the upgrade. All 41 unused rounds survived.

Each page uses one WebSocket for all four markets and any active Relic. A missed heartbeat triggers a reconnect with capped exponential backoff and jitter, including when a socket opens but never sends a first tick. The fallback reads all four feeds and Clock in a single request, at most one in flight, normally at least 500 ms apart. Wake, online and **Retry** cancel an obsolete read and request fresh data immediately. HTTP 429 responses defer retries according to Retry-After. A normal hidden tab keeps its subscriptions. Freeze and pagehide retire them before eviction. Restore recreates them and reattaches the Relic watch.

Display eligibility expires by publication age or time since delivery at seven seconds. Locking also requires the publication second to be within one second of the estimated ER clock and delivery within 1.5 seconds. Each asset expires independently. A paused draft is preserved.

## Direct read-only probes

At 16:42:59 UTC the initial EU reading for each market advanced from 1797525768 to 1797525778 and was 1.024 seconds old. US advanced from 1797525768 to 1797525779 and was 0.308 seconds old. An additional individual Router HYPE request timed out at 6.5 seconds.

The following pairs were sampled from 17:18:52 to 17:19:03 UTC, with ten seconds between the first response and next request. Age uses the local receive time minus the second publication timestamp. Counts are price notifications per market in a 10.5-second WebSocket observation.

| Endpoint | Market | First publish_ts | Last publish_ts | Age (s) | Change (s) | WS notifications |
|---|---|---:|---:|---:|---:|---:|
| MagicBlock EU | SOL, BTC, ETH | 1797527932 | 1797527942 | 0.961 | +10 | 188 each |
| MagicBlock EU | HYPE | 1797527932 | 1797527942 | 0.961 | +10 | 47 |
| MagicBlock US | SOL, BTC, ETH | 1797527932 | 1797527943 | 0.376 | +11 | 179 each |
| MagicBlock US | HYPE | 1797527932 | 1797527943 | 0.376 | +11 | 45 |
| MagicBlock Router | All four | unavailable | unavailable | — | — | 0 |
| Solana devnet | SOL | 1745852560 | 1745852560 | 51675382.704 | 0 | 0 |
| Solana devnet | BTC | 1746458791 | 1746458791 | 51069151.704 | 0 | 0 |
| Solana devnet | ETH | 1745852524 | 1745852524 | 51675418.704 | 0 | 0 |
| Solana devnet | HYPE | 1746568046 | 1746568046 | 50959896.704 | 0 | 0 |

All eight HTTP requests returned 200. Router returned JSON-RPC `-32604` for both batches and `-32603` on all four subscriptions. Solana devnet acknowledged the subscriptions but showed delegated snapshots. The app reads and scores on the EU validator. There is no cross-validator price substitution.

## One live round

An isolated Device wallet locked SOL on [trace20.vercel.app](https://trace20.vercel.app/) at 17:07:03 UTC. ER LIVE stayed green through drawing, locking, tracking and result. The [lock](https://explorer.solana.com/tx/45uCUBGb73vTYW4CXSJUwBxws96umH1L5YExqNLqMjRgSXdkEHj95VjZTfbiyaX5qP2ifhJdsdGexJiuCJGnsQgx?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) confirmed in 124 ms. Relic #184 [scored 88.69%](https://explorer.solana.com/tx/2bcUtk5dCDifDgWasNTBUknEHwo7vDAF5TJhFxw98gujMouTvwU9H8yWajqywetbUz6N5mcnzyNyzvbpkRnwMFE2?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) with grade SNIPER. Every publication matched its target second at T0 and +4, +8, +12, +16 and +20. Eight signed ER transactions verified. The [finalized Solana snapshot](https://explorer.solana.com/tx/2nvHsarBFmc3ba8oHsZLyB6CABaRc4e8VfEKtzjPcFsgeG98JTzS7kvXMzmtgRFv6KtFS4hP4kVdxrTrxWpfcZxM?cluster=devnet) matched ER data byte for byte. Python reproduced the score and all five intermediate or final accuracy values.

Only #184 changed in the final 224-account comparison. The top entry remained #107. At 17:19:04 UTC the original sponsor had 13.891761577 finalized devnet SOL, 40 unused prepaid accounts and no locked rounds. The three most recent provisions cost 0.00561012 SOL apiece. Another 41 would cost about 0.23001492 SOL at that rate. No additional accounts were provisioned.

The real round ran on the first corrected deployment. A subsequent browser-only change closed the socket cleanly on native freeze to prevent a Chrome back-forward cache warning. The program and API builds were identical. The final deployment was verified read-only by reopening #184, comparing the six prices and timestamps to the receipts and checking the JS and CSS hashes. All four signed lock simulations returned LOCKED.

## Final browser checks

Times measure new account data and a visible ER LIVE state. Socket re-subscription is measured independently in [diagnostics](diagnostics.json). No HTTP 429, console errors or page errors occurred in these runs.

| Playwright | Socket drop | Hidden to visible | Online | Retry |
|---|---:|---:|---:|---:|
| Chromium 390×844 | 645 ms | 419 ms | 108 ms | 83 ms |
| WebKit 360×780 | 708 ms | 445 ms | 111 ms | 113 ms |

Native Chrome also generated trusted hidden, freeze, resume and visible events in a background tab. It restored fresh data from all four accounts and ER LIVE in 90 ms and 129 ms after 8.5 and 11 seconds frozen. Each cycle replaced the socket once.

Both engines displayed changing prices matching real account notifications. Each market returned 44 history samples. With only SOL withheld, BTC, ETH and HYPE remained available. With all prices withheld, the guide, Top Snipers, Recent Relics, Inspect and the proof tables worked. The 16 Explorer links across #107 and #184 opened successfully. Solana Explorer may ask to connect to the custom EU RPC. The final deployment's 11 observed history invocations returned HTTP 200 in 8–220 ms.

## Repeat the checks

Run `npm run verify:oracle` to verify the captured round offline. Run `npm test` for the legacy and current oracle fixtures, invalid metadata, upgrade signature, transport and scoring regressions. Run `npm run probe:oracle` to collect new timestamps. With the local server running, `npm run qa:feed` exercises the browser using only live data and deliberate delivery interruptions. These checks do not submit any transactions.
