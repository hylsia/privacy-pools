# Stealth Ethereum/Robinhood implementation — 29 November 2026

This records implementation and validation, not an independent security audit,
production-host deployment, or proof of a real-money mainnet transfer.

## Behavior

The Stealth workspace now has two fixed selections: Ethereum USDC (chain 1) and
Robinhood Chain USDG (chain 4663). Robinhood's entry is
`/pools/stealth?stealthScope=robinhood-usdg`. The canonical USDG address is
`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, with six decimals, as listed by
[Robinhood](https://docs.robinhood.com/chain/contracts/). Both use ETH on their own
chain for gas. No new contract, pool release, bridge, circuit, deployment signer
or registry entry was introduced.

The shared chain/token allowlist controls RPC clients, metadata, receipt parsing,
balances, reviews, signing and exact-byte replay. Network/token mismatches are
rejected before a payment can be accepted or relayed. Reviews bind their selection;
Robinhood signed transactions carry chain ID 4663 and the canonical USDG target.
Existing pool withdrawals pass their original chain and asset through the same
review guard, retaining existing proof, screening and deposit-maintenance policy.

Robinhood uses an independent storage key and Web Lock. Its version-2 encrypted
backup authenticates the scope along with the existing format/fingerprint domain.
Ethereum retains its original version-1 backup, storage key and key derivation.
Checkpoints, public receive links, recovery packets and signed outgoing journals
cannot silently cross profiles. Changing the selection locks and remounts the
workspace, clearing secrets, wallet account selection, consent, balances and
reviews. Old backups cannot overwrite an existing profile's newer journal.

Wallet announcement actions switch to the selected chain and can request adding
that canonical network when a wallet reports error 4902. Custom private RPC URLs
are not copied into wallet network configuration. The account and selected chain
are checked again before submission. An unanswered wallet broadcast remains ambiguous;
no automatic announcement retry or transaction rebuild is introduced.

## Public mainnet observations

The explicit preflight is `npm run stealth:preflight -- --scope robinhood-usdg`
(or `ethereum-usdc`). It performs only public chain, finalized-state, token and
scheme-wide announcement reads. It does not load `.env`, wallets or keys, use
recipient filters, sign, deploy or broadcast. The retained output is
[stealth-mainnet-observations-2026-11-29.json](stealth-mainnet-observations-2026-11-29.json).

Both preflights passed. The existing announcer on each mainnet matched runtime
hash `0x80ed491c57edc6d92b5a85cc7db2dfeb40bbab52476b5b09b9b21c5c907b77c4` at
the recorded finalized block. Token symbols and six decimals matched their
selected canonical addresses. No new mainnet deployment was necessary.

Robinhood's official public endpoint and PublicNode answered basic/latest-state
requests but rejected finalized historical state during inspection. The selected
dRPC default passed fixed finalized-block reads and an unfiltered public log range.
Its browser CORS response was checked with a Hylsia Origin header and OPTIONS.
These are provider observations, not guarantees of future availability or an
independent chain/finality proof. A dedicated archive provider can be selected
using `config/stealth.env.example` or the UI. The app does not fall back to latest
balances when finalized state is unavailable. Robinhood's
[connection guide](https://docs.robinhood.com/chain/connecting/) recommends a
production provider and archive access for historical state.

## Validation and limits

Final results: **1,133 default tests passed**, with six opt-in tests skipped across
five files. Both local-chain Stealth E2Es and the Robinhood production-browser E2E
then passed separately (**three enabled E2E tests**). App/privacy-script TypeScript
checks, the production build and diff whitespace checks passed. All **17 tracked
frozen protocol artifacts** retained their SHA-256 values. The public mainnet
preflights passed as recorded above; no real-money mainnet transfer was performed.

The scope tests cover legacy Ethereum compatibility, authenticated Robinhood
backups, wrong-chain imports, duplicate/conflicting URL selection, token-specific
metadata, separate storage, chain checks, token balances, exact signed chain/token,
and cross-chain replay rejection. SSR verifies the Robinhood URL renders without
mounting pool/wallet providers or performing initial network requests.

`npm run stealth:e2e` uses two fresh owned Anvil chains, IDs 1 and 4663, installing
the observed announcer and a labelled ERC-20 fixture. Each case receives, restores
the encrypted profile, discovers and validates an actual local announcement,
reviews/signs/sends, persists signed bytes before relay, and reconciles a receipt.
The token fixture does not reproduce Circle/Paxos issuer controls or upgrades.

`npm run stealth:browser:e2e` uses the production build in a fresh Chromium context
against owned Anvil 4663. Every browser request is intercepted; app assets and RPC
requests resolve only to local fixture servers, while all other destinations are
aborted. It covers profile creation, saved-backup verification, announcement scan,
token review/send, encrypted pending journal before relay, reload/reconciliation,
mobile overflow and network-selection isolation. It uses no existing wallet,
public RPC, real token balance or real funds.

Mainnet transfer signing/broadcast with real funds and a new hosting deployment
are outside this validation. Finalized state depends on the selected provider's
honesty; the browser is not a light client. Stealth does not hide public amounts,
timing, gas funding, sender/announcer accounts or subsequent consolidation. Wallet,
browser, dependency or origin compromise can expose unlocked keys. No gas sponsor,
hardware-wallet stealth spending, native-ETH stealth sending or asset bridge is
added. Back up each scope separately, retain public discovery data for unannounced
payments, and keep updated outgoing journals after transfers.

See the [usage and hosting guide](../privacy-pools/stealth.md).
