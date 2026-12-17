# TRACE verification · 17 December 2026

[Play on the protected preview](https://trace20.vercel.app/) · [Open the HYPE result](https://trace20.vercel.app/?relic=166) · [Read the signed receipts](receipts/verified.json) · [Download the checkpoint data](receipts/checkpoints.csv)

## What ran on devnet

The [EU oracle recording](feeds.json) began at 09:30:08.240 UTC and ended at 09:30:38.360 UTC. Each of the 141 successful batched reads included the ER clock and all six candidate feeds. All four requested markets passed, so the two alternates stayed out of the product. There were no RPC errors during the probe.

| USD feed | Lazer ID | Valid reads | Distinct posting slots | Publish seconds | Largest gap | First exact 20s change, bps | Passing schedules |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | 6 | 141 | 141 | 30 | 1s | +4.287679829144775 | 8/8 |
| BTC | 1 | 141 | 141 | 30 | 1s | +11.748905288108759 | 8/8 |
| ETH | 2 | 141 | 141 | 30 | 1s | +3.1272547726478126 | 8/8 |
| HYPE | 110 | 141 | 136 | 31 | 1s | +1.729316699567864 | 8/8 |

[MagicBlock's feed list](https://github.com/magicblock-labs/real-time-pricing-oracle/blob/main/pyth_lazer_list.json) gives exponent −8 for every selected asset. The client and program use this fixed scale instead of reading the exponent field from the account. [The probe](../feeds.mjs) derives the PDAs from the oracle program, `price_feed`, `pyth-lazer` and the decimal feed ID. It checks the account owner, layout, embedded address and raw price.

The movement column uses the first observed publication and the publication exactly 20 seconds later, calculated as 10,000 × (end − start) / start. HYPE's first interval started at 09:30:08 UTC and the others started at 09:30:09 UTC. Several ER posts can share a publish second. The eight schedules overlap within the same recording. Each one needs a valid lock, an unscored baseline two seconds later, then +4, +8, +12, +16 and +20s. Timestamps and posting slots must increase strictly. Both publication-to-target and publication-to-ER-clock differences must be at most one second. There are no synthetic samples.

HYPE's largest absolute 20-second move in the probe was 6.5441 bps. All four markets retain a **12 bps mean absolute error** threshold. A larger end-to-end move can still score well if the line follows it. A short observation window cannot guarantee future availability.

### Eight signed rounds

| Relic | Market | Accuracy | Input and viewport | Transferred |
| --- | --- | ---: | --- | --- |
| #0161 | BTC | 89.22% | Wallet Standard test adapter, 390 × 844 | No |
| #0162 | HYPE | 46.01% | Same session, 390 × 844 | Yes |
| #0163 | ETH | 71.63% | Wallet Standard test adapter, 1280 × 800 | Yes |
| #0164 | SOL | 32.23% | Hosted touch, 390 × 844 | No |
| #0165 | BTC | 64.45% | Hosted touch, 360 × 780 | No |
| #0166 | HYPE | 87.79% | Hosted mouse, 1280 × 800 | Yes |
| #0167 | BTC | 72.43% | Hosted mouse, 1440 × 900 | No |
| #0168 | ETH | 83.45% | Hosted touch, 390 × 720 | Yes |

The [deployed program](../../phase1/evidence/multi-deployment.json) is `FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4` at devnet slot 534017121. Its rebuilt 43,728-byte binary matched SHA-256 `b71202300e5dad6b12cfadc400000855ad618d2b6b61e6bc2510fd9e00963024`. [The ER simulations](er-simulation.json) accepted a valid authorization and rejected invalid and expired approvals.

`npm run verify:multi` checks 72 successful ER transactions, delegation signatures and matching account bytes on ER and finalized Solana devnet. It also checks the historical missed-checkpoint case. Python independently reproduced all 40 progress or final scores from the raw account fields. All 48 samples, including the eight baselines, had the intended publication second. The integer publication timestamp gives second-level precision. The separate [Explorer check](explorer.json) opened six public links for #0168 and confirmed the expected transactions, account and program.

The first two rounds shared one real Ed25519 session approval. A second signature authorized the transfer. Early broadcasts required retries on those two rounds, and the first relay checks failed. The timing records retain those retries. After correcting the ER clock bounds and rechecking the relay, #0163–0168 received backup acknowledgments. One pre-lock RPC timeout at 390 × 720 preserved the drawing and used no account. A retry produced #0168. For #0166 the initial saved-history test looked for a URL on the nested text instead of the anchor. The corrected test re-opened that same account and verified its score link.

The [final preview](release.json) includes a correction to the diagnostic warning on the last failed relay broadcast. The browser assets, history function and program remained byte-identical to the versions used for the five hosted rounds. An [offline outage test](../../tests/markets.test.mjs) exercised all three failed attempts. The hosted check confirmed that the relay rejects unsigned input before scheduling. No additional round was consumed for this change.

## Independent Leaderboard check

The [account capture](standings.json) at 10:31:27 UTC contains three batches covering all 224 registered accounts. `npm run verify:board` recomputes scores and standings from the raw bytes, uses exact fractions for movement tie breaks and checks the first ten rows of both tabs against each browser run. The same script with `-- --live` reads fresh data into the ignored build directory.

| Metric | Captured value |
| --- | --- |
| Relics Minted | 125 |
| Verified Rate | 125 scored out of 126 settled, 99.21% |
| Median ER Tick | 101.5 ms over 60 client confirmations |
| Top Sniper | #0107 at 92.85% |
| Available multi-market accounts | 56 of 64 |

The median includes eight locks, eight baselines, 40 scored checkpoints and four transfers. The timings are client-reported, signed and stored with the Relic. Missing measurements are excluded. The protocol retains the most recent eight transfer durations per account.

## Browser checks

| View | 390 × 844 | 1280 × 800 |
| --- | --- | --- |
| Top Snipers | [Mobile](mobile-top.png) | [Desktop](desktop-top.png) |
| Recent Relics | [Mobile](mobile-recent.png) | [Desktop](desktop-recent.png) |

[Chromium](chromium.json) and [WebKit](webkit.json) covered both tabs and all four markets at 390 × 844, 360 × 780, 390 × 720, 1280 × 800 and 1440 × 900. The 154 hosted screenshots cover the [gameplay area](gameplay.png), [protocol strip](proof-strip.png), [owner state](non-owner.png), [proof drawer](proof.png), [Share feedback](share.png) and [footer](footer.png). Geometry checks found no horizontal overflow, no drawing-start displacement and no changes to the first viewport height. No page or console errors occurred in the completed runs. The 32 px emblems share a 36 px column. Rows remained 80 px on phones and 57 px on desktop.

- [Five hosted rounds](rounds.json) kept the same dock geometry for 33 sampled reveal frames each. Each exported QR code decoded to that round's actual scoring transaction. See [live tracking](tracking.png), [result](result.png), [transfer](transfer.png) and [HYPE card](TRACE-0166.png).
- [The hosted file check](preview-assets.json) verified the client, CSS, HTML, mark and social image against local bytes. It also checked the four official wallet icons and 40 existing card points. [Isolated clipboard checks](clipboard.json) matched the saved PNG pixel for pixel.
- [Delayed responses](race.json) never replaced the next selection. Recovery checks in [Chromium](recovery-chromium.json) and [WebKit](recovery-webkit.json) blocked specific reads and clipboard APIs. Retry kept the permalink, the full TX could be selected manually, the X hint cleared, and repeated failed locks preserved the line without scrolling or sending.
- [TOP 10 SNIPER](top-ten.png) and [NEW BEST](best.png) were exercised with read-only local replays of already committed #0107 and #0128. [Chromium](awards-chromium.json) and [WebKit](awards-webkit.json) both checked all five sizes. No new round earned either badge at reveal.
- The [baseline](before.json) reproduced incorrect owner actions, lost reconnect state, the inactive mark and the hidden Copy image action. The checks use mobile emulation and test adapters. Physical Android Phantom, installed wallet prompts and a real X post were outside the browser runs. The X composer was intercepted before posting.

## Rank design

[Abu Musa's gaming Leaderboard](https://dribbble.com/shots/27414819-Leaderboard-Gaming-Platform) showed how a metallic angular frame can keep a small numeral legible. [Naimur Rahman's crypto table](https://dribbble.com/shots/25754782-Crypto-Leaderboard) informed the fixed columns and quiet row backgrounds. [Ivan Kalkaev's Web3 UI](https://dribbble.com/shots/26542120-Crypto-Web3-Dark-Theme-UI) informed the narrow specular highlights. [Mobbin's mobile leaderboard collection](https://mobbin.com/explore/mobile/screens/leaderboard) helped check the stacked phone layout. The [Behance Rank Icons project](https://www.behance.net/gallery/114672481/Rank-Icons-UI-Design) was available through its indexed description only.

The [original TRACE emblems](../../web/rank.ts) combine a reticle, a Sora numeral and three, two or one rising trace marks. The first face catches a gold-to-lime highlight. The next two use platinum and copper. A 180 ms glow reacts to hover or keyboard focus. Reduced motion removes the transition. A pure trajectory peak and a brushed plate were considered. The reticle kept the numeral clearer at 32 px while connecting the Top Snipers title to the chart.
