# Private Fund: Hylsia Privacy Pools

## Current status: temporarily disabled (25 November 2026)

At the owner's request, `config/features.json` sets `privateFund` to `false`.
The dashboard menu is hidden and direct visits show a disabled notice with a link
to My vault. The funding workspace and its service checks do not mount. New bridge
support requests, quotes, destination creation, refreshes and funding submissions
are refused in the client. The dedicated `private-fund:mainnet` runner exits before
loading the old packaged release or any signing key. Existing encrypted notes,
ordinary withdrawals, public exits and explicit history/receipt recovery remain
available through My vault. No history or saved plans are erased.

This switch requires a config change and matching rebuild to re-enable. It is an
application feature switch: there is no separate Private Fund server API, and the
shared relayer cannot distinguish funding intent from an ordinary proof withdrawal.
The generic withdrawal API and deployed contracts retain their existing behavior;
no funding-intent field is added to requests. Previously built/deployed clients and
already running packages do not change when source changes. No deployment or
transaction was performed for this disable.

The remaining sections describe the retained implementation when enabled.

The current `/pools/private-fund` implementation uses Hylsia's own Privacy Pools protocol: **Circom circuits, Groth16 proofs through snarkjs, and Solidity pools/verifiers**. The user requested this change after the Aztec experiment. Private Fund now shares the existing Hylsia EVM wallet, encrypted vault and note engine. Other Hylsia pages keep their existing protocol behavior.

Independent audit is deferred at the user's request. The page is labeled experimental. No audit approval flag was added as a transfer gate. Real pool state, eligible membership, privacy cover, relayer availability, a reviewed bridge route and valid proofs still determine whether funding can proceed. Mainnet Polymarket credit has not been validated.

## Implemented user flow

The deposit-token picker offers USDC and USDT on Ethereum Mainnet in a single vertical list. USDC reuses its existing deployed pool. USDT has issuer-confirmed metadata but no registered pool: selecting it opens the unavailable-pool view, with no deposit or funding form. It never substitutes the USDC pool or relayer. Switching tokens locks the vault and reloads the page so API headers, note scope and balances use the same selected asset. A selection never submits an approval, deposit or transfer.

1. Connect a supported EVM wallet. Create, restore or unlock the Hylsia vault. No Aztec connection or account migration is involved.
2. Use an existing unspent private note, or verify the encrypted backup before making a new pool deposit. ERC20 approvals remain finite and wallet-authorized. Existing notes do not force another deposit.
3. Before sending, wait for a verified published ASP eligibility root containing the note. The existing pool publisher remains responsible for the screening policy. Private Fund does not bypass ASP or forge membership.
4. Select the note and amount. A funded compatible relayer is mandatory. The app does not offer self-paid withdrawals in Private Fund.
5. The device checks that other eligible participants can cover the amount. Own notes, known source wallets, public exits and deposits below the amount are not counted as cover. A one-participant association set cannot be accepted through the small-set confirmation dialog in this flow. A Polymarket destination matching the connected wallet or known deposit wallets is refused.
6. Enter the **Polymarket account wallet**, which can differ from the login wallet. Explicitly consent to the bridge request, review the generated source-chain recipient and current quote, then acknowledge the exact destination and amount. This quote review can be performed before the screening, root, cover or chosen funding-time conditions are met. A valid note/amount, synced pool, compatible relayer, separate destination, and no unresolved funding attempt are still required. Reviewing sends the consented wallet/amount metadata directly to the bridge, but submits no withdrawal. The review expires after five minutes and must be refreshed if it expires before sending.
7. Generate the Groth16 withdrawal proof on the device. The circuit binds the withdrawal context, including recipient, relayer, fee and deadline. Before submission the app checks the current vault session, privacy conditions, review fingerprint/expiry, actual fee and fresh bridge support/quote again. Leaving, locking or changing the review stops submission.
8. The relayer submits the valid withdrawal directly to the bridge recipient. Source-chain confirmation and Polymarket credit are tracked separately. Submitted route metadata is saved inside the existing encrypted activity store; the Funding history section supports manual tracking and receipt download after reload/unlock.

No note, seed, deposit label or proof is sent to Polymarket's bridge. Quote creation sends only the destination wallet, source chain, token and net amount. Bridge requests omit cookies/referrer, reject redirects and go only to `https://bridge.polymarket.com`. Tracking is explicit; no destination-specific status request runs automatically. Hylsia's API calls remain cookie-free and privacy pages do not send page-view analytics.

## Funding conditions, waiting plans and recovery

Private Fund now shows the selected pool’s eligible cover deposits for the requested gross withdrawal amount, exact-amount comparison when applicable, timing comparison and known source-address reuse. These are local facts from public history and the rebuilt association set, not an anonymity score. Counts describe deposits rather than independently verified people. The operator’s announced exclusions, publicly exited deposits and known own deposits are excluded from cover.

Users can choose a minimum number of other cover deposits and an earliest funding time, then save a funding plan. These conditions gate sending; a consented quote can be reviewed earlier. Plans are stored only in an AES-GCM device journal using the unlocked vault’s existing non-extractable activity key, a distinct envelope format and fingerprint-bound additional data. Source pool, local note reference, amount, destination and waiting preferences are saved; quotes, proofs, bridge consent, signatures and authorization to spend are not. The journal is erased on Forget or replacement of the vault, and is not part of a seed backup. Resuming always requires fresh bridge consent, fees and confirmation. No background process monitors or sends a plan while the page is closed.

The selected conditions are bound into the review fingerprint and funding metadata. They are checked again against the actual proof’s association set and immediately before submission. Device writes use Web Locks; the encrypted submission reservation is committed before contacting the relayer. Another tab, a reload or an ambiguous transport failure cannot automatically initiate a second Private Fund attempt for that note. This reservation is local to this browser/profile, not a network-wide lock; the contract’s nullifier remains the spending constraint. A cancellation detected before sending can retire a reservation. A lost response after sending preserves it until its outcome can be recovered.

Funding history separates four stages: proof, source withdrawal, bridge activity and destination receipt. Source recovery checks the configured network, exact pool and transaction, reviewed bridge recipient, amount, fee and (for new attempts) the spent nullifier in `Withdrawn`. A manually supplied reverted transaction cannot identify a missing attempt and does not release its reservation. An unknown transaction hash can be recovered from a successful matching source receipt. A source receipt can be rechecked even after an earlier timeout.

Bridge status requests are explicit and support opaque pagination, including empty intermediate pages, with a bounded limit and a visible error when a full check cannot finish. Status responses have destination transaction hashes, not origin hashes. Matching chain, token, amount and time are candidates only. A separate user action verifies a completed candidate on Polygon: successful canonical receipt, pUSD contract, exact recipient, positive net credit, block time after source confirmation and at least two confirmations. The default public Polygon RPC receives that destination hash. Receipt verification time is saved separately from block time. One destination hash cannot be recorded against two source entries.

**A verified pUSD credit is not verified attribution to a particular source withdrawal.** The current public bridge status schema does not supply that mapping. The UI and exported receipt state this explicitly; they do not label a matching quote or a `COMPLETED` candidate as end-to-end proof. Onchain net credit also does not establish the account’s current spendable Polymarket balance. See [Polymarket bridge status](https://docs.polymarket.com/trading/bridge/status).

History records local proving/submission/confirmation times, actual source gas cost, relayer fee, estimated destination amount and separately verified pUSD receipts. Aggregate counts describe this device’s observed source outcomes and unique destination receipts; they are not a measured mainnet success rate. Existing unspent and recovered change notes can fund a subsequent transfer without depositing again. Pools are still separated by asset, chain and contract; future destinations must reuse the appropriate existing pool rather than combining unrelated anonymity sets.

## Privacy and trust boundaries

The ordinary vault withdrawal form can submit a wallet-paid withdrawal or accept a small association set after its warnings. Those paths do not inherit Private Fund's mandatory relayer and other-cover gates. A successful Groth16 proof and receipt establish an authorized withdrawal, not sender anonymity. With one candidate deposit, its source is inferable; using a known deposit wallet as the transaction sender also exposes the funding relationship. The form and confirmation now say this explicitly instead of claiming that a one-deposit set hides which deposit was used.

The minimum cover check is a basic condition, not an anonymity guarantee. Amounts, timing, IP addresses, reuse, cross-app data and the bridge provider can narrow links. Polymarket pUSD balances and trading are public on Polygon. Hylsia does not create a private Polymarket account.

The pool-based route remains the selected implementation. Its signing-wallet check now rejects a quoted relayer that is the connected wallet or any known deposit source, and rejects a bridge recipient that reuses a known source. The live quote is checked before proving and the source-address/cover conditions are rechecked immediately before broadcast. Choosing a setting named “relayer” alone does not pass this check.

The readiness card now shows cover before the deposit workspace. It independently reconstructs the current published root from public history, excludes known own labels/addresses, public exits and announced exclusions, and shows the largest remaining deposit candidate. Inflated server member counts, deposits outside the published root, incomplete history, stale/mismatched roots and unavailable screening do not create a ready state. These are candidate deposit counts, not proof of independent ownership or current spendable private balances. A new deposit does not itself make funding ready; users can see this before paying deposit gas.

Private Fund source confirmation requires the receipt's transaction sender to match the nonzero relayer in the pool's withdrawal event. Live confirmation additionally binds it to the relayer used in the proof. Pool, bridge recipient, amount, fee and nullifier must still match. An unrelated or self-submitted successful transaction is not marked as confirmed Private Fund, and its submission reservation stays in place for recovery instead of allowing an automatic resend. Ordinary withdrawals keep their existing separate behavior.

Deposits remain subject to the existing pool's screening and inclusion delay. When no root or relayer is available, the page explains the actual blocker; it does not pretend the route is live. A deposit can wait for eligibility or other participants. Recovery, ordinary withdrawals and public exits remain available in My vault according to their existing rules.

The current final mainnet proving keys retain their recorded single-operator setup trust assumption. This implementation does not perform an independent ceremony, change frozen proving artifacts, erase anyone's historical setup material, or constitute a security audit. See [independent ceremony](independent-ceremony.md) and the existing release records. Reusing the current deployed pool needs no new Privacy Fund pool deployment; deploying another circuit/verifier or pool is a separate operation.

## Why Circom rather than Noir

The deployed Hylsia verifiers and pinned proving artifacts match the existing Circom/Groth16 circuits. Private Fund reuses that proof and recovery engine. Noir is a different circuit language; changing the language would require a compatible proof pipeline and new deployment/verification work. Neither language alone provides privacy: contract constraints, key setup, local secret handling, other participants and transaction routing all matter.

## Services and activation

The separate asset/chain relayer settings are in [private-fund-relayer.env.example](../../config/private-fund-relayer.env.example). Provision dedicated service wallets in a host secret store and fund their gas with explicit transfer authorization. Do not reuse a publisher/deployer wallet or unsuffixed testnet service keys for mainnet.

An authorized publisher can publish an eligible root using the existing browser wallet control on this page; signatures and gas remain in that wallet. The frontend cannot create the publisher's signature or supply a funded relayer merely by changing a feature flag.

The bridge client permits only supported mainnet asset routes. Testnets and local Anvil never create production bridge addresses. An actual Polymarket test requires a real destination account, a spending limit and wallet authorization. No such mainnet transfer was performed here.

## Validation

- `privateFundDisabled.test.ts`: shipped default-off configuration, passive direct route, no new bridge requests, retained read-only history recovery and runner refusal before release/key loading. The retained implementation suites explicitly enable the feature only in their isolated test fixtures. Disable verification: **924 tests / 71 files passed**, both typechecks, production build and frozen-artifact check passed. No live bridge transfer or hosting deployment was performed.
- `privateFundWorkspace.test.ts`: locked vault, verified backup before a new deposit, existing notes without extra deposit, spent notes, missing deployment and experimental disclosure.
- `privateFundRouting.test.ts` and `areas.test.ts`: Private Fund uses the persistent Hylsia provider and fixed routes precede dynamic pool-address routes.
- `privateFundPrivacy.test.ts`: own/exited/excluded/too-small notes provide no cover; source-wallet reuse and missing cover stop before broadcast; ordinary withdrawals retain their normal path.
- `privateFundCover.test.ts`: cover is rebuilt before deposit; own sources, public exits, announced exclusions, unverified roots, incomplete history and inflated counts do not provide readiness.
- Relayer/receipt hardening: quoted source wallets and source bridge recipients are refused before proving/broadcast; zero-relayer or sender-mismatched receipts are rejected, including at live source confirmation. Zero-fee sponsorship still requires a valid relayer sender.
- `privateFund.test.ts`: exact bridge amounts/recipient binding, expiry, fee/quote changes, malformed responses, cancellation/session changes and attribution limits.
- `privateFundHistory.test.ts`: encrypted route metadata validation and recovery compatibility.
- `fundingJournal.test.ts`: actual WebCrypto storage round trips, vault/key/format separation, cross-tab writes, stale-session protection, waiting conditions, duplicate/ambiguous submissions and receipt reuse.
- `fundingTracking.test.ts`: source receipt binding and destination net-credit checks, including wrong tokens/wallets/networks, reverted transactions, receipt replacement, old credit and insufficient confirmations.
- `npm run private-fund:e2e`: owned loopback Anvil, actual Circom/Groth16 proof and Solidity verifier, independently keyed fixture participant, wallet-signed ASP publication, relayer payment, exact receiver amount, rejected missing cover/source reuse/cancelled review, public exit and encrypted-backup change-note recovery.

The local receiver in the acceptance is a bridge fixture. It does not call the live bridge, verify Polymarket credit, perform an independent audit or test a real browser extension.

## Packaging and archived Aztec work

After a production build, use `npm run private-fund:package -- --out output/private-fund-release-<new-version>` and verify its hashes with `node verify-build.mjs` inside the release directory. Manifest version 3 identifies Hylsia Privacy Pools, Circom/Groth16 and the retained implementation. New packages record `privateFundEnabled: false` and `privateFundActivation: disabled-by-feature-config` under the current configuration. Packaging does not enable the feature, deploy it, complete an audit or validate mainnet credit.

Releases v3–v6 and [Aztec settlement work](aztec-settlement.md) belong to the earlier experiment. Its source, tests and operator tools are retained, but the current Private Fund page does not mount an Aztec provider or request Aztec permissions. Do not deploy an old Aztec UI package as the current Hylsia Private Fund.

Primary references: [Circom proving workflow](https://docs.circom.io/getting-started/proving-circuits/), [snarkjs](https://github.com/iden3/snarkjs), [Polymarket bridge deposits](https://docs.polymarket.com/trading/bridge/deposit), [bridge quotes](https://docs.polymarket.com/trading/bridge/quote).
