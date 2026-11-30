# Native Monero / XMR

The `/pools/monero` workspace runs a **native XMR wallet in the browser**, including
on the HTTPS production site. The self-hosted, pinned `monero-ts` 0.11.22 worker
performs wallet creation, scanning and signing with its bundled WebAssembly engine.
An optional local Wallet RPC companion remains at `/pools/monero/local`.
There is no bridge, swap, wrapped token or conversion to EVM assets.

## Browser wallet: create, receive and send

1. Open `/pools/monero` in a modern browser with Web Crypto, IndexedDB, Web Workers,
   WebAssembly and Web Locks. Use HTTPS in production. Mainnet uses real XMR;
   stagenet and testnet are separate selections with their own node endpoints.
2. Select an HTTPS Monero daemon that permits browser CORS requests, read the node
   disclosure and approve it. No daemon request or wallet engine starts merely
   from opening the page. Node checks and scans require an explicit action.
3. Choose a strong wallet password of at least 12 characters and create a wallet.
   To restore a standard Monero recovery phrase, expand that option and enter a
   restore height before its first payment. Zero scans from genesis and can take
   a long time. Enter recovery phrases only on an origin you trust.
4. Export the encrypted backup, save it outside browser storage, then import that
   saved file and verify its password. Hylsia opens its native wallet files in a
   separate worker to check that the backup recovers the same address. Receiving
   and sending remain disabled until verification succeeds.
5. Create a receiving subaddress and use its locally generated `monero:` QR or
   full address. Synchronize to discover incoming funds. The wallet displays exact
   total/unlocked XMR balances and wallet/node heights. Long scans pause and save
   after a bounded batch; continue until the wallet reaches the checked node height.
6. Enter a standard address/subaddress and an amount of up to 12 decimal places.
   Review signs locally **without relay**. Check the recipient, network, amount
   and fee, then explicitly confirm within two minutes to broadcast.
7. Export an updated backup after transactions. Lock the wallet when finished;
   five idle minutes also terminate its worker and discard the unlocked session.
   Unlocking an existing wallet and importing a backup work without node access.

Ordinary software wallets using account 0 are supported. Hardware wallets,
multisig, view-only signing, integrated addresses, OpenAlias and payment IDs are
outside this flow. A pool vault, EVM wallet or Stealth backup cannot recover XMR.

## Browser backup and uncertain payments

Only an encrypted envelope is persisted in IndexedDB or exported. It contains
native wallet files, restore information and the signed outgoing transaction
journal, encrypted with AES-256-GCM using a nonextractable key derived with
PBKDF2-SHA256 (600,000 iterations and a random salt). Each write uses a fresh IV
and authenticated wallet/network/revision headers. Passwords, phrases and unlocked
wallet state are not placed in localStorage or sent to the Hylsia server.
Losing both the backup and browser data, or forgetting the backup password,
can lose access to funds. Site-data clearing and private browsing can erase storage.

Before relay, the exact signed transaction and `unknown` status must commit to
IndexedDB. A failed write prevents broadcast. A lost response or page reload keeps
the same journal; new payments stay blocked. Reconcile checks the saved hash,
destination, amount and fee with at least ten confirmations. Explicit rebroadcast
uses only the identical signed transaction. If another confirmed transaction is
shown to spend one of its input key images, the saved transaction is marked
invalidated; inspect history before preparing a replacement. An absent or failed
transaction alone is insufficient to clear an uncertain send.

A Web Lock and revision checks protect one wallet across tabs on the same origin.
They cannot coordinate another browser, origin or wallet application. Avoid
concurrent spending elsewhere. Existing profiles cannot be overwritten by an old
backup. Importing a signed review into a fresh profile marks it unknown because
the original device may already have relayed it. Older backups may lack later
outgoing journals; retain the newest backup and reconcile transaction history
before making another payment on a restored device.

## Production hosting and node configuration

Run `npm ci` and `npm run build`; deploy the complete `dist/public` output using
the repository's existing Vercel configuration or Express server. The build emits
both worker files and their licenses under `/monero/0.11.22/`, verifies the pinned
SDK hash, and generates the Monero route documents. No Wallet RPC process or
private wallet credential is required on the production host. The public API does
not expose wallet operations.

The mainnet default is the third-party Nodely endpoint
`https://xmr.nodely.dev:18089`. Operators can set the following **public build-time**
variables before building (see `config/monero-browser.env.example`):

```env
VITE_MONERO_MAINNET_NODE_URL=https://YOUR-NODE
VITE_MONERO_STAGENET_NODE_URL=https://YOUR-STAGENET-NODE
VITE_MONERO_TESTNET_NODE_URL=https://YOUR-TESTNET-NODE
```

Do not place credentials or private keys in `VITE_` variables. Node URLs cannot
contain credentials, query parameters or fragments. HTTPS, a synchronized matching
network, valid browser CORS headers and the wallet's read/transaction daemon
endpoints are required. Redirects and cookies are disabled. Public nodes can be
unavailable or rate limited; users may select another trusted endpoint. A hostname
change creates a different browser storage origin, so export a backup before
migrating domains.

The selected node can observe IP addresses, request timing, queried outputs and
broadcast transactions; scanning and signing keys stay on the user's device. The
node supplies the chain view, fee data and decoys, and a malicious node can harm
privacy or misreport state. HTTPS does not make the node independently trustworthy.
An unlocked browser or compromised site can operate the wallet. The integration
has not received an independent security audit. Mainnet spending has not been
validated with real funds; automated transaction validation uses owned offline
regtest fixtures, as detailed in the implementation report.

## Optional local Wallet RPC companion

The following setup is for `/pools/monero/local`. In this mode, the official local
Monero wallet holds the seed and spending keys; Hylsia does not read them or its
wallet-file password. Its private durable outbox is stored on local disk rather
than in the browser. The local wallet API exists only in the separate loopback
companion, absent from the ordinary app and serverless backend.

### Setup

1. Download the official Monero CLI and verify its signed hashes using the
   [official verification guide](https://www.getmonero.org/resources/user-guides/verification-allos-advanced.html).
   The integration supports stable CLI 0.18.5.4 and a compatibility path for the
   newer `get_wallet_info` method.
2. Create or restore a wallet using the official wallet tools, retain its seed
   backup and sync it against the selected Monero network. This app uses account 0.
3. Run `monero-wallet-rpc` on `127.0.0.1` with HTTP Digest authentication. Keep it
   private; never enable `--disable-rpc-login` or an external bind for this workflow.

An example **stagenet** configuration for an already created wallet follows.
Create `.secrets/monero` as a private directory (0700), and create each secret file
below as a private regular file (0600). Replace paths and credentials yourself;
do not commit wallet files, passwords, seeds or runtime state.

`.secrets/monero/wallet-rpc.conf`:

```ini
stagenet=1
rpc-bind-ip=127.0.0.1
rpc-bind-port=18083
rpc-ssl=disabled
rpc-login=hylsia:REPLACE_WITH_YOUR_RPC_PASSWORD
daemon-address=127.0.0.1:38081
daemon-ssl=disabled
wallet-file=/ABSOLUTE/PATH/TO/YOUR/STAGENET/WALLET
password-file=/ABSOLUTE/PATH/TO/YOUR/PRIVATE/WALLET_PASSWORD_FILE
shared-ringdb-dir=/ABSOLUTE/PATH/TO/YOUR/PRIVATE/STAGENET_RING_DATABASE
```

The daemon address above assumes your stagenet node is already running and synced.
Set `MONERO_DAEMON_RPC_URL` in the companion configuration to that same local node's
restricted loopback JSON-RPC listener. Mainnet, stagenet and testnet normally use
18081, 38081 and 28081 respectively; an explicitly configured restricted listener
can use a different port. This status endpoint serves only `get_info` to the
companion, with no mining, peer or other daemon-control operation.
Then start the wallet:

```sh
monero-wallet-rpc --config-file .secrets/monero/wallet-rpc.conf
```

Put the **same RPC password** in `.secrets/monero/rpc-password`, one line only, mode 0600. This is a service credential, distinct from the wallet-file password. Keep
both private. The companion does not read the wallet-file password.

Copy `config/monero.env.example` to `.env.monero.local`. This example selects
stagenet and the RPC endpoint above. The local runner reads only this explicitly
named environment file; it does not load the project's EVM `.env` or start EVM
relayers/ASP publishers.

```sh
npm run build
npm run monero:local
```

Open the printed URL, normally `http://127.0.0.1:4319/pools/monero/local`, and explicitly
connect. The runner makes no wallet calls before you connect. A public website
cannot call this companion: the API rejects other origins, forwarded/foreign
hosts, simple cross-site forms, missing session headers and non-loopback peers.
The companion browser's CSP also permits connections only to its own origin.

For mainnet, use your independently prepared mainnet wallet/node, remove
`stagenet=1` from the wallet configuration, select `MONERO_NETWORK=mainnet`, and use
a different private runtime directory, such as `.secrets/monero/mainnet`.
Testnet similarly needs the wallet's `testnet=1` and `MONERO_NETWORK=testnet`.
Network and wallet identity are rechecked before each operation; changing either
while an unresolved outbox exists blocks further activity until its original
wallet is restored. Never delete that outbox to bypass the check.

### Receive and view in the companion

- Connect displays total/unlocked piconero balances as exact decimal strings and
  wallet/daemon heights. Stable releases display "Wallet RPC" and check signing
  capability when preparing a transfer; newer releases can report a wallet type.
  Balances are never JavaScript floats.
- Create receiving subaddress generates and stores a new account-0 subaddress in
  the wallet. Its `monero:` QR is generated locally. Retain your wallet backup.
- Refresh and history are explicit actions, without polling or analytics. History
  shows up to 100 newest entries within the last 10,000 wallet blocks, including
  pending/failed transfers. This is a bounded view; use the official wallet tools
  for full historical records.
- Session tokens and displayed wallet data stay in browser memory. Disconnecting
  hides that data and invalidates the token, but does not erase the durable outbox
  or close/lock the separately running Monero wallet. Stop/lock that wallet with
  its own tools when finished. Sessions expire after 15 minutes without requests.

### Review, confirm and recover in the companion

1. Enter a **standard Monero address or subaddress** and an amount with up to
   12 decimals. The RPC checks its checksum and exact network. OpenAlias names,
   integrated addresses and additional payment IDs are outside this version.
2. Review calls `transfer` with `do_not_relay: true` and `get_tx_metadata: true`.
   This creates a signed transaction in the wallet, without broadcasting it. An
   ordinary synced spending wallet is required; hardware, multisig and watch-only
   signing are outside this version. Wallet RPC controls coin selection and fees.
3. The review binds the network, wallet, recipient, amount, fee and transaction
   hash. Explicitly check and confirm within two minutes. No amount or destination
   can be supplied to the confirm endpoint; it accepts only the saved review ID.
4. The companion checks wallet identity/sync and unlocked funds again. It writes
   the exact transaction metadata and `unknown` status to the private outbox,
   fsyncs it, then calls `relay_tx`. Disk failure prevents relay. No transport error
   triggers an automatic retry. A successful matching hash marks it submitted.
5. An uncertain response, app restart or lost browser session retains the same
   outbox. Reconnect and **reconcile the saved transfer**. A new transfer is blocked
   until the wallet reports the exact hash, destination, amount and fee with at
   least 10 confirmations. Monero reports a net outgoing amount of zero on sends
   back to the same wallet; the original destination amount is still checked.
6. If needed, explicitly **rebroadcast the identical transfer**. This uses only
   its stored signed metadata. It does not rebuild a transaction, change fees or
   choose new inputs. Missing, failed, mismatched or insufficiently confirmed
   records remain unresolved. Inspect persistent problems with the official wallet
   tools; do not delete/replace the journal or prepare a second payment to bypass
   recovery. Cancel is available only for reviews that were never attempted.

The default runtime directory is `.secrets/monero/<network>`. Its 0600 `outbox.json`
contains sensitive signed transaction metadata, though no seed or master spending
key. Retain it privately across restarts. Updates use an atomic rename and fsync;
a process lock prevents two companions from using this directory concurrently.
Use one companion/runtime directory per spending wallet, and avoid concurrent
spending through other software. Other software does not honor Hylsia's outbox.

Your wallet/node reports the chain view and confirmations; heights do not
independently prove synchronization to an honest canonical network. The
10-confirmation rule is this integration's recovery policy, not a finality proof.
Local device/browser compromise can operate the wallet. The integration has not
received an independent security audit.

## Verification

```sh
npx vitest run server/monero/monero.test.ts server/monero/workspace.test.ts
npx vitest run server/monero/browser.test.ts
npm run check
npm run check:privacy-scripts
npm test
npm run build
npm run check:artifacts
```

For the opt-in real-daemon test, point to your verified official CLI directory:

```sh
MONERO_BIN_DIR=/ABSOLUTE/PATH/TO/MONERO/CLI npm run monero:e2e
MONERO_BIN_DIR=/ABSOLUTE/PATH/TO/MONERO/CLI npm run monero:browser:e2e
```

It owns a fresh **offline regtest** daemon, two disposable wallets, temporary chain,
logs and ring databases. It mines test-only outputs, creates a new receiving
subaddress, constructs a real signed XMR transaction without relay, sends it,
mines confirmations, reloads the outbox and verifies receiver balance/history.
`--allow-mismatched-daemon-version` is confined to this regtest fixture because the
regtest fork schedule differs from mainnet. The fixture never reads `.env`, opens
an existing wallet, connects to public peers or uses real money.

The browser fixture uses production assets/CSP on simulated HTTPS origins and
routes every browser request exclusively to owned local servers. Its temporary
asset copy enables the SDK's regtest fork mode; production always keeps that mode
disabled.

Protocol sources: [monero-ts](https://github.com/woodser/monero-ts),
[remote nodes](https://docs.getmonero.org/interacting/remote-nodes/),
[Wallet RPC](https://docs.getmonero.org/rpc-library/wallet-rpc/),
[Wallet RPC process options](https://docs.getmonero.org/interacting/monero-wallet-rpc-reference/),
[Monero networks](https://docs.getmonero.org/infrastructure/networks/).
