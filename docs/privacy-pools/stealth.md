# Hylsia Stealth — Ethereum USDC and Robinhood USDG

The independent workspace is `/pools/stealth`, with user documentation at `/docs/stealth`. This is an experimental ERC-5564 scheme-1 implementation, without an independent audit. No deployment, circuit change, registry registration, bridge or server signer is required by this change.

## Network selection and production setup

Choose **Ethereum · USDC** or **Robinhood · USDG** in the workspace selector.
The Robinhood entry is `/pools/stealth?stealthScope=robinhood-usdg`; Ethereum's
explicit entry is `/pools/stealth?stealthScope=ethereum-usdc`. Robinhood uses
chain ID **4663** and canonical USDG **0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168**,
with six decimals. ETH on the selected chain pays gas. Ethereum USDC remains
chain 1 at its existing canonical address. Stealth does not bridge these assets.

Each selection has a separate encrypted profile, scan checkpoint, inbox and signed
transaction journal. Switching networks locks the current profile and clears
reviews, account selection, RPC consent and displayed balances. Ethereum's existing
version-1 backups and storage key remain compatible. Robinhood uses version-2
backups with its scope authenticated in the encryption; importing a backup or
payment for another scope is rejected. Existing profiles cannot be overwritten
by an older backup: unlock the saved profile and use backup verification instead.

The standard production build includes both scopes. Build with `npm ci` and
`npm run build`, then deploy the complete output through the existing hosting
configuration. `config/stealth.env.example` lists optional **public build-time**
settings `VITE_STEALTH_RPC_URL_1` and `VITE_STEALTH_RPC_URL_4663`. Never place private
wallet credentials in public build settings. The defaults are PublicNode for
Ethereum and dRPC for Robinhood. A custom endpoint must support browser HTTPS/CORS,
chain checks, **archive state at finalized blocks**, logs and transaction methods.
Public providers may be rate limited or unavailable; a dedicated archive endpoint
can be configured without changing wallet keys or the selected chain.

The official Robinhood public RPC answered chain/latest-state requests during
verification but rejected historical finalized-state contract reads. The dRPC
default passed finalized state and event reads. The implementation does not silently
substitute latest state when finalized state is unavailable. Robinhood's
[finality stages](https://docs.robinhood.com/chain/transaction-finality/) distinguish
sequencer receipts from Ethereum finality; this workflow waits for the RPC's
finalized checkpoint. Its gas estimate includes L2 execution and L1 data components
through `eth_estimateGas`, as described by [Robinhood](https://docs.robinhood.com/chain/gas-and-fees/).

## User workflow

1. Select a direct Ethereum RPC and explicitly approve reads. Create a local profile with a password of at least 12 characters. Creation records a verified finalized block before exposing the receive profile.
2. Export the separate encrypted stealth backup and verify it by importing the saved file with its password. The public receive link and locally generated QR then become available.
3. Give the link to a payer. In the matching Ethereum USDC or Robinhood USDG withdrawal form, prepare a fresh stealth address, download the public payment recovery packet and acknowledge saving it. Ordinary Hylsia proof, screening, fee and recipient checks remain active. The exact Ethereum USDC and Robinhood USDG pools accept beta app deposits; see the [USDG activation and demo guide](../security/robinhood-usdg-beta-2026-11-29.md) for limits and ASP timing. Other pools retain their deposit-maintenance policies. An external payer may prepare an address, save its recovery file, then send the selected token from their own wallet; address preparation itself does not transfer funds.
4. After finalization, optionally publish an ERC-5564 announcement using an explicitly connected wallet. This costs separate public gas. No announcement is automatically bundled into the pool withdrawal or relayer transaction.
5. The receiver explicitly scans announcements, or imports the public recovery packet into the unlocked profile. Only an actual finalized USDC balance is displayed; a packet is not evidence of payment. Supplied transaction hashes are checked against canonical receipts.
6. To spend, fund ETH for gas on the selected chain at the stealth address, review the token destination, amount, chain and maximum gas cost, then sign locally. Funding gas or consolidating into a known wallet can reveal links.

Retain updated encrypted backups and recovery packets, especially for payments without an announcement. A pool-note backup cannot recover stealth keys. A seed backup cannot discover unannounced addresses without their ephemeral public data. Losing either necessary component can permanently lose funds. An older backup also lacks newer transfer-outcome records; reconcile known transaction hashes before sending again after recovery.

## Cryptography and storage

- Two secp256k1 private scalars are derived by HKDF-SHA256 from a random 32-byte seed. Salt/domain `hylsia-stealth:v1`; role infos `spending:0`, `viewing:0`, with bounded rejection retries for invalid scalars. The format is Hylsia-specific; encrypted backups must preserve its version.
- The public meta-address is `st:eth:0x` followed by two compressed SEC1 public keys (spending, viewing). One-key and other-chain profiles are rejected in this version.
- For ephemeral scalar `r`, hash the **compressed SEC1 shared point** `r·V` using Keccak-256. Add the resulting scalar multiple of the generator to the public spending point. The first hash byte is the view tag. Local discovery checks the full address; a matching view tag alone is never accepted.
- AES-256-GCM encrypts the seed, inbox, checkpoint and transfer journal. PBKDF2-SHA256 uses 600,000 iterations with a random 16-byte salt. Every save generates a fresh 12-byte IV. The authenticated additional data binds format, version and public-profile fingerprint. AES keys are nonextractable WebCrypto keys.
- Ethereum's independent localStorage entry is `hylsia.stealth.v1.vault`; Robinhood uses the suffix `:robinhood-usdg`. Imported JSON rejects duplicate keys, unknown fields, incompatible versions, weak KDF settings and files over 64 KiB. Writes require scope-specific Web Locks, stale-session checks and optimistic ciphertext comparison. No seed/private-key export control is provided.
- Five idle minutes, an explicit lock, a cross-tab storage change or unmount invalidates the active session. JavaScript cannot guarantee erasure of every historical memory copy; a compromised device or origin can expose unlocked keys.

## Ethereum announcement handling

Canonical announcer: `0x55649E01B5Df198D18D95b5cc5051630cfD45564`.
Pinned runtime Keccak: `0x80ed491c57edc6d92b5a85cc7db2dfeb40bbab52476b5b09b9b21c5c907b77c4`.

The original Ethereum observation is retained in `server/privacy/fixtures/stealth-announcer.json`. Updated public observations for both chains are in `docs/security/stealth-mainnet-observations-2026-11-29.json`. These are RPC observations, not audits, deployment-history proofs or independent chain verification. Every operation checks the selected chain ID, finalized head, canonical announcer runtime and selected token decimals (6). Canonical Ethereum USDC is pinned to `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`; Robinhood USDG is pinned to the address above. A matching announcer is already deployed on Robinhood; this implementation does not deploy a new contract.

Token metadata is the ERC-5564 convention: view tag (1 byte), transfer selector (4), token address (20), amount (32). Hylsia optionally appends the public payment transaction hash (32) when announcing an earlier, separate pool withdrawal. Other implementations may ignore this extension. Standard 57-byte same-transaction metadata is supported; Hylsia's separate-payment form is 89 bytes. Arbitrary metadata is not treated as money: actual finalized successful canonical USDC Transfer logs must match the announced destination and amount, with payment no later than announcement.

Discovery requests scheme-wide logs without recipient/meta-address filters, then matches locally. Each action uses bounded, adaptive ranges and persists successful checkpoints. RPC errors do not silently skip ranges. Retained checkpoint hashes are checked before resuming. Full history can require repeated scan actions; missing RPC history can be addressed with recovery packets or a different RPC. A provider can lie or omit data; this client is not a light client.

## Spending and ambiguous outcomes

The sender reviews chain, source, recipient, amount, gas limit and maximum fees. Reviews expire after 60 seconds. Before signing, current finalized token balance, pending/latest nonce, ETH gas balance and fresh gas requirements are checked. A reviewed maximum is never silently increased.

Before broadcast, the exact signed transaction bytes and hash are saved in the encrypted journal under an exclusive state update. Storage failure prevents broadcast. Missing/mismatched RPC responses retain the known hash as pending. Another transfer from that address is blocked until reconciliation. Explicit rebroadcast validates the saved chain, token, signer, nonce, destination, amount and hash and sends identical bytes only. Unresolved records are never pruned to make room. No fee replacement or automatic retry creates a different transfer.

## Privacy boundaries and remaining scope

The page keeps its encrypted profile outside the pool-note vault and reuses the app's shared EVM connection. A fresh visitor must explicitly choose MetaMask/Rabby; an authorized wallet previously selected in this app can resume through account reads without a new permission prompt. No Hylsia API, analytics, polling or automatic wallet-balance query runs on entry. Header connection and announcement signing use the same selected provider; the encrypted Stealth profile still has its own password lock. Receive data is shared in a URL fragment; recovery files contain public discovery information, not spending keys. The route is excluded from indexing and caching. Explicit direct RPC actions reveal network metadata and public address/transaction lookups to that provider.

Amounts, timing, gas funding, announcement caller and subsequent transfers remain public. Reusing receive links lets payers recognize a profile. This does not provide Monero-equivalent privacy, gas sponsorship, registry registration or an anonymity guarantee. The separate announcement workflow is intentionally explicit; loss of unannounced recovery data cannot be repaired from a seed alone.

## Validation

```sh
npx vitest run server/privacy/stealth.test.ts server/privacy/stealthVault.test.ts server/privacy/stealthChain.test.ts server/privacy/stealthUi.test.ts
npx vitest run server/privacy/stealthScopes.test.ts
npm run stealth:e2e  # Foundry Anvil required; creates fresh loopback chains with IDs 1 and 4663
npm run stealth:browser:e2e # Built app, Playwright Chromium and owned Anvil 4663
npm run stealth:preflight -- --scope ethereum-usdc
npm run stealth:preflight -- --scope robinhood-usdg
npm run check
npm run check:privacy-scripts
npm test
npm run build
npm run check:artifacts
```

Install the isolated test browser once with `npx playwright install chromium`
before the opt-in browser E2E. The application itself needs no Playwright runtime.

The local E2E installs the observed announcer runtime and a clearly labelled USDC test fixture at the canonical addresses on **fresh local Anvil chains with IDs 1 and 4663**, transfers fixture USDC to a fresh stealth address, restores its encrypted backup, discovers the real announcement, signs a local token transfer bound to the selected chain/token, verifies durable storage and reconciles the receipt and remaining balance. It never reads `.env`, forks Mainnet, deploys to a public chain or spends real funds. The default unit suite skips this opt-in E2E.

Sources: [ERC-5564](https://eips.ethereum.org/EIPS/eip-5564), [ERC-6538](https://eips.ethereum.org/EIPS/eip-6538), [ScopeLift's reference SDK](https://github.com/ScopeLift/stealth-address-sdk), [canonical contract source](https://github.com/ScopeLift/stealth-address-erc-contracts). These references do not constitute an audit of Hylsia's implementation.

The production browser E2E exercises the Robinhood UI, verified backup, a real local announcement/scan, durable pre-broadcast storage, send/reload/reconcile, mobile layout and network-switch isolation. It blocks all outside traffic and uses a labelled token fixture rather than Paxos's live USDG implementation. `stealth:preflight` performs public finalized-state, token and event reads only; it never opens a wallet or broadcasts. Read-only mainnet readiness is separate from local transfer validation and real-money mainnet testing.
