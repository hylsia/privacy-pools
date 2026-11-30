# Ethereum USDC and Robinhood USDG: beta deposit limits

Original scope: Ethereum Mainnet (chain 1), USDC pool
`0x02845158aef237047B741af64178494fe2757fFA`. Implementation and review are in
local source. No merge, hosting deployment or transaction was performed. Service
activation, dependency remediation, audit and ownership transfer are separate work.

## Beta application focus — 27 November 2026

- The public mainnet-enabled application defaults to Ethereum USDC. Explicit
  network/asset URLs, registered pool addresses and asset build settings remain
  supported. Local/mainnet-disabled builds are not automatically activated.
- Since 29 November, the registered Robinhood USDG pool (4663) is also enabled.
  Other public pools are in Maintenance for new deposits. All v1 deposits are
  refused in the form and action before wallet access, note preparation or index
  reservation. Network/asset selection remains available for existing backups.
- Withdrawals, public exits, backup recovery and storage/protocol separation are
  not subject to the new deposit gate. Maintenance vaults open Withdraw and explain
  the restriction.
- Beta, audit/setup and soft-cap information is in Security & status documentation
  (`/docs/security`). At the owner's request, these banners were removed from the
  landing page, dashboard, verifier and Funds Origin introduction.
- `privacy.networks` and pool summaries expose `appDeposits` (state/allowed/reason)
  separately from on-chain `dead`. This is application policy, not service-health
  assurance. Deposits remain browser-submitted transactions. Legacy inputless
  `deposit.capacity` is Ethereum USDC only. New `deposit.capacities` always returns
  both fixed beta pools and their unavailable entries, without amount, wallet or
  visitor-selected chain input.
- The client enforces its own registry policy: an older API without `appDeposits`
  cannot reopen v1 or maintenance deposits. Old clients/APIs and direct calls do
  not change automatically. Deploy matching API/client builds and reload old tabs.

Implementation: `shared/privacy/applicationPolicy.ts`, profile resolution in
`applicationProfiles.ts`, `PrivacyProvider` guards, forms/vault and pool/menu
labels. Landing request asset headers match the selected profile so ETH figures
are not presented as USDC.

## Per-pool beta configuration

Ethereum configuration is in [flagship-beta.json](../../config/flagship-beta.json),
shared through [depositLimits.ts](../../shared/privacy/depositLimits.ts):

| Setting | Value |
| --- | --- |
| Per-deposit maximum | 100 USDC |
| Pool-balance TVL soft cap | 1,000 USDC |
| Deposit amounts | Any positive amount up to 100 USDC, at most six decimals, subject to contract minimum |
| Shortcuts | 50 / 100 USDC and Max |
| API observer/capacity-display interval | 15 seconds |
| Maximum API comparison age | 30 seconds |

USDC strings convert to integer base units using six-decimal metadata, never
floating point. `allowCustomAmounts: true` permits custom amounts. Shortcuts must
be positive, unique and within the maximum. Pool/chain/token identity is bound to
the recorded USDC deployment.

## Capacity rules

- Balance is `USDC.balanceOf(pool)` at a fresh RPC block, including direct transfers
  that created no note.
- Remaining capacity is `max(0, TVL limit - on-chain balance)`; current maximum is
  `min(100 USDC, remaining capacity)`, without rounding to a shortcut.
- At balance 950, positive amounts up to 50 fit; 100 is refused without rounding.
- At balance 925, positive amounts up to 75 fit; the 100 shortcut is disabled.
- At balance 951, positive amounts up to 49 fit even though both shortcuts disable.
- Input rejects zero, negatives, more than six decimals, values below contract
  minimum, above 100 or above wallet balance. **Max** is the minimum of wallet
  balance, 100 and remaining capacity; it disables when zero or below minimum.
  It neither sends funds nor reserves capacity.
- Distinct custom amounts can be easier to recognize in small pools; privacy advice
  remains visible. Standard 50/100 amounts do not guarantee anonymity either.
- At or above 1,000, application deposits stop with **Beta capacity full**.
- This cap does not gate withdrawal quotes/submission or public exits. Withdrawals
  above 100 remain possible for sufficient notes satisfying existing rules.

## Capacity privacy: no amounts in the API

The original API is the read-only **inputless** `privacy.deposit.capacity()` query.
It returns fixed pool/token/chain identity, balance, TVL/per-deposit limits, read
block and publicly derived capacity. Visitor asset headers cannot change its USDC
scope. Every input is refused, including amount, wallet, label, selected chain/pool
or RPC URL. **`privacy.deposit.preflight` was removed.** The server does not compare
a visitor's selected amount. The later combined endpoint follows the same
inputless rule for both fixed beta pools.

[PrivacyProvider](../../client/src/privacy/PrivacyProvider.tsx) observes the response
on a fixed schedule for every supported-profile visitor, independently of vault,
note, amount, recipient or operation state. Input changes and deposit clicks do
not fetch/refetch the API. The [display hook](../../client/src/privacy/useBetaDepositCapacity.ts)
reads the same observer and local RPC; post-deposit refresh updates only local RPC.

The action checks before initial wallet access, before token approval, and again
after approval before requesting deposit:

1. Locally validate positivity, precision, contract minimum, wallet balance and
   configured maximum. The 50/100 choices are shortcuts, not an amount whitelist.
2. Read **the client's own RPC**: validate chain and fresh block, then
   `balanceOf(pool)` at that block. Failure or full capacity stops the deposit.
3. Only after the primary check passes, compare the amount locally with the cached
   scheduled API snapshot. Send no amount, note, wallet or new API request.
   Revalidate identity, limits and derived capacities in the response.

The API comparison cannot approve an amount rejected locally. A stricter API
snapshot can also hold a deposit. **This beta requires both a usable local RPC and
a present, valid, fresh API comparison.** Neither substitutes for the other.
An API error, missing response or age over 30 seconds waits for the next scheduled
observer without an amount-triggered request. Making the comparison optional is a
separate policy decision; this review retained the conservative dependency.

RPC providers still see public pool-balance lookups. Wallet/transaction providers
see approval/deposit amounts in public transactions. The no-amount rule applies
to Hylsia's capacity API, not all network activity. Withdrawal proofs/public
signals and user-approved bridge requests retain their documented boundaries.
This does not prevent IP/timing disclosure.

## Withdrawal privacy check: advice, not a blocker

For flagship pools, the check warns when gross withdrawal is neither 50/100 nor
the entire note value, or positive change is neither 50 nor 100. Change is
`note value - gross withdrawal`; gross already includes relayer fees. Net recipient
amount can differ because of those fees.

- Note 100, withdraw 60: warn about withdrawal 60 and change 40.
- Note 125, withdraw 50: warn only about change 75.
- Note 125, withdraw 75: warn only about withdrawal 75.
- Withdraw 50/change 50 or withdraw 100/change 50: no additional amount warning.
- Full withdrawals of 75 or 175 remain available without forcing 50/100. Existing
  exact-amount/timing privacy warnings still apply.

**50 / 100 / Full** shortcuts disable above note balance or while busy.
Nonstandard amounts do not disable submission or require another approval.
Custom withdrawal input remains available. Advice/shortcuts run locally without
server requests. Standard and full amounts remain correlatable, not anonymous
by definition.

## Runbook: a direct transfer fills the pool

1. Check actual token balance and read block, not historical deposit totals or
   eligible-note counts. A direct 100 USDC transfer into balance 950 produces
   balance 1,050 without a pool deposit event or new note.
2. Keep application deposits disabled with **Beta capacity full**. Do not hide
   surplus, invent notes, replace RPC results or automatically raise the cap.
3. A direct transfer creates no commitment/note or new withdrawal/public-exit
   rights. The contract has no admin recovery/sweep function for that transfer.
4. Valid existing note withdrawals/public exits still follow proof, eligibility,
   gas and issuer rules. Deposits can resume after a fresh read shows sufficient
   room for a positive amount meeting the contract minimum.
5. If surplus still fills capacity after valid notes exit, the pool may remain
   full. Escalate for an explicit operator incident/cap/migration decision; do not
   submit transactions or alter policy automatically.

Tests use fixture RPC balances. Do not send mainnet funds directly to try this.

## Runbook rollout: API first, then client

This is operational preparation; the review performed no deployment.

1. Freeze one matching source/configuration. Run type checks, tests, build and
   artifact checks. Preserve deployed contracts/circuits/verifiers/proving keys.
2. **Deploy the API first.** Verify inputless `privacy.deposit.capacity` on the
   target host: fixed chain/pool/token, readable balance/block and configured
   limits. Refuse legacy amount-bearing payloads and remove preflight. Ensure
   hosting logs do not retain legacy queries/bodies that might contain amounts.
3. **Deploy the matching client/config.** Verify fixed observer scheduling:
   changing amounts or clicking Deposit creates no new API request. Local RPC
   precedes the comparison; stale/error responses hold deposits.
4. Reload/invalidate entry HTML and client caches according to hosting behavior.
   Old clients using preflight or capacity parameters may remain blocked until
   reload. Do not restore an amount-bearing compatibility endpoint. Old open
   clients can attempt legacy requests; previously sent metadata cannot be erased
   by this upgrade.
5. In fixtures/staging, verify custom amounts (including 10.119762), exactly 100,
   excessive precision, Max, 50/100 shortcuts, full capacity and privacy warnings.
   Check uncapped withdrawal/public-exit routes and build/health metadata without
   loading an owner key into runtime.

**Custom-amount update — 27 November:** deploy matching API configuration first.
`maxAllowedDepositBaseUnits` is now exact capacity (for example 75 or 49), while
`availableAmountsBaseUnits` lists fitting shortcuts. Strict older clients may
reject the new response for nonstandard remaining capacity and must reload.
Do not restore rounding or amount-bearing endpoints to conceal a build mismatch.

API-first avoids a new client depending on a missing endpoint, but old clients
can still experience a deposit interruption. Do not claim zero downtime or safe
mixed-build rollback. Roll back only a reviewed matching client/API pair.

## These limits are soft

Deployed contracts do not enforce the cap. Direct calls, other clients, direct
transfers and concurrent deposits can exceed 1,000. Snapshots/guards reserve no
capacity and cannot guarantee balance at mining time; it may change while the
wallet dialog is open. If approval succeeds but the next check fails, deposit
is not requested; the approved finite allowance can remain.

This work did not call `windDown`, change minimum/owner/publisher, remediate
dependencies or replace the proof pipeline. The pool remains experimental,
unaudited, single-operator and subject to USDC issuer controls. Other pool balances
and withdrawals/public exits were not changed by flagship limits.

## Review tests

- [depositLimits.test.ts](../../server/privacy/depositLimits.test.ts): inputless
  HTTP, refusal of all inputs, fixed header-independent scope, RPC precedence,
  stale/error comparison, no action-triggered fetch, direct-transfer capacity and
  uncapped withdrawal API.
- [depositLimitsUi.test.ts](../../server/privacy/depositLimitsUi.test.ts): actual
  form with fixture hooks for amounts and capacity states.
- [withdrawalAmounts.test.ts](../../server/privacy/withdrawalAmounts.test.ts):
  withdrawal/change warnings, full exception, shortcuts and nonblocking advice.

Withdrawal dispatch uses mock relay submission. Render/handler tests do not
validate wallet extensions or mainnet transactions. The historical results below
are distinct from subsequent review results.

## Form and dashboard — 27 November 2026

Amount, wallet balance, shortcuts and capacity share one form. Long cap details
use a disclosure. Pool/screening information sits beside wide forms and below
narrow forms. Shared dashboard gutters are 16 px mobile, 24 px tablet and 32 px
desktop, with maximum content width 1,280 px. An extra vault width restriction was
removed; header, selector, content and footer share the same edges.

Source changes require owner rebuild/deployment. No contract change, transaction
signature or broadcast occurred. Browser visual validation was unavailable in that
session; render/handler tests were not a substitute.

| Check at that update | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test` | 981 passed / 72 files; one opt-in E2E skipped |
| Targeted deposit tests | 36 passed: 24 policy/API and 12 UI/handler |
| `npm run build` | Client, Node and serverless API passed; existing annotation and >500 kB chunk warnings |
| `npm run check:artifacts` | 17 tracked frozen files unchanged; 20 local-only entries excluded |

Seventeen files changed in that form/padding update:

- Forms: [BetaDepositAmounts.tsx](../../client/src/components/privacy/BetaDepositAmounts.tsx), [DepositPanel.tsx](../../client/src/components/privacy/DepositPanel.tsx).
- Shared layout: [PoolsShell.tsx](../../client/src/components/pools/PoolsShell.tsx), [pools.css](../../client/src/components/pools/pools.css), [PoolHeader.tsx](../../client/src/components/privacy/PoolHeader.tsx).
- Pages: [Vault.tsx](../../client/src/pages/Vault.tsx), [Portfolio.tsx](../../client/src/pages/Portfolio.tsx), [PoolPage.tsx](../../client/src/pages/PoolPage.tsx), [ScreeningPolicy.tsx](../../client/src/pages/ScreeningPolicy.tsx), [private-fund-layout.css](../../client/src/pages/private-fund-layout.css).
- Policy: [flagship-beta.json](../../config/flagship-beta.json), [depositLimits.ts](../../shared/privacy/depositLimits.ts).
- Tests: [depositLimits.test.ts](../../server/privacy/depositLimits.test.ts), [depositLimitsUi.test.ts](../../server/privacy/depositLimitsUi.test.ts).
- Documentation: [README.md](../../README.md), historical `readme.txt`, and this runbook.

The owner had already selected custom amounts up to 100; no further amount choice
was required. Rollout still requires API first and matching client configuration,
without an admin transaction or owner signature.

## Pre-merge/deployment review results — 25 November 2026

| Command/check | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test -- --reporter=dot` | **917 tests / 70 files passed** |
| Three targeted files | **41 passed**: 23 rules/API privacy, five deposit UI, 13 withdrawal/change |
| `npm run build` | Client, Node/serverless passed; existing annotation/chunk warnings |
| `npm run check:artifacts` | 17 tracked frozen files unchanged; 20 local-only entries excluded |
| Integrity inventory | 70 contract/circuit/artifact/deployment/package files unchanged |
| V1 archive | 1,238 lines moved without content changes |

One early fetch-detection regex also matched `fetchedAt`; narrowing it to method
calls fixed the assertion. Targeted and full reruns passed, with no remaining
failure in the five final checks. No merge, deployment, signature or broadcast
occurred. Contract/E2E/prover tests were not repeated because contract, circuit,
proving assets and proof engine were unchanged.

[Machine-readable review evidence](../security/flagship-beta-review-2026-11-25.json).
These results are not an audit or extension/mainnet-wallet validation. No user
input was needed to finish the code review. Rollout needs an old-client reload
window. Optional API comparison and persistent surplus handling remain separate
policy decisions, not automatic changes.

## Files changed in the review

Branch remained `codex/flagship-deposit-limits-2026-11-25`. Earlier workspace work
was preserved; this inventory describes only the later review.

| File | Review change |
| --- | --- |
| [config/flagship-beta.json](../../config/flagship-beta.json) | Shared API snapshot freshness |
| [shared/privacy/depositLimits.ts](../../shared/privacy/depositLimits.ts) | Export/validate freshness; fixed identity |
| [server/privacy/depositLimits.ts](../../server/privacy/depositLimits.ts) | Fixed inputless USDC snapshot, no amount comparison |
| [server/privacy/router.ts](../../server/privacy/router.ts) | `z.void()` capacity; remove preflight |
| [server/privacy/depositLimits.test.ts](../../server/privacy/depositLimits.test.ts) | Single/batch HTTP, rejected input, scope, cache and primary RPC |
| [server/privacy/multichain.test.ts](../../server/privacy/multichain.test.ts) | Explicit whitelist removes preflight, retains capacity |
| [client/src/privacy/depositLimits.ts](../../client/src/privacy/depositLimits.ts) | Local RPC first; cached API comparison without action requests |
| [client/src/privacy/useBetaDepositCapacity.ts](../../client/src/privacy/useBetaDepositCapacity.ts) | Passive observer and display data/error |
| [client/src/privacy/PrivacyProvider.tsx](../../client/src/privacy/PrivacyProvider.tsx) | Inputless schedule independent of vault/amount/action |
| [client/src/components/privacy/BetaDepositAmounts.tsx](../../client/src/components/privacy/BetaDepositAmounts.tsx) | Soft-limit and beta RPC/API copy |
| [client/src/privacy/withdrawalAmounts.ts](../../client/src/privacy/withdrawalAmounts.ts) | Local gross/change warnings |
| [client/src/components/privacy/WithdrawalAmountPrivacy.tsx](../../client/src/components/privacy/WithdrawalAmountPrivacy.tsx) | Advisory 50/100/Full choices |
| [client/src/components/privacy/PrivacyCheck.tsx](../../client/src/components/privacy/PrivacyCheck.tsx) | Amount-advice slot |
| [client/src/components/privacy/WithdrawPanel.tsx](../../client/src/components/privacy/WithdrawPanel.tsx) | Advice without a new submission blocker |
| [server/privacy/withdrawalAmounts.test.ts](../../server/privacy/withdrawalAmounts.test.ts) | Warnings, full exception and nonblocking handlers |
| [README.md](../../README.md) | Owner/admin/Safe summary |
| Historical `readme.txt` | Review status, disclosure rules, admin summary and archive reference |
| [SECURITY.md](../../SECURITY.md) | API privacy and beta availability decision |
| [docs/privacy-pools/README.md](README.md) | Capacity/withdrawal disclosure boundaries |
| [This runbook](flagship-deposit-limits.md) | Direct transfer, API-first rollout and results |
| [V1 archive](../archive/v1-readme.txt) | 1,238 lines moved unchanged |
| [Review evidence](../security/flagship-beta-review-2026-11-25.json) | Verification and integrity results |

## Initial implementation before review — 25 November 2026

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test -- --reporter=dot` | **899 tests / 69 files passed**, including 23 new cap/API/client/UI tests |
| `npm run build` | Client, Node/serverless passed; existing warnings |
| `npm run check:artifacts` | 17 tracked files unchanged; 20 local-only entries excluded |
| Before/after SHA-256 | 70 contract/circuit/proving/deployment/package files unchanged |
| Contract and v2 E2E tests | Not repeated: no contract/circuit/proof-engine change; development-pool E2E does not test this exact Ethereum USDC policy |

Early tests exposed incomplete UI fixtures and a disabled assertion matching a
CSS class. Both were fixed. The first full suite passed 898 tests with one failure
because the old endpoint whitelist lacked two new deposit queries. The explicit
whitelist was updated and the rerun passed 899/899. No final failures remained.
No extension inspection, mainnet transaction or hosting deployment occurred.
Mock withdrawal dispatch proves no cap was added to that API route, not live
USDC withdrawal acceptance.
[Machine-readable evidence](../security/flagship-deposit-limits-2026-11-25.json).

Other Phase 1 work was still pending at that date: default profile, maintenance
UI, v1 guard, broad beta banner, Private Fund flag, dependency remediation and
unsigned Safe ownership. This historical checkpoint did not authorize continuing
those parts before review.

## Robinhood USDG activation — 29 November 2026

[robinhood-usdg-beta.json](../../config/robinhood-usdg-beta.json) sets a 100 USDG
per-deposit maximum and 1,000 USDG pool-balance soft cap. Positive custom amounts
up to six decimals are permitted; 50/100 are shortcuts and Max follows wallet
balance/remaining capacity. Ethereum USDC retains its own limits. The gate binds
chain 4663, pool `0x02845158aef237047B741af64178494fe2757fFA`, the USDG issuer token
and V2 ERC-20 protocol. Other pools and v1 remain in maintenance.

The capacity response is identical for all visitors. Local selection revalidates
token, chain, pool and derived fields. A failed RPC never borrows another pool's
capacity. Local balance checks precede approval and run again before deposit.
New clients refuse deposits against an old API: deploy API before client and
reload tabs/dev servers after both changes are installed.

Demo and acceptance: [Robinhood USDG beta](../security/robinhood-usdg-beta-2026-11-29.md).
