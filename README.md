# TRACE

Draw the next 20 seconds of SOL, BTC, ETH or HYPE. Your line locks on MagicBlock ER. Five live Pyth Lazer prices determine your accuracy, and each scored round creates a transferable **Relic** on Solana devnet.

[Live preview](https://trace20.vercel.app/) · [Open a scored round](https://trace20.vercel.app/?relic=166) · [Verification report](qa/instant-evidence/README.md)

The preview uses Vercel access protection. Open the private review link first or run the app locally. You can inspect any Leaderboard entry and its receipts without spending a round.

**Devnet program** [`FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4`](https://explorer.solana.com/address/FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4?cluster=devnet) · [EU rollup in Explorer](https://explorer.solana.com/address/FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app)

## Try a round

1. Choose a market. Drag from **NOW** to **+20s**, or focus the chart and use the arrow keys five times.
2. Select **Lock on ER**. The built-in Device wallet needs no deposit. Each new lock uses one prepaid devnet account, shared by local and hosted players.
3. Watch the five checkpoints, open **Verified on MagicBlock ER** to inspect the receipts, then share the card or transfer the Relic. Clearing local browser data can remove access to a Device wallet.

## What the program verifies

- **MagicBlock Ephemeral Rollup** stores the prediction before T0, executes the round on the EU validator and commits the resulting account back to Solana devnet. [Program](relic/src/lib.rs) · [Deployment](phase1/evidence/multi-deployment.json)
- **Pyth Lazer** supplies a baseline at T0 and five observations at +4, +8, +12, +16 and +20 seconds. The program checks the feed, freshness and sequence. A mean absolute error of 12 basis points against the lock price gives zero accuracy. [Markets](shared/markets.mjs) · [Scoring](relic/src/round.rs)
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
npm run verify:instant
npm run verify:multi
npm run verify:board
npm test
```

The receipt checks use the included public captures and Python 3. The tests also require Rust. For browser replays, start the local app, install Playwright Chromium with `npx playwright install chromium`, then run `npm run qa:checkpoints`. Run `npm run qa:instant` for the read-only live market and layout checks.
