# TRACE Duel · Public release · 18 December 2026

**[Open TRACE](https://trace20.vercel.app/)** on a laptop. Solo is the default. Choose **Create duel** beneath the draw prompt, select **Copy link** and send that room link to the phone. The second player has five minutes to choose **Join duel**. Both players then have 45 seconds to draw and lock. Reopen the same link in the same browser profile to recover a lock. Neither player needs a Vercel account, preview token or guest link.

[Public landing](launch-landing.png) · [Host and remaining pairs](launch-host.png) · [Invited phone](launch-invite.png) · [Exhausted test pool](launch-capacity.png)

## Recording review

All five recordings were decoded from beginning to end, totaling 14,082 frames. I reviewed timed contact sheets across their full durations, with denser samples around taps, motion, reveal, retry and the final frames. I checked timing and movement in running browsers. Times below are local to each file. The two pairs of recordings have different start times, so I matched the room, lock and T0 before comparing them.

| Recording | Time | Finding and change |
| --- | --- | --- |
| `solo play.mov` · 28.32 s | 00:03.8–00:25.5 | Solo’s time marker advances continuously and its market history survives the finish. I used its feed, cursor and rendering behavior as the reference. Solo code stayed unchanged. |
| `Trace_web_duel.mov` · 95.55 s | 00:27–00:48 | The desktop price disappeared and the trace advanced in checkpoint-sized steps. The time marker now follows the round clock. If direct quotes stall, the room can supply fresh SOL account data. |
| Same file · room CC937A | 00:48–01:09.8, 01:13.2–01:35.5 | The timer sat at zero with four checks. **Proof unavailable** returned after a full-page retry. A bounded direct read now falls back to the same pair through the authenticated room on transport failure. Retry stays on the page. |
| `Trace_mob_duel.mp4` · 80.43 s | 00:39.27–00:39.93, 00:47.29–00:51.7 | The phone correctly showed B winning CC937A by 1.8 bps and opened Round proof. The final summary shifted the plot. Its height is now reserved before the sweep. |
| `Trace_web_duel1.mov` · 79.24 s | 00:23–00:44, 00:45.33–00:45.99 | The stepped cursor recurred. The second room’s lead change at +12s was correct and is preserved. |
| `Trace_mob_duel1.mp4` · 78.02 s | 00:13.44–00:14.22, 00:46.70–00:47.36 | Join went gray without feedback. It now says **Joining…**. Room A8BF98 correctly awarded A the 0.7 bps win. |

**What the evidence establishes.** For CC937A both records showed lock price `5478480267`, publication `1797603229` and T0 `1797603231`. For A8BF98 the corresponding values were `5491755616`, `1797603796` and `1797603798`. The accounts and rankings agreed. A stalled direct MagicBlock connection reproduced the first desktop symptom. The recording alone cannot establish what interrupted that laptop’s connection.

**Visual polish.** At about 01:05.9 in the second desktop recording and 01:18.6 in the first phone recording, Create duel appeared ahead of the solo entrance. It now follows that entrance. Android’s native copy confirmation at 00:57.5 and the existing share composer were left alone. No post was sent.

## Before and after

| Repeatable check | Earlier behavior | Released behavior |
| --- | --- | --- |
| Same CC937A capture, desktop, direct ER unresponsive | [Error at 26.39 s](launch-proof-before.png), then another 27.07 s on reload | [Correct 1.8 bps result in 2.79 s](launch-proof-after.png), with both signed lines and records checked |
| Two-second interval between observations | One cursor position across 119 paints | 121 positions across 121 paints. During a price outage only the time marker advances. |
| Phone chart during the cyan reveal | Height fell from 288.61 to 256.23 CSS pixels | Stable at 256.23 pixels. One approximately 650 ms sweep, immediate verdict with reduced motion or on result restore. |
| +20.75 bps move in the new QA round | [Market line left the chart](launch-move-before.png) | [Dashed edge and signed values](launch-move-after.png) keep the move readable. Selecting +16s shows the two-decimal move and price. The drawing scale is unchanged. |

The browser smooths pixels between real ticks. Only paired observations trigger checkpoint effects. A cold result reload has the verified observations without the prior session’s tick history. The proof panel identifies direct or relayed reads. A mismatched account pair still blocks the verdict. The regression test swapped the accounts, confirmed zero fallback reads, then restored them and retried without a reload.

## What ran live

**Individual scores verified on MagicBlock ER · Duel ranking computed off-chain**

One isolated devnet room, `5d007c62ed61479d9b780f167bcea7fe`, used two independent Chromium profiles with fresh Device Wallets, mouse at 1512 × 755 and touch at 393 × 660. The test host required Vercel member access for QA. Both app profiles started signed out. The test created a room, copied its link, joined, drew and locked both lines. A third wallet was refused.

- [Desktop](launch-live-desktop.png) reloaded immediately after Lock with its direct ER HTTP and socket connections blocked. It restored the same lock, received 34 distinct SOL observations through the room and verified the result using the fallback.
- [Phone](launch-live-phone.png) reloaded after +4s and after the verdict. It recovered the same seat and T0. The final reload did not repeat the reveal. Both profiles saw all five checkpoint effects in sequence. The captured 86 pre-reveal responses omitted the opposing forecast. The coordinator can see the lines and public ER transactions may expose them after lock.
- Both charts painted at about 60 frames per second. The one-time cyan reveal took 663 ms on desktop and 652 ms on the phone viewport. No unexpected duel API or browser errors occurred.
- Both players saw the same result. A won by 6.718188985 bps, shown as 6.7. The exact ranking compares integer errors using a common denominator. The scores were 43.61% for A and 0.00% for B under the existing formula 3. **Checkpoint error** shows the local difference. **Overall lead** uses the running mean.
- All 17 Round proof destinations and both read-only account links opened. One Explorer page required a retry. The two PNG QR codes independently decoded to [A’s finalized account](https://explorer.solana.com/address/C1Zk9EKQ2q44L392Q5yKFkoSLBc3Mtehc2dYgJssaPPZ?cluster=devnet) and [B’s finalized account](https://explorer.solana.com/address/Hy4uoGVjLVWyGVRYDQ7FEC1mdycmpF1CcKLcKGmh5S2k?cluster=devnet). [All paired transactions and snapshots](RECEIPTS.md#public-launch-qa) · [Raw public receipt](release-qa-receipt.json) · [Integer inputs and errors](checkpoints.csv)

| Shared SOL/USD observation | A and B raw price × 10⁸ | Published | Posted slot | Executed slot |
| --- | ---: | ---: | ---: | ---: |
| Lock at 1797605621 | 5563517577 | 1797605621 | 1352471142 | 1352471145 |
| T0 at 1797605623 | 5562570047 | 1797605623 | 1352471372 | 1352471372 |

One paired lock and six paired observations used Lazer feed 6. The prices, publication timestamps, posted slots and execution slots agreed across both accounts. Finalized devnet snapshot bytes matched the ER records. The program and scoring formula are unchanged.

**Final build boundary.** The wide market move in that live round prompted one later display fix. I replayed the captured move through the final client on Chromium and WebKit, including 320 px, and replayed the recorded rooms with their actual signed locks and evidence. No second funded duel was played. A [fresh isolated WebKit solo](launch-solo.png) on the final client took 17.71 s to start on the protected QA host, then 22.77 s from lock to its 30.79% [verified score](https://explorer.solana.com/tx/5iz9NNqdrVH76Su8FRr78GHuTjkpY5zqJpHtK1LzYicimo2t1zz2G71PAdg9CxSf2y4m2AB7TZ3cpTkqdLtUSFDR?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app). Play again and reopening Relic #11100001 worked. It made zero duel calls or reads of public inventory.

**Public release.** I checked the solo landing, populated leaderboard, room creation and six available pairs on the separate staged Production build before promotion. On the public domain, fresh Chromium and WebKit contexts opened the page without Vercel access. The browser test captured the Copy link payload in-page, then opened it as the first navigation in a fresh phone profile. The public room URL included only the normal room fragment. Join was visible, enabled and reachable at 320 × 568, 393 × 660 and 390 × 844. Chromium to WebKit also passed, including drawing and clearing an unlocked solo line on both devices. Public checks stopped before Join or solo Lock. The phone tests use browser emulation. They do not measure physical handset performance or exercise messaging apps.

## Recheck without spending slots

Run in the existing duel checkout on Node 22.22 with the installed browser and Rust tools. Type checking, 85 JavaScript and 16 Rust tests, and all nine verification scripts passed. Independent fraction arithmetic checked 12 pairs and 82 shared receipts, including a deliberate void. The offline viewer covered 11 scored rounds from both seats, with size checks at six viewports. Choose **Release · wide move** in `build/duel-review.html` to inspect the new receipt.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/../browsers"
npm run typecheck
PLATFORM_TOOLS="$PWD/../toolchain" npm test
for task in verify:duel verify:oracle verify:t0 verify:instant verify:board verify:multi verify:session verify:relic verify
do
  npm run "$task" || break
done
node duel/build.mjs --qa
npm run review:duel
node qa/duel-review-check.mjs
node qa/duel-frames.mjs
node qa/duel-lobby.mjs
node qa/duel-share.mjs
node qa/duel-connection.mjs
ENGINE=webkit node qa/duel-connection.mjs qa/duel-evidence/release-qa-receipt.json release/public build/qa-connection-webkit
```

The connection test restores a seat locally with intercepted requests and uses the signed capture for verification. It exercises a stalled direct read, a healthy phone, swapped account data, an in-page retry and a cold result restore. To repeat the public access check, the following command creates one waiting room. It blocks Join, Lock and transaction submissions.

```sh
ENGINE=cross node qa/duel-access.mjs public https://trace20.vercel.app
```

## Capacity and rollback

At 15:11 UTC the public lobby and phone showed **six free sponsored pairs**. A waiting room reserves zero. Joining reserves two slots. Expiry before the paired lock frees both. A paired lock spends both even if a later sample is void. An exhausted pool offers **Check availability** and **Play solo**.

- One isolated QA pair used #11000029–30. Public #11000031–42 belong to a different ledger. Neither pool can draw on the solo registry. The 14 new accounts cost 78,541,680 lamports (0.07854168 devnet SOL) in all. No mainnet operations occurred.
- All 724 existing solo accounts matched before and after the release, including 160 legacy accounts, 60 scored, one already locked and 503 empty. The two ordered reports of owners, data digests and statuses have SHA-256 `86369ac0c5288ba89014334c8f05921f85695b40bce91493be36ce82a1f8e603`.
- Branch `codex/trace-duel-v11` started this pass at `92edc0d`. The [packager](../../duel/stage.mjs) pins the original 20-file solo deployment and the new duel build. The separate 24-file Production package preserved 17 files byte for byte including the app, UI stylesheet, history, crank and assets. It added four duel files and updated the landing page and two configuration files. All 24 remote file hashes matched. The QA host served its own isolated solo inventory.

Run `node qa/duel-capacity.mjs --public` with authorized access to the shared private store. It checks the public ledger and finalized accounts without reserving any slots. A zero count exits with code 2.

For rollback, record the current production deployment ID before moving the domain. In a directory linked to the TRACE project, run `vercel rollback "$PRIOR_DEPLOYMENT"` with that ID. Verify the domain points to the recorded deployment, then check the solo draw prompt, drawing and clearing, leaderboard, and invite access in signed-out profiles. Stop before Lock.
