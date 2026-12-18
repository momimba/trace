# TRACE Duel · Release candidate · 18 December 2026

**Ready for review as a limited devnet demo.** Two live duels remained at the handoff check. Preserve them for judging by opening `build/duel-review.html` in the duel checkout. Select **Candidate** and switch between Player A and Player B. The page starts with the actual winner, plays the reveal once, and works offline. Only following an external proof link leaves the viewer.

**Production remains solo.** The checkout at the local checkout had uncommitted changes on `main` at `ef9a92e`. Work continued in the local checkout on `codex/trace-duel-v11`, starting from clean `dffb5a6`. The branch has its own solo baseline at `8f8fca3`. The program, scoring, ranking, solo app and leaderboard source are unchanged.

## Signed-out judging

1. Open the **judging link supplied privately**. It grants anyone holding it access to this preview only. No account is needed. Vercel issued the link without a TTL. The old timed link belongs to an earlier preview. Keep this deployment available during judging and use [Vercel’s sharing controls](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links) to revoke access afterwards. [Deployment retention](https://vercel.com/docs/deployment-retention) is separate from link expiry.
2. On the [solo landing screen](rc-landing.png), select **Create duel** beneath the draw prompt. The entry is also visible after a solo result. On the [host screen](rc-host.png), use **Copy link** or the phone share control. Share with one opponent. The invitation includes preview access. Its five-minute room timer is independent of preview access.
3. Open it in another browser profile or device and choose **Join duel**. Each Device Wallet has 45 seconds from join to lock a line. Keep the original browser data to reconnect. The app withholds the rival forecast until reveal. The coordinator sees signed drawings and public ER transactions can expose them after lock.
4. Inspect the five checkpoints, open **Round proof** or use **Share duel** after both snapshots finalize. Each QR leads to the player's public, read-only devnet account. The record carries that individual score. The full two-player evidence is in [the paired receipts](RECEIPTS.md#release-candidate).

At 11:02 UTC the finalized empty accounts and the private reservation ledger agreed on **two free pairs** (11000023, 11000024, 11000027, 11000028). Two isolated preview solo slots were also free (11100006, 11100007). A waiting invite uses zero. Join reserves two. Expiry before the paired lock frees the reservation. A paired lock uses both single-use accounts even if a later checkpoint voids the duel. All hosted builds using this store compete for the same remaining duel capacity. No pair is assigned to local development. [When empty](rc-capacity.png), the host can check again or play solo with the separate pool. Recheck before judging or release.

## What happened in the live test

[Desktop loss](rc-desktop.png) · [Phone win](rc-phone.png) · [360 px result](rc-compact.png) · [Verified checkpoint](rc-impact.png) · [Proof](rc-proof.png) · [Wallet copy](rc-wallet.png) · [Winner PNG](rc-winner.png) · [Loser PNG](rc-loser.png)

Two clean Chromium contexts played room `bd3a6b4e45074e3795d6b3e2d1740881` using desktop mouse input at 1280 × 800 and touch input at 390 × 844. A third wallet was refused. Both clients reached the same T0, five samples, ranking and proof links. A reload after +4s restored the phone lock. Reloading after the result restored it without another sweep. No opposing line appeared in 98 pre-reveal responses or on either live chart. No browser console errors or unexpected duel API errors were observed.

| Evidence | Seat A · desktop | Seat B · phone |
| --- | ---: | ---: |
| Public account | [11000019](https://explorer.solana.com/address/3XVMmkMJ6a7wouSW6yxJjzYAtgkLFe8uUyf84v4ErBip?cluster=devnet) | [11000020](https://explorer.solana.com/address/EC3pG2F83qR51bTB2qgDEWtp9TnS7UUB3n1AqPnVz2k9?cluster=devnet) |
| Finalized snapshot | [A](https://explorer.solana.com/tx/fnzJwyCJJN18Top1EmJtykwhwFF7PhZHkLsBWaQMtKjs9Di12gpeQwwbnTVDa5X72824VTmh9tbcqfmhb25Tvmd?cluster=devnet) | [B](https://explorer.solana.com/tx/5AVjtnuFVALzLkf2nNaa3xhwk4TnBf28N5ZPuAp6hshAi1Y2jbCsxX5dvF6jwidFWWJazN5vqTLGNoucZUB7KmCk?cluster=devnet) |
| Mean absolute error in bps | 7.259076522 | 2.241478794 |
| Formula 3 accuracy | 39.51% | 81.33% |
| Canvas paints per second | 60.06 | 60.04 before reload, 60.12 after |
| One cyan sweep | 662.5 ms | 661.0 ms |
| Synchronous 1200 × 1500 PNG | 33.7 ms | 32.3 ms |

**Individual scores verified on MagicBlock ER · Duel ranking computed off-chain**

The [paired lock](https://explorer.solana.com/tx/ZUQLCQiPHF3ddCCpy5pGt2xEoavKqmHj43smbQgGQHWqvbXvJg2hPKgoQYkHTGgqbbnsAuRTp7VCiXXK2pQErmH?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) executed at 1797591424 on SOL/USD Lazer feed 6. Both records have price 5537124518, publish time 1797591423, posted slot 1351051926 and execution slot 1351051931. [T0](https://explorer.solana.com/tx/5PnaNp6vbxhm7tfM8ctb2NPESHPYRSXMSwvWTppUrKndmLgmxpUwRNkVZtKNK8nAk6yPygKgtiDFyh7wbmkpFRta?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) was 1797591426, price 5537006399 and publication 1797591426 for both. Prices are raw USD × 10⁸. All five later observations had identical prices, feed, publications, posted slots and execution slots across both accounts. Both devnet snapshots matched the ER bytes. The [signed capture](rc-receipt.json) includes the program hash and all seven paired transactions.

A led through +8s. At [+12s](https://explorer.solana.com/tx/3Dck1opTip8bXAciUjSPzhGw2yLRDREK6mZBDC6YsBJiz93mPbyJ2cofwkoALDR2kWPJVmJg7RHzA23Kq5vU3PHq?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app), A missed by 11.045826 bps and B by 1.525574 bps. B took an overall lead of 2.087196 bps and [finished](https://explorer.solana.com/tx/3Wr6SdhSEVvaM3NKb8DXkd2YeX8FxTQRpMRWWWgAfyDXi3N5tMSztTbg6cyHqzwYWbGDnTD1424ierVTcGceFLpJ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) ahead by 5.017597728 bps, shown as 5.0. The comparison uses integer numerators with a common denominator. Only exact equality draws. Rendering eases between received ticks and stops at the last one. Only the paired ER observation count advances the effects. Timing, room pairing and the comparison are coordinator responsibilities. See [the trust boundary](GATE.md) and [exact errors](checkpoints.csv).

All 17 Round proof destinations and both card accounts loaded in a fresh browser. On custom-cluster Explorer pages confirm **Connect** for `devnet-eu.magicblock.app`. Both QR codes were independently decoded. PNG downloads matched the bytes written to an in-page clipboard. The X composer destination was checked without posting. The exact draw style was unit tested. The live round produced a winner and loser. Browser emulation does not measure physical handset performance or public load.

[Fresh WebKit solo](rc-solo.png) was ready in 1.278 s, scored 86.87% in 22.338 s from lock, and reopened the same Relic. The run made no requests to production or duel accounts and no duel API calls. [Score](https://explorer.solana.com/tx/4WE7X3d8tJZwmZkBptMfxuAcZ4rR95u6DWSvBpJkGRPST75UXPp2ZxxZVP4NVq7caDhpC6XBuSuFkKcyjYQnXEGq?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) · [Snapshot](https://explorer.solana.com/tx/Qwecg7q5JW3qrsQa2VWDSyddF35hhFLoT7EfgFeC7qcdre8tLvFMiY3VonaSkav6eaSuA1hjuN3Vw9TCTmdQzH9?cluster=devnet)

## Reproduce without consuming a pair

Use the duel checkout with its installed dependencies. These checks passed with Node 22.22, 83 JavaScript tests, 16 Rust tests, all nine verification scripts and Python’s independent rational arithmetic check of 11 pairs including one deliberate void. Chromium and WebKit replayed all ten scored captures from both seats. The replay, reduced motion, narrow proof layout, invite and empty-pool tests use no live slots.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/../browsers"
npm run typecheck
PLATFORM_TOOLS="$PWD/../toolchain" npm test
for task in verify:duel verify:oracle verify:t0 verify:instant verify:board verify:multi verify:session verify:relic verify
do
  npm run "$task" || break
done
npm run build:duel
npm run review:duel
node qa/duel-review-check.mjs
node qa/duel-frames.mjs
node qa/duel-lobby.mjs
node qa/duel-share.mjs
```

With the authorized store environment, run `node qa/duel-capacity.mjs` to check availability. A zero-pair result exits with code 2.
