# Hylsia Stealth implementation review — 27 November 2026

Implemented `/pools/stealth` and `/docs/stealth` for Ethereum USDC. This is an implementation record, not an independent audit or production-security certification.

## Delivered

- ERC-5564 scheme-1 meta-addresses and fresh destinations, with compressed shared-point hashing, full-address ownership checks, separate HKDF spending/viewing roles and local QR generation.
- Independent encrypted stealth profile, verified-backup gate, explicit RPC consent, local inbox and recovery-packet import. Pool-note backups remain separate.
- Optional fresh stealth recipient in the Ethereum USDC withdrawal form, with recovery export required before submission. Existing recipient binding, proof, screening and fee checks remain active.
- Explicit, separately paid canonical ERC-5564 announcements after finalized USDC payment verification. No pool contract, proof circuit, relay protocol or deployed artifact was modified for stealth.
- Locally signed USDC transfers with expiring reviews, gas/nonce/balance rechecks, durable encrypted pre-broadcast records, pending reconciliation and exact-byte rebroadcast. Pending records cannot be pruned or replaced by another transfer from the same source.
- Web Locks, cross-tab conflict checks, stale-session cancellation and five-minute idle locking. Password inputs and imported encrypted backup text are cleared on lock, including when the page was already locked.
- Private route headers and build output: no indexing, no response caching and no referrer. Entry does not mount the pool vault or automatic wallet reconnection, request accounts, poll, or submit API data.

## Evidence

The default application suite passed 1,072 tests, with the existing public-network origin E2E and the opt-in local stealth E2E skipped. The 26 new default stealth tests cover independent OpenSSL known-answer checks, HKDF compatibility, randomized key recovery, invalid point/address substitutions, strict public packets, metadata, authenticated backups, storage conflicts, pending-record preservation, canonical receipts, partial scans, RPC failures, gas/nonce changes, stale/locked reviews, failed durable writes, ambiguous broadcasts, identical replay and provider-free initial rendering. Route tests also cover the new private route and public guide.

`npm run stealth:e2e` passed separately. It starts a fresh Anvil process on loopback with chain ID 1, installs the observed canonical announcer runtime and a labelled test USDC runtime, transfers test tokens to a fresh stealth destination, restores its encrypted backup, discovers its announcement, signs and sends 7 test USDC from that address, then verifies the finalized receipt and 18 test USDC remaining. Source SHA-256 binds the retained token fixture to its Solidity source. This does not test Circle's full production USDC implementation or a new pool proof; existing pool tests cover unchanged withdrawal behavior.

TypeScript application and privacy-script checks, production client/server build, and frozen-artifact verification passed. The 17 tracked frozen artifacts retained their SHA-256 hashes. Build output includes `/pools/stealth/index.html` with noindex metadata and `/docs/stealth/index.html`.

No browser was opened, following the user's preference; UI validation used rendered React output and route/build checks. No user wallet, private key or real funds were used. No public-network transaction was signed, broadcast or deployed. The announcer runtime pin is a read-only, single-RPC observation retained in `server/privacy/fixtures/stealth-announcer.json`.

## Limits

This first version supports Ethereum USDC, two-key scheme-1 profiles and the pinned announcer. It does not integrate Monero, ERC-6538 registration, gas sponsorship or automatic announcement bundling. The optional public payment-hash metadata extension is Hylsia's separate-payment convention; standard same-transaction token metadata is also recognized. Seed backup plus ephemeral discovery data is required to recover unannounced addresses.

Selected RPCs can omit or falsify public data and observe lookup/network metadata. Amounts, timing, gas funding, announcement callers and later consolidation remain public. USDC transfer gas requires ETH at the stealth address. Browser/origin/dependency compromise can expose unlocked keys. Mainnet use requires further independent review; standard compatibility and passing local tests do not establish anonymity or security guarantees.

See [implementation and recovery guide](../privacy-pools/stealth.md).
