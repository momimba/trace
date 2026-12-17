# TRACE verification · 17 December 2026

[Protected preview](https://trace20.vercel.app/) · [Frame measurements](timing.json) · [Public signed receipts](receipts/verified.json) · [Per-checkpoint calculations](receipts/checkpoints.csv)

## Four live devnet rounds

A fresh Device wallet played one round per market on the hosted preview in Chromium mobile emulation. The test activated Share as soon as the result controls entered the document. Card time runs from that click until the rendered canvas and all three actions were ready. Each saved PNG decoded to the corresponding ER score transaction.

| Market | Relic | Viewport | Score | Card ready | Contact to confirmation |
| --- | --- | --- | ---: | ---: | ---: |
| SOL | [#0178](https://trace20.vercel.app/?relic=178) | 390 × 844 | 82.12% | 50.9 ms | 400–417 ms |
| BTC | [#0179](https://trace20.vercel.app/?relic=179) | 360 × 780 | 83.99% | 51.5 ms | 583–584 ms |
| ETH | [#0180](https://trace20.vercel.app/?relic=180) | 390 × 720 | 76.47% | 49.8 ms | 550 ms |
| HYPE | [#0181](https://trace20.vercel.app/?relic=181) | 390 × 720 | 88.10% | 50.0 ms | 550 ms |

All 20 contact rings appeared within 10.2 ms of their target on the display clock anchored to T0. The white playhead stayed on the gridline until the ER account advanced. The first score used its verified value and tier color on the first frame. Later score transitions settled within 180 ms plus one display frame.

The four committed accounts matched their finalized Solana devnet bytes. The offline checks verified 32 ER transactions plus delegation and snapshot receipts. An independent Python calculation reproduced all 24 oracle observations and 20 progress or final scores. Run `npm run verify:instant` from the repository root.

[Contact](SOL-contact.png) · [First confirmation](SOL-cp1.png) · [New best](BTC-result.png) · [Immediate Share](HYPE-immediate-share.png) · [Full HYPE PNG](TRACE-HYPE.png)

## Browser coverage

Chromium and WebKit ran at 390 × 844, 360 × 780, 390 × 720, 1280 × 800 and 1440 × 900. On the hosted preview, 80 warm market changes kept the switcher in place with no price, chart or connection placeholders. Click handlers took at most 2 ms. The same runs checked the guide, leaderboard alignment and footer.

Local browser replays used recorded ER progress with a 700 ms confirmation delay. They also stalled fonts, held the score signature, failed PNG encoding and tested inline Copy TX with a simulated transfer. The live rounds made no transfers. These were browser measurements on one machine with emulated mobile viewports. Network and hardware timing can vary.

[Draw](breakout.png) · [Adjust the error](SHAKY.png) · [Preview a transfer](preview-transfer.png) · [Earlier four-market verification](../finish-evidence/README.md)
