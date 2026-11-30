# Monero browser wallet implementation — 29 November 2026

This is an implementation and local validation record, not an independent audit
or evidence of a live production deployment or real-money mainnet transaction.

## Delivered behavior

- `/pools/monero` creates and restores native software XMR wallets in the browser.
  The SDK is `monero-ts` **0.11.22**, with its embedded WebAssembly worker served
  from the application's own `/monero/0.11.22/` assets. The build verifies worker
  SHA-256 `a118abf560ecbba372fc41a0c41cef468feb4c5e3f732598d1316c4c06a78b84`.
- A password-protected native wallet backup is additionally encrypted with
  AES-256-GCM and PBKDF2-SHA256/600,000 iterations. Its authenticated headers bind
  wallet identity, network, revision and creation time. Browser persistence and
  downloads contain encrypted envelopes; a separate worker verifies a saved backup
  against its native wallet address before receiving or sending is enabled.
- Account-0 exact balances, subaddresses/QR, explicit sync with saved batches,
  transfer history, locally signed review, explicit relay and outgoing recovery
  are implemented. Five idle minutes or explicit locking terminate the worker.
- An outgoing transaction's exact metadata and `unknown` state must commit through
  a strict-durability IndexedDB transaction before relay. Storage revision checks,
  a per-wallet Web Lock and serialized operations protect same-origin tabs. Review
  expiry is checked before/after node connection and again after journal storage.
  Locking fences out delayed work before it can broadcast.
- Uncertain responses keep new payments blocked. Recovery checks the original
  hash, destination, amount and fee at ten confirmations. Identical rebroadcast
  never rebuilds a payment. A different sufficiently confirmed transaction spending
  an original input key image can mark the original transaction invalidated.
  Restored signed reviews become unknown, and old backups cannot overwrite an
  existing profile's newer journal.
- The selected daemon is treated as untrusted. Requests are limited to its approved
  HTTPS origin/path and necessary read/relay methods. Cookies, credentials,
  redirects and referrers are disabled; request/response sizes and times are bounded.
  No node check or wallet worker starts on initial page load. Vercel and Express
  policies permit self-hosted WebAssembly without general JavaScript unsafe-eval.
- `/pools/monero/local` retains the optional loopback Wallet RPC companion. Abandoned
  local sessions are evicted so repeated page reloads cannot exhaust the eight
  session slots. This does not clear its private disk journal. The ordinary public
  API still has no Monero wallet endpoints or private wallet credentials.

## Validation

Final local results: **1,127 tests passed, 4 opt-in tests skipped** across 85 passing
test files in the default suite. Both explicitly enabled Monero E2Es then passed
against separate owned offline fixtures. TypeScript checks for the app and privacy
scripts, the production build and diff whitespace checks passed. All **17 tracked
frozen protocol artifacts** retained their recorded SHA-256 values. These results
do not establish mainnet provider behavior or replace an independent audit.

`server/monero/browser.test.ts` tests authenticated backup round trips and tampering,
wrong passwords, native identity checks, journal preservation on import, exact
metadata recovery, no relay on failed storage, expiry across async operations,
locking during node checks, matching confirmations and input conflicts, stable
history order, worker crash behavior, node boundaries and pinned runtime integrity.
Existing Wallet RPC and workspace tests cover the companion session regression
and separation from EVM providers, pool vaults and public APIs.

The opt-in browser E2E runs the **production build and Vercel CSP** in headless
Chromium on simulated HTTPS origins. Every browser request is intercepted: app
assets come from an owned local HTTP server, the node resolves only to an owned
offline regtest daemon, and all other destinations are aborted. It exercises:

1. Wallet creation with no initial node activity, encrypted download and native
   backup verification.
2. A real faucet transfer to a freshly created browser subaddress, scanning and
   unlocked balance discovery.
3. A signed review with no relay, a `1.000000000001` XMR test payment, matching
   recipient balance increase and reconciliation after twelve mined blocks.
4. Encrypted journal recovery after reload and refusal to unlock concurrently in
   a second tab.
5. Backup restoration in a fresh browser context without node access, preservation
   of the receiving subaddress and confirmed journal, and recovery phrase restoration
   matching an independently created disposable wallet's address fingerprint.
6. History rendering, strict CSP execution and a 390-pixel viewport without document
   overflow. No user wallet, real funds or existing node is opened.

The fixture uses official CLI **0.18.5.4**. The downloaded macOS ARM archive's SHA-256
matched the official hash list; GPG signature verification was not performed in
this environment. Regtest uses a different fork schedule: only the fixture's
temporary worker response enables the SDK's regtest flag, and only its intercepted
daemon response normalizes fakechain/offline status. Production assets retain
`OWNED_OFFLINE_REGTEST = false` and reject an actual fakechain or unsynchronized
daemon. The companion E2E separately exercises its real Digest-authenticated RPC.

Reproduce with verified CLI binaries and the installed Playwright Chromium:

```sh
npm run check
npm run check:privacy-scripts
npm test
npm run build
npm run check:artifacts
MONERO_BIN_DIR=/ABSOLUTE/PATH/TO/CLI npm run monero:browser:e2e
MONERO_BIN_DIR=/ABSOLUTE/PATH/TO/CLI npm run monero:e2e
```

## Production scope and remaining limits

Deploy the complete production output over HTTPS. Node defaults are public
build-time settings in `config/monero-browser.env.example`; the current mainnet
default is third-party `https://xmr.nodely.dev:18089`. A public `get_info` request
with a Hylsia Origin header verified HTTPS, a matching synchronized mainnet and
an appropriate CORS response during implementation. This does not verify that
provider's full wallet scanning, fee, decoy, relay or future availability behavior.

Automatic approval review **rejected the external mainnet wallet synchronization
test**, because it would send wallet-derived scanning data to that third-party
node without explicit authorization for that data and destination. It was not
retried or routed through a proxy. All wallet scanning and transaction validation
instead used the isolated offline fixtures above. No real mainnet send was made.

Remote nodes see IP addresses, timing and wallet-derived requests and supply the
chain view, fee data and decoys. Ten confirmations are an application recovery
policy, not proof of an honest chain. Browser/site compromise can spend an unlocked
wallet. Old backups may omit later transfers, and the tab lock cannot coordinate
other browsers, domains or wallet applications. Site data can be cleared or evicted;
retain the newest external encrypted backup and its password. Imports are bounded
to 64 MiB and serialized wallet state to 40 MiB; larger wallets are unsupported by
this version. Standard software wallets and account 0 are covered; hardware,
multisig, integrated addresses, OpenAlias, payment IDs and view-only signing are
outside this flow. There has been no independent security audit.

See the [operator and user guide](../privacy-pools/monero.md) for usage and hosting.
