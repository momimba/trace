# TRACE · Production verification

[Public app](https://trace20.vercel.app/) · [BTC Relic #0192](https://trace20.vercel.app/?relic=192) · [Measurements](measurements.csv) · [Mobile footer](mobile-footer.png) · [Signal contact](contact.png)

Vercel verified trace20.vercel.app as a production domain on the existing project. Anonymous HEAD requests to the [homepage](https://trace20.vercel.app/) and its [social image](https://trace20.vercel.app/og.png?v=reticle) both returned HTTP 200 directly. The HTML and PNG matched the release byte for byte.

## Browser checks

Each pair is Chromium / WebKit. Production timings start on the first drawable frame. The CSV separates network and startup time. The 20-second checkpoint test replays recorded devnet receipts.

| Viewport | Both engines | Entrance (ms) | Entrance (fps) | Round (fps) |
| --- | --- | ---: | ---: | ---: |
| 360 × 780 | Pass | 862 / 853 | 60.00 / 60.75 | 60.00 / 59.95 |
| 390 × 720 | Pass | 870 / 854 | 60.00 / 60.17 | 60.00 / 60.02 |
| 390 × 844 | Pass | 867 / 855 | 60.00 / 61.37 | 60.00 / 60.00 |
| 768 × 1024 | Pass | 854 / 861 | 59.99 / 60.93 | 60.00 / 60.01 |
| 1280 × 800 | Pass | 863 / 866 | 60.00 / 60.64 | 60.00 / 60.00 |
| 1440 × 900 | Pass | 854 / 860 | 60.00 / 60.93 | 60.00 / 60.00 |
| 1920 × 1080 | Pass | 853 / 856 | 60.01 / 60.39 | 60.00 / 59.98 |

All runs used dark mode and English with emulated viewport sizes. Chromium reported zero layout shift. Both engines held the chart and price bounds fixed, with at most 0.008 CSS px between the reticle and NOW. A separate replay held the first frame for 1.1 seconds and verified that an earlier keypress cancels the animation.

The production checks opened all four markets, the guide, wallet, standings, receipt drawer and Share Relic. Every browser read all 724 accounts and matched the ten highest scores in the independent scan. The local suite also covered both tabs and pagination, mobile touch input, the footer sweep, reduced motion, clipboard denial and recovery after wallet approval.

The mobile footer uses the desktop wordmark’s three offset outlines, with a six-second light sweep and a touch-controlled spotlight. The desktop spotlight matched eight reference screenshots byte for byte. The Device wallet back button remained stationary throughout its opening transition.

All four exported PNGs print trace20.vercel.app. Each QR code decoded to the corresponding Solana Explorer transaction proof. The X composer opened directly from the touch event with the clipboard request still pending.

In the ETH replay, HTTP took 3.1 seconds with the socket unavailable. Lock became available within 32 ms of the valid quote arriving. Copy confirmations reset after 2000–2003 ms. Signing, scoring and transfers used recorded data. The mobile X draft was intercepted before posting. No browser check consumed a sponsored round.

## Sponsored devnet rounds

At 2026-12-17T23:53:32.575Z, 510 of 564 active slots were available (500 new and 10 older). The sponsor held 11.082347177 devnet SOL. All 500 additional delegations finalized, from [#225](https://explorer.solana.com/tx/596SvYsQaRg5AkSKrMQNs5FzRRWwZB6LZESZQKJSmHhsbt9r8QT64JK3JREfTb8AgDZ3Qor22AEEnTBNgNuobAL9?cluster=devnet) through [#724](https://explorer.solana.com/tx/3YhS1mLz4giuk7C3J1ZQ3WGg8wm21cgTpxGL7g9YjaPGXHw8ipLFzFiKWLe9nyr7J5GomnjgQVKyNqi6SSvepP2u?cluster=devnet). The [active registry](../../phase1/multi-pool.json) contains the public signatures.

The deployed program hash and deployment slot 534149380 stayed unchanged. All 169 previously used accounts matched their original bytes. Live activity during the audit used #212, #213, #214 from the previously unused inventory.

The production upload contained 21 files. All 16 static files matched the tested build by SHA-256.

To reproduce the delayed quotes, first-frame guard and inline copy checks, follow the [local setup](../../README.md#run-locally) and run `npm run qa:signal` with `ENGINE=chromium` or `ENGINE=webkit`.
