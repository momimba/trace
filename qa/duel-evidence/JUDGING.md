# TRACE Duel · Judging preview measurements · 18 December 2026

[Paired transactions](RECEIPTS.md#judging-preview-qa) · [Measurements](judging-timing.csv) · [Laptop](judging-laptop.png) · [Touch layout](judging-phone.png)

At the time of this check, production still ran the previous release. The isolated QA pair and solo test slot were used. The commands below reproduce either perspective offline.

## What changed on screen

| Measured interval | Recorded laptop | Preview laptop | Recorded Android | Preview touch profile |
| --- | ---: | ---: | ---: | ---: |
| +4s to green | 1,618 ms | 512 ms | 1,414 ms | 789 ms |
| +8s to green | 1,627 ms | 576 ms | 1,913 ms | 423 ms |
| +12s to green | 1,577 ms | 612 ms | 1,062 ms | 507 ms |
| +16s to green | 1,602 ms | 576 ms | 1,548 ms | 439 ms |
| +20s to green | No live check | 576 ms | No live check | 419 ms |
| +20s to first cyan stroke | 2,010 ms | 1,164 ms | 1,480 ms | 1,214 ms |
| Cyan sweep on the candidate | — | 655 ms | — | 651 ms |

The two recordings show [one public round](RECEIPTS.md#recorded-public-duel-90631d). The preview figures come from one **different** isolated devnet round, using two fresh Chromium profiles on the same laptop. The phone profile used touch input at 366 × 596 CSS pixels, estimated from the recording. The laptop viewport was 1512 × 757. These observations include device, network, feed and clock differences. The controlled replay below isolates the change in software.

**Reviewed footage.** All three clips were decoded from start to finish, 6,564 frames in all. Timed contact sheets, denser transition frames and presentation timestamps were used to measure the white beam, the green checks and the first visible cyan. The beam intercept is an estimate within roughly one frame. Footage alone cannot time the validator, worker or network.

- **Trace_web_duel.mov, 67.88 s.** Estimated T0 at 00:17.248. Green at 00:22.867, 26.875, 30.825 and 34.850. The clock reached the end at 00:37.248. Cyan appeared at 00:39.258.
- **trace_mob_duel.mp4, 62.62 s.** T0 at 00:15.925. Green at 00:21.339, 25.838, 28.987 and 33.473. End at 00:35.925, cyan at 00:37.405. A white frame sequence at 00:02.880–03.316 preceded the lobby. With styles delayed 1.55 s and light and dark preferences, Chromium retained the dark source page until first paint. WebKit's first content appeared after CSS and Join was dark. The recording doesn't establish that TRACE produced the white flash, so the entry page is unchanged. Android browser startup, system UI and physical touch latency still need a device check. Join showed feedback at about 00:05.06 and drawing by 00:05.44.
- **solo play.mov, 28.32 s.** T0 at 00:04.736. Green at 00:09.367, 13.467, 17.333, 21.358 and 25.400, about 630, 730, 597, 622 and 664 ms after crossing. Solo was the reference. Its code and leaderboard are unchanged.

**Result focus.** In the recorded duel B led throughout. The old view landed on +4s with a 3.0 bps lead under the final 2.8 bps headline. The preview lands on +20s and 2.8 bps. A genuine reversal still lands on the change, such as [the +12s replay](RECEIPTS.md#guest-duel-3). Equal running errors never create a reversal. The existing card template is unchanged.

[Same receipt before](judging-before.png) · [After](judging-after.png) · [Final pending state](judging-pending.png) · [Verified effect](judging-impact.png) · [Round proof](judging-proof.png)

## From the target to the screen

Solo receives a direct account subscription plus poll and submission reads. Duel previously waited for the relay to check both accounts, update the durable room and answer another periodic browser poll. The fifth sample went straight into the result path. The preview starts a bounded signed state request near each deadline. The server can return a newly finalized pair before the regular room write completes. It checks the session, creators, matching lock, signed strokes and unchanged prefix. A fallback display quote can travel in the same read. A clock crossing only shows neutral feedback. The app uses the same continuously advancing cursor.

At +20s the page says **Verifying final checkpoint…** until it has the sample. The final state read overlaps the price read. The worker checks both histories while preparing the commit messages. No verdict is released until the normal room result and independent browser checks succeed. The opponent's line stays out of the live view. Signed transactions are public. **Individual scores verified on MagicBlock ER · Duel ranking computed off-chain.**

The live room was `ea33193cf9fd4e94b45ebe35b32eb322`. All times below are milliseconds. **Server** is measured from the UTC target to the verified read that served that seat. The response was assembled within the same millisecond in all ten cases. **Received**, **accepted** and **painted** use the browser's own white beam crossing as zero. Each cell gives laptop A / touch B.

| Target UTC | Server | Received | Accepted | Painted | Acceptance to paint |
| --- | ---: | ---: | ---: | ---: | ---: |
| 16:14:00 · +4s | 255 / 258 | 500.9 / 766.7 | 500.9 / 766.7 | 512.4 / 788.7 | 11.5 / 22.0 |
| 16:14:04 · +8s | 319 / 312 | 558.6 / 405.0 | 558.6 / 405.1 | 576.4 / 422.6 | 17.8 / 17.5 |
| 16:14:08 · +12s | 331 / 333 | 587.4 / 487.0 | 587.5 / 487.0 | 612.4 / 506.6 | 24.9 / 19.6 |
| 16:14:12 · +16s | 312 / 319 | 554.3 / 417.1 | 554.3 / 417.2 | 576.4 / 438.6 | 22.1 / 21.4 |
| 16:14:16 · +20s | 322 / 318 | 564.5 / 405.7 | 564.5 / 405.7 | 576.4 / 418.6 | 11.9 / 12.9 |

The server's read is an upper bound on when the record became observable. Oracle publication and ER execution have whole-second resolution. Client and server clocks differ, and B re-established its clock after +4s. Subtracting these two time bases would give an unreliable one-way network estimate. Client receipt means parsed JSON, acceptance follows the prefix checks, and Chromium Element Timing reports first presentation of the new green element. Neutral states appeared 1.7–15.4 ms after crossing. The result arrived 1,070 / 1,118 ms after +20s, followed by the independent checks and first cyan draw. The chart bounds stayed fixed through the verdict on both devices.

## Controlled comparison

The original 24 deployed files and all 24 preview files matched their respective local packages. The [signed public capture](public-90631d-receipt.json) supplied every observation and both drawings. Both builds used the same modeled timings for availability at 620 ms, room visibility at 820 ms, a 55 ms store read and 28 ms paired read. Only transport and availability were simulated. No live display ticks were invented. The offline chart reports a delayed feed.

| Chromium profiles | First four checks after crossing | Fifth check | First cyan after +20s |
| --- | ---: | ---: | ---: |
| Original · 140 ms RTT, two runs | 1,034–1,354 ms | — | 1,074–1,755 ms |
| Preview · 140 ms RTT | 847–861 ms | 847–861 ms | 1,237–1,238 ms |
| Original · 560 ms RTT, two runs | 1,154–1,987 ms | — | 2,297–2,323 ms |
| Preview · 560 ms RTT | 1,048–1,068 ms | 1,049–1,052 ms | 1,888 ms |

The earlier normal-speed poll occasionally landed just as the result became visible, beating the preview's cyan time. The preview reduced the slower waits and showed the fifth check in every run. Chromium's acceptance-to-presentation range was 7.5–35.2 ms across 20 replay checks. WebKit used a two-animation-frame estimate of 19–33 ms. The phone plot previously changed from 316 to 202 CSS pixels high. It now holds 188 pixels throughout at this short height. The desktop plot holds 284 pixels. This reserves space for the result throughout the round.

## Live proof and release checks

- One [paired lock](https://explorer.solana.com/tx/24hgQwoYKTwubbxJxkdih2JimzEntFSsuUocFLTd47nL2WCy3nZ93v44XhcfdrQmFzLEy5wAbqb1DyRgxzJALZtM?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) gave both players lock price **$56.04984189**, publish timestamp `1797610433`, lock slot `1352951885` and T0 `1797610436`. The shared T0 price was $56.04786662. Both records have all five matching samples. At +16s the publication was one second before target, within the deployed window. Both executions occurred at the target second.
- A scored 66.52% and B scored 48.11%. A led throughout and won by 2.2091873947556007 bps, displayed as 2.2. Exact integer errors determined the ranking. The [two finalized snapshots](RECEIPTS.md#judging-preview-qa) match the ER bytes. All 17 proof URLs matched across both seats and opened in fresh profiles, along with both QR account destinations. Explorer can ask to connect to the MagicBlock EU RPC for ER links.
- A reloaded just after Lock. B reloaded after +4s and after the result. Both retained the same seat, line, T0 and five ordered effects. The final reload skipped the reveal. No opponent drawing appeared in 75 pre-result responses. The chart averaged about 60 fps. Offline checks also covered direct ER failure, changed records, a missed-sample void, reduced motion and a full room.
- Fresh [solo](judging-solo.png) used only isolated test slot `11100006`, scored 75.34%, then passed Play again and a Relic reopen. No duel API calls or public slot requests occurred. No deployed program, scoring, existing Relic, production inventory or project protection changes were made.
- The one QA pair cost 0.01122024 devnet SOL total. Its slots `11000043` and `11000044` are spent. Five public pairs remained at 16:16 UTC on 18 December, using the finalized empty accounts and the reservation ledger.

## Recheck without a live round

From the duel checkout with dependencies, Python 3 and Playwright's browser binaries installed, run the following. The last command builds a self-contained `build/duel-review.html` with the preview, recorded public round and lead reversal.

```sh
npm run verify:duel
node duel/build.mjs --qa
node qa/duel-latency.mjs release/public
ENGINE=webkit node qa/duel-latency.mjs release/public build/qa-duel-webkit
npm run review:duel -- judge-live public-90631d guest-3
```

The full suite passed type checking, 91 JavaScript tests, 16 Rust tests and all nine verification commands. The offline audit covers 14 pairs and 96 paired receipts, including the void. The full viewer passed both perspectives for 13 scored rounds in Chromium and WebKit across six viewport sizes.
