# Native Monero integration — 28 November 2026

Implemented `/pools/monero`, `/docs/monero` and the separate loopback companion
`npm run monero:local`. This record describes implementation and local validation;
it is not an independent audit or a mainnet transaction acceptance report.

Delivered account-0 total/unlocked balances with exact 12-decimal XMR arithmetic,
new receiving subaddresses and local QR codes, bounded incoming/outgoing history,
unbroadcast signed reviews, explicit confirmation and durable transaction recovery.
Wallet RPC owns the wallet's seed/spending keys. The browser receives neither those
keys nor RPC credentials or signed transaction metadata.

The native wallet API is absent from the normal and serverless Hylsia servers.
The companion binds only `127.0.0.1`, validates the actual Host and Origin, requires
short-lived memory-only sessions, rejects simple cross-site forms, and serializes
wallet operations. Wallet access requires Digest authentication, including
connection-affine nonce handling. Stable 0.18.x uses wallet address/height plus the
configured local daemon's read-only `get_info`; newer wallet-information APIs are
supported without silently accepting arbitrary RPC failures as compatibility.

The private, atomically replaced/fsynced outbox retains the exact signed metadata
before relay. Lost/mismatched RPC responses block replacement payments. Restart,
receipt reconciliation and explicit identical rebroadcast retain the original
hash, amount, destination and fee. Disk failures do not report a durably saved
submitted/confirmed state that was never written. Cancel applies only to an
unattempted review. External concurrent wallet spending is outside this journal.

Validation:

- `npm test`: **1,111 passed**, 3 opt-in tests skipped by default. Includes 35 native
  Monero core tests and 4 workspace/HTTP tests. The default skips include the XMR
  E2E, which was run separately as described below.
- Application and privacy-script TypeScript checks passed.
- Production client/server build passed, including generated private workspace
  HTML and the public Monero guide. Existing dependency annotation/chunk-size
  warnings remain.
- All 17 tracked frozen proving artifacts retained their SHA-256 hashes.
- Production local-runner smoke passed: private pages, guide, same-origin CSP,
  cross-origin refusal and unauthenticated-session refusal. It did not contact a
  wallet RPC.
- Real Monero E2E passed separately using the official macOS ARM CLI **0.18.5.4**.
  Archive SHA-256 matched the official published list:
  `d457de7c8a1ad42e3232fdea6d9f9003be9652143fb8f719c1fc906aa6b4917b`.
  This was a SHA-256 comparison, not a verification of the list's PGP signature.
  The owned offline regtest and two disposable wallets exercised new receiving
  subaddresses, **1.000000000001 test XMR**, actual signed transaction construction
  without initial relay, explicit relay, mined confirmations, journal reload and
  receiver/source history. Only the test's daemon-status adapter normalizes
  regtest `fakechain` to the wallets' mainnet address encoding; production does
  not accept or normalize `fakechain`.

No existing user wallet was opened and no real-money/mainnet transaction was
requested. Runtime wallet/node configuration and a retained Monero backup are
required for actual use. Hardware/multisig/view-only signing, integrated addresses,
swaps and cross-chain bridges are outside this version. Visual browser interaction
was not performed; route rendering, HTTP behavior and build output were checked.

Setup and recovery: [native Monero guide](../privacy-pools/monero.md).
Protocol reference: [official Wallet RPC](https://docs.getmonero.org/rpc-library/wallet-rpc/).
