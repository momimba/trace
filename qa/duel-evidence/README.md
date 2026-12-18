# TRACE · Shared SOL/USD rounds

**[TRACE is live](https://trace20.vercel.app/)** with solo as the default. See [the original launch checks and rollback steps](RELEASE.md), [the judging preview and timing measurements](JUDGING.md), [the preview proof](RECEIPTS.md#judging-preview-qa) and [the earlier +12s lead change](RECEIPTS.md#release-candidate).

[Phone during play](phone-live.png) · [B at the reveal](phone-result.png) · [A at the reveal](desktop-result.png) · [Gate and trust boundary](GATE.md) · [All receipts](RECEIPTS.md) · [Raw observations and exact errors](checkpoints.csv)

## Play

The public site opens signed out. Only joining requires an invitation. The five-minute room timer starts when the host creates a duel.

1. Use **Create duel** on the solo landing page or after a solo result. Copy the invitation to a different device or browser profile. Two tabs with the same Device Wallet share a seat.
2. Join within five minutes. Both players have 45 seconds from the join to draw and lock. Each signs 20 relative offsets on the same ±12 bps scale. A locked line cannot be replaced. Reopen the same room in the same profile to reconnect.
3. Use the five checkpoint buttons at the reveal to compare the absolute errors and running lead. **Round proof** shows both wallet addresses, room ID, raw observations, publication times, slots, program scores and links. The JSON export includes the signed bindings.

A paired lock uses **two sponsored devnet Relic slots**, including a later void. Expiry before the paired lock frees the reservation. Creating an invitation reserves nothing. Joining reserves two empty slots. The lobby warns when no pair is available. The public pool grew from six pairs to 502 registered slots, with 500 empty slots available at refill. Test and solo inventory are separate. See [the read-only capacity check](RELEASE.md#capacity-and-rollback) for the current number.

## Evidence

The [first-hour test](GATE.md) ran before the room and UI work. Both locks executed in **one transaction** with SOL/USD Lazer feed 6, price `5532740041`, publication `1797583323`, posted slot `1350242513` and execution slot `1350242516`. Both T0 values were `1797583325`, with raw price `5532747127` and publication `1797583325`. Each checkpoint also used one transaction for both accounts. The verifier compares integer prices, timestamps, feed, posted slots and execution slots across the pair. It checks each account against the existing program windows.

- **MagicBlock ER** verifies the two Ed25519 proofs and executes both one-time locks. The unchanged TRACE program validates the feed and observations and computes each independent formula 3 score. All 22 scored ER accounts in the captured rounds matched their finalized Solana devnet snapshot bytes.
- **The coordinator** enforces room membership and deadlines, associates the Device Wallet signatures with the relay-created Relics, submits paired samples and compares exact mean absolute error. It compares integer numerators over the same denominator, with a draw only on equality. The client checks the signatures, both final ER records and ranking. The program has no duel winner instruction.
- **Visibility** depends on the coordinator before reveal. The app withholds opposing forecasts and receipt identifiers. The coordinator can see the lines. After both lock, public ER transactions and accounts can expose the lines to an independent observer. The demo has no stakes, prizes or payouts.
- **Storage** uses a private, isolated Blob store with conditional writes and a persisted, pre-signed transaction packet. The local variant uses SQLite. A retry sends the same signed packet. Each environment has a separate duel ledger and account list. The public release keeps the original solo build, registry and leaderboard.

## Earlier guest series

Two independent Chromium contexts used a 1280 × 800 desktop and a 390 × 844 touch viewport. They kept distinct Device Wallets across all three invitations. Neither needed a Vercel login. Prices are raw USD × 10⁸, times are Unix seconds, and margins below are displayed to nine decimal places.

| Round | Lock price | Lock publication | T0 | T0 price | Valid checkpoints | Winner and margin in bps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1](RECEIPTS.md#guest-duel-1) | 5525900065 | 1797586792 | 1797586794 | 5524417450 | 5/5 | B · 1.423934142 |
| [2](RECEIPTS.md#guest-duel-2) | 5522903645 | 1797586827 | 1797586829 | 5522891362 | 5/5 | B · 1.756579453 |
| [3](RECEIPTS.md#guest-duel-3) | 5523500112 | 1797586863 | 1797586865 | 5523500112 | 5/5 | B · 5.051920000 |

The [browser checks](browser-checks.csv) matched both views, the T0 and sample history, and the final rankings and receipts. All six signed one-tick replacements returned HTTP 409. No opposing line, opponent signature, account address or lock receipt appeared in 269 pre-reveal room responses. A third wallet was refused. The phone reloaded mid-round and after reveal in all three games. Each time it recovered the same seat, lock, T0 and result. The histories show one paired lock and six paired observations per scored room. An additional [WebKit round](RECEIPTS.md#webkit-reconnect) progressed while both pages were away for 8.2 seconds.

## Earlier recovery and solo checks

| Check | Observed outcome |
| --- | --- |
| [Invite expires](invite-expired.png) | Both WebKit clients reached expiry after the real five-minute window. A replacement room opened. |
| [Missed lock](lock-expired.png) | One client locked and reloaded. Both expired after the 45-second window. A replacement room opened. |
| [Missed +12s](RECEIPTS.md#missing-checkpoint) | A local test withheld the +12s submission against the real devnet program. Publication 1797584849 missed target 1797584846. Both accounts recorded VOID with three accepted observations including T0. [Both clients offered recovery](void.png). Neither account received a score or commit. |
| [Fresh solo](solo.png) | A fresh WebKit phone context was ready in 1.19s, finished in 22.34s from lock, scored 83.06% and reopened the same result. It made no duel API calls or ER requests against production or duel accounts. [ER score](https://explorer.solana.com/tx/STrRYNmu4Gb4G4tF4b6np7erJ2uH9wocY5crUApUjDu3HqKTtcMFENkpJRngqVfqqLX1VPqgDfP9dMPQJsd2Ufw?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) · [Finalized snapshot](https://explorer.solana.com/tx/5K8u1PyhTs1vkZdPkxvouW296uVZY94yZzqbGXsj4eWjyNtAVBFydwZiW5XpEGpwFNXN7xNrLLqSWgPq6oWbh6XA?cluster=devnet) |

## Earlier preview failures and limits

The empty Vercel project required a production first deployment. No deployment was made there. That test used a preview on the existing TRACE project with separate private storage. Early hosted attempts failed on a Node module import and weak ETags on compressed reads, which prevented room updates. Bundling the function dependencies and requesting uncompressed store reads fixed both. A 16 KiB concurrent-write check rejected a stale update and retained both valid changes.

Early test runs also hit a stale expiry selector, exhausted local test slots and an assertion using the solo registry to look up an isolated serial. The corrected checks passed on the guest preview. The deliberately withheld sample is the only program void in that series. The browser checks used automated input and phone-sized contexts. This test series does not establish capacity under public traffic, long-term public RPC availability or cryptographic secrecy.

## Assemble the production package locally

Use a full-history clone of the PR branch. The commands below use Node.js 26.5.1 and npm 11.17.0 for packaging. Both builds run locally without credentials. The package targets Node.js 24 on Vercel. Record the printed HEAD alongside the package and compare it with the reviewed commit.

```sh
set -eu
work=$(mktemp -d)
git clone --branch codex/trace-duel-v11 --single-branch https://github.com/momimba/trace.git "$work/trace"
cd "$work/trace"
git rev-parse HEAD
git worktree add --detach "$work/solo" 3209e546b8ae4959930e6926342c4225b6f7b4e4
(
  cd "$work/solo"
  npm ci --ignore-scripts --no-audit --no-fund
  npm run build:preview
)
npm ci --ignore-scripts --no-audit --no-fund
node duel/build.mjs --public
pkg=$(node duel/stage.mjs "$work/solo/release")
test "$(find "$pkg" -type f | wc -l)" -eq 24
printf '%s\n' "$pkg"
```

The [packager](../../duel/stage.mjs) pins the original 20-file Solo input from [3209e54](https://github.com/momimba/trace/commit/3209e546b8ae4959930e6926342c4225b6f7b4e4), the current Solo client and the public Duel build separately. Building the first input at HEAD fails the pin. Keep the two checkouts separate. Only the printed `duel-reviewed-*` directory contains the assembled 24 files. `npm run build:duel` selects preview inventory. Production runtime configuration stays outside the package, including `TRACE_DUEL_RELEASE=approved-v11` and the private Blob store credentials.

**Production comparison, 18 December 2026.** The 24 inputs to the production deployment of [fe3e4ba](https://github.com/momimba/trace/commit/fe3e4ba3895765912612ad906f71dd4f82326184) matched a clean assembly. The Solo client, APIs, 500 additional Solo accounts, and formula 3 and oracle changes in `relic/` were already in use. The finalized devnet program matched the [deployment record](../../phase1/evidence/multi-deployment.json) at slot 534149380. The receipt recovery patch changes only `api/duel.js`, `public/duel.html`, `public/duel.js` and Duel result rules in `public/duel.css`. The landing page also loads that stylesheet. Its Solo rules are unchanged.

## Recheck without spending slots

From the branch root, use the repository dependencies, Node 22.22 or 24, and Python 3. The full test suite also needs the repository's Rust toolchain.

```sh
npm run typecheck
npm test
npm run verify:duel
npm run review:duel
node qa/duel-review-check.mjs
```

With the package above and Playwright browsers installed, replay a saved result in the same shell.

```sh
for engine in chromium webkit; do
  ENGINE="$engine" node qa/duel-connection.mjs qa/duel-evidence/release-qa-receipt.json "$pkg/public" "build/recovery-$engine"
done
```

The client polls for up to 120 seconds after the server finishes scoring. After that, **Proof pending · Retry** makes one signed check of the original accounts. It cannot start a round or submit a transaction. The replay crosses the deadline, reopens at 121 seconds, and checks that Share stays unavailable until both receipts and the scored records verify.

The signature verifier checks the recorded wires, logs and signed account snapshots. Python independently decodes all 28 raw accounts and recomputes errors as fractions. Open `build/duel-review.html` to replay the thirteen scored rounds offline from either seat. The last check uses Chromium and WebKit with six viewport sizes. Explorer history can age out. The captures let you repeat the consistency checks without treating a saved RPC response as an independent proof of consensus.

`npm run dev:duel` starts the local SQLite app. Local creation shows the empty-pool state because local development has no allocated pairs. After `node duel/build.mjs --qa`, run `node qa/duel-lobby.mjs` and `node qa/duel-layout.mjs` for offline invitation, drawing and navigation tests. `node qa/duel-latency.mjs release/public build/qa-timing rc --layouts` checks both seats from a signed capture. These checks do not submit any transactions. Hosted checks that need credentials also require the exact verified origin in `TRACE_DEPLOYMENT_ORIGIN`. The [live browser test](../duel-browser.mjs) requires an explicit live flag and a fresh output label.
