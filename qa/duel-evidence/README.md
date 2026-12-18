# TRACE · Shared SOL/USD rounds

**Recommendation — ship the invite-only devnet demo.** Keep solo as the default. The decisive moment in [guest duel 3](RECEIPTS.md#guest-duel-3) is at +12s. A led by 2.1511 bps through +8s. At +12s B missed by 2.8882 bps while A missed by 12.6652 bps. B took the lead and won by exactly **5.05192 bps**.

[Phone during play](phone-live.png) · [B at the reveal](phone-result.png) · [A at the reveal](desktop-result.png) · [Gate and trust boundary](GATE.md) · [All receipts](RECEIPTS.md) · [Raw observations and exact errors](checkpoints.csv)

## Play

The protected preview is a single deployment. The guest link was supplied separately. Guest access expires **19 December 2026 at 08:38 UTC**. Anyone with a guest invitation can open this preview until then. No guest token is included here.

1. Use **Create duel** on the solo landing page or after a solo result. Copy the invitation to a different device or browser profile. Two tabs with the same Device Wallet share a seat.
2. Join within five minutes. Both players have 45 seconds from the join to draw and lock. Each signs 20 relative offsets on the same ±12 bps scale. A locked line cannot be replaced. Reopen the same room in the same profile to reconnect.
3. Use the five checkpoint buttons at the reveal to compare the absolute errors and running lead. **Round proof** shows both wallet addresses, room ID, raw observations, publication times, slots, program scores and links. The JSON export includes the signed bindings.

Each paired lock consumes **two sponsored devnet Relic slots**, including a later void. Expiry before the paired lock consumes zero. At the 18 December handoff check, 20 of the 28 dedicated duel slots had been used. Six available slots were hosted (three pairs) and two were reserved for local use. The hosted solo pool had three unused slots. These are single-use accounts. No production inventory is used for testing or fallback.

## Evidence

The [first-hour test](GATE.md) ran before the room and UI work. Both locks executed in **one transaction** with SOL/USD Lazer feed 6, price `5532740041`, publication `1797583323`, posted slot `1350242513` and execution slot `1350242516`. Both T0 values were `1797583325`, with raw price `5532747127` and publication `1797583325`. Each checkpoint also used one transaction for both accounts. The verifier compares integer prices, timestamps, feed, posted slots and execution slots across the pair. It checks each account against the existing program windows.

- **MagicBlock ER** verifies the two Ed25519 proofs and executes both one-time locks. The unchanged TRACE program validates the feed and observations and computes each independent formula 3 score. All 18 scored ER accounts matched their finalized Solana devnet snapshot bytes.
- **The coordinator** enforces room membership and deadlines, associates the Device Wallet signatures with the relay-created Relics, submits paired samples and compares exact mean absolute error. It compares integer numerators over the same denominator, with a draw only on equality. The client checks the signatures, both final ER records and ranking. The program has no duel winner instruction.
- **Visibility** depends on the coordinator before reveal. The app withholds opposing forecasts and receipt identifiers. The coordinator can see the lines. After both lock, public ER transactions and accounts can expose the lines to an independent observer. The demo has no stakes, prizes or payouts.
- **Storage** uses a private, isolated Blob store with conditional writes and a persisted, pre-signed transaction packet. The local variant uses SQLite. A retry sends the same signed packet. The preview has its own solo registry and board, with duel accounts excluded. Production configuration, the program, the solo build and its registry were left untouched.

## Three consecutive guest rounds

Two independent Chromium contexts used a 1280 × 800 desktop and a 390 × 844 touch viewport. They kept distinct Device Wallets across all three invitations. Neither needed a Vercel login. Prices are raw USD × 10⁸, times are Unix seconds, and margins below are displayed to nine decimal places.

| Round | Lock price | Lock publication | T0 | T0 price | Valid checkpoints | Winner and margin in bps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1](RECEIPTS.md#guest-duel-1) | 5525900065 | 1797586792 | 1797586794 | 5524417450 | 5/5 | B · 1.423934142 |
| [2](RECEIPTS.md#guest-duel-2) | 5522903645 | 1797586827 | 1797586829 | 5522891362 | 5/5 | B · 1.756579453 |
| [3](RECEIPTS.md#guest-duel-3) | 5523500112 | 1797586863 | 1797586865 | 5523500112 | 5/5 | B · 5.051920000 |

The [browser checks](browser-checks.csv) matched both views, the T0 and sample history, and the final rankings and receipts. All six signed one-tick replacements returned HTTP 409. No opposing line, opponent signature, account address or lock receipt appeared in 269 pre-reveal room responses. A third wallet was refused. The phone reloaded mid-round and after reveal in all three games. Each time it recovered the same seat, lock, T0 and result. The histories show one paired lock and six paired observations per scored room. An additional [WebKit round](RECEIPTS.md#webkit-reconnect) progressed while both pages were away for 8.2 seconds.

## Recovery and solo

| Check | Observed outcome |
| --- | --- |
| [Invite expires](invite-expired.png) | Both WebKit clients reached expiry after the real five-minute window. A replacement room opened. |
| [Missed lock](lock-expired.png) | One client locked and reloaded. Both expired after the 45-second window. A replacement room opened. |
| [Missed +12s](RECEIPTS.md#missing-checkpoint) | A local test withheld the +12s submission against the real devnet program. Publication 1797584849 missed target 1797584846. Both accounts recorded VOID with three accepted observations including T0. [Both clients offered recovery](void.png). Neither account received a score or commit. |
| [Fresh solo](solo.png) | A fresh WebKit phone context was ready in 1.19s, finished in 22.34s from lock, scored 83.06% and reopened the same result. It made no duel API calls or ER requests against production or duel accounts. [ER score](https://explorer.solana.com/tx/STrRYNmu4Gb4G4tF4b6np7erJ2uH9wocY5crUApUjDu3HqKTtcMFENkpJRngqVfqqLX1VPqgDfP9dMPQJsd2Ufw?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) · [Finalized snapshot](https://explorer.solana.com/tx/5K8u1PyhTs1vkZdPkxvouW296uVZY94yZzqbGXsj4eWjyNtAVBFydwZiW5XpEGpwFNXN7xNrLLqSWgPq6oWbh6XA?cluster=devnet) |

## Failures and limits

The empty Vercel project required a production first deployment. No deployment was made there. The final function and static files run in a Preview deployment on the existing TRACE project with separate private storage. Early hosted attempts failed on a Node module import and weak ETags on compressed reads, which prevented room updates. Bundling the function dependencies and requesting uncompressed store reads fixed both. A 16 KiB concurrent-write check rejected a stale update and retained both valid changes.

Early test runs also hit a stale expiry selector, exhausted local test slots and an assertion using the solo registry to look up an isolated serial. The corrected checks passed on the guest preview. The deliberately withheld sample is the only program void in these ten captures. The browser checks used automated input and phone-sized contexts. This test series does not establish capacity under public traffic, long-term public RPC availability or cryptographic secrecy.

## Recheck without spending slots

From the branch root, use the repository dependencies, Node 22.22 or 24, and Python 3. The full test suite also needs the repository's Rust toolchain.

```sh
npm run typecheck
npm test
npm run verify:duel
npm run review:duel
node qa/duel-review-check.mjs
```

The signature verifier checks the recorded wires, logs and signed account snapshots. Python independently decodes all 20 raw accounts and recomputes errors as fractions. Open `build/duel-review.html` to replay the nine scored rounds offline from either seat. The last check uses Chromium and WebKit with six viewport sizes. Explorer history can age out. The captures let you repeat the consistency checks without treating a saved RPC response as an independent proof of consensus.

Use `npm run dev:duel` for the local SQLite app. Actually locking a pair there uses the dedicated local pair. The [live browser test](../duel-browser.mjs) requires an explicit live flag and a fresh output label. The normal solo build remains separate.
