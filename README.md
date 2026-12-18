# TRACE

Draw the next 20 seconds of SOL, BTC, ETH or HYPE. Your line locks on MagicBlock ER. Five live Pyth Lazer prices determine your accuracy, and each scored round creates a transferable **Relic** on Solana devnet.

[Open TRACE](https://trace20.vercel.app/) · [BTC Relic #0192](https://trace20.vercel.app/?relic=192) · [Production QA](qa/submission-evidence/README.md) · [T0 scoring proof](qa/t0-evidence/README.md) · [Oracle verification](qa/oracle-evidence/README.md) · [Earlier verification](qa/instant-evidence/README.md)

The app and its [social preview](https://trace20.vercel.app/og.png?v=reticle) are public. You can inspect any Leaderboard entry and its receipts without signing in or spending a round.

**Devnet program** [`FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4`](https://explorer.solana.com/address/FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4?cluster=devnet) · [EU rollup in Explorer](https://explorer.solana.com/address/FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app)

## Try a round

1. Choose a market. Drag from **NOW** to **+20s**, or focus the chart and use the arrow keys five times.
2. Select **Lock on ER**. The built-in Device wallet needs no deposit. Each new lock uses one prepaid devnet account, shared by local and hosted players.
3. Watch the five checkpoints, open **Verified on MagicBlock ER** to inspect the receipts, then share the card or transfer the Relic. Clearing local browser data can remove access to a Device wallet.

## Play a duel

Choose **Create duel** below the solo draw prompt and use **Copy link** to invite a second player. Join within five minutes. Both players have 45 seconds to draw and lock a SOL/USD line. The same 20 seconds and five checkpoints decide whose forecast was closest. Open **Round proof** to inspect both records and download the proof.

Individual scores verified on MagicBlock ER · Duel ranked off-chain. [How shared rounds work](qa/duel-evidence/README.md)

## What the program verifies

- **MagicBlock Ephemeral Rollup** stores the prediction before T0, executes the round on the EU validator and commits the resulting account back to Solana devnet. [Program](relic/src/lib.rs) · [Deployment](phase1/evidence/multi-deployment.json)
- **Pyth Lazer** supplies a baseline at T0, two seconds after lock, and five observations at +4, +8, +12, +16 and +20 seconds. The program checks the feed, freshness and sequence. [Markets](shared/markets.mjs)
- **Trajectory accuracy** compares each market move from the verified T0 price with the signed percentage move from the drawing's starting price. Wallet approval time cannot shift the prediction. A mean absolute error of 12 basis points or more scores zero. The program truncates the penalty once, to hundredths of a percentage point. Earlier Relics retain their original scores and the ER drawer identifies the legacy formula. [Program math](relic/src/round.rs) · [Client math](shared/scoring.mjs)
- **ER timing** in the MagicBlock ER drawer below the chart is the median of up to 21 recent browser submission-to-confirmation measurements. The activity strip summarizes the full pool. Missing timings are skipped. These measurements do not affect a score.
- **Freshness** is tracked per market. A validated quote enables drawing and locking for up to seven seconds from publication, whether it arrives by WebSocket or batched HTTP. The program independently enforces the ±1 second window using the oracle account and ER clock. Returning from a wallet approval or background tab refreshes all four markets and the ER clock together. The desktop Devnet dot turns amber when the selected market pauses. Your drawing stays in place during recovery.
- **Sign Message + Ed25519 SigVerify** lets an external wallet authorize a 15-minute prediction session. The program checks the preceding Ed25519 instruction and the signed scope. A transfer requires separate approval bound to the destination. [Wallet](web/wallet.ts) · [Authorization](relic/src/authorization.rs)

## Run locally

Use Node.js 24 or newer and a modern browser with Web Crypto Ed25519 support. Live data requires access to the EU rollup. No sponsor or deployer keys are required.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:4317](http://127.0.0.1:4317/). The server builds once on startup. Run `npm run build` after client edits.

## Verify without spending slots

```sh
npm run typecheck
npm run verify:t0
npm run verify:oracle
npm run verify:instant
npm run verify:multi
npm run verify:board
npm test
```

The receipt checks use the included public captures and Python 3. The tests also require Rust. For browser replays, start the local app, install Playwright Chromium and WebKit with `npx playwright install chromium webkit`, then run `npm run qa:checkpoints -- --cadence`. This includes a real-time replay of #0192 with delayed receipt delivery. Run `npm run qa:instant` for the read-only live market and layout checks. Prefix either command with `ENGINE=webkit` to repeat in WebKit.

Run `npm run qa:signal` to check the cold entrance, delayed ETH quotes, copy feedback during a receipt refresh, the X composer and the footer. This uses recorded data and intercepts the X draft locally.

Run `npm run qa:wake` against the local app to replay a suspended wallet, a timed-out lock, automatic feed recovery and the first tap on **Play again** while commit and indexing are pending. Use `npm run qa:wake -- --direct` for approval without the lock timeout and with reduced motion enabled. Both modes run at seven viewport sizes, support `ENGINE=webkit` and intercept every transaction locally.

Run `npm run probe:oracle` for a 10-second HTTP and WebSocket check of all four markets on MagicBlock EU, US, Router and Solana devnet. With the local app running, `npm run qa:feed` uses installed Chrome to check actual price changes, a dropped socket, wake, Retry, market isolation and paused Relic views. Both checks are read-only.
