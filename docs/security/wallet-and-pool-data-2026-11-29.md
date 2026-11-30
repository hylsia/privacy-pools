# Shared wallet session and Robinhood pool data — 29 November 2026

These changes address EVM disconnections during page navigation and unavailable
public RPC data for Robinhood USDG in Explore pools. They are in the workspace;
the hosting deployment was not updated during this work.

Follow-up: [Robinhood USDG deposit activation](robinhood-usdg-beta-2026-11-29.md)
after this fix superseded the USDG maintenance status recorded below.

## Connection behavior

One wagmi provider sits above the application router. Pools/Vault/My notes,
Funds origin and Stealth headers use the same component and session. The first
connection still requires an explicit MetaMask/Rabby selection. Navigation and
reload then reuse existing authorization without another permission request.
Disconnect applies across pages. Extension account and network events update
the shared header.

Restoration attempts only the connector previously selected in this app. Other
connectors, including Phantom, are never substituted. Navigation does not
automatically switch networks, query account balances/ENS from the header, or
request signatures. The provider and active account are validated again before
use; certificate signing requires the recipient to match the header account.

Pool vaults, Stealth profiles and native XMR wallets retain separate keys,
backups and locks. Visiting Monero preserves the EVM session when returning to
other pages; the Monero header controls the XMR wallet. Certificate and Stealth
pages do not mount the pool vault/API provider.

## RPC cause and fix

The chain 4663 USDG pool is
`0x02845158aef237047B741af64178494fe2757fFA`, deployment block 120779675.
Its history already covered about 4.5 million blocks. The old 10,000-block chunk
size required about 450 queries, exceeding the eight-second per-pool cold-start
deadline. The baseline probe stopped at 8,005 ms after starting 80 `eth_getLogs`
queries.

The official mainnet RPC limits multi-event OR filters to 100,000-block ranges;
increasing chunk size alone was insufficient. On Robinhood mainnet, the indexer
now reads logs by pool address and strictly decodes the event ABI locally.
Administrative and unknown events do not count as pool activity. Initial
10-million-block chunks still halve when a provider rejects the range or response
size. Progress, event ordering, reorg windows and V2 nonce validation remain in
place. Other chains retain the previous event filter. User RPC overrides remain
supported.

Public reads from a fresh process, without a key or `.env` file:

| Check | Result |
| --- | --- |
| Robinhood USDG details, cold start | 2,652 ms, one `eth_getLogs` |
| USDG Explore pools, including Ethereum | 5,296 ms, `unavailable: []` |
| Robinhood activity and details | Pool available, no RPC error |
| Robinhood token balance / deposits / leaves / activity | All zero, from public contracts/logs |
| Deployment timestamp read | 1795367837 |
| Detail-read head timestamp | 1795899223 |
| Contract status | `dead: false` |
| Application deposit policy at this check | Maintenance; new deposits still refused |

This is a point-in-time public observation, not an RPC uptime guarantee.
[Robinhood documentation](https://docs.robinhood.com/chain/connecting/) recommends
a production provider and an archive endpoint for historical reads. A keyed
endpoint can be configured server-side with `PRIVACY_RPC_URL_4663`; never put
credentials in public VITE variables. Remove the old
`PRIVACY_LOG_CHUNK_4663=10000` override to use the new default, or set an explicit
value that respects the provider's limits.

## Validation

- `npm test`: **1,145 passed**, seven opt-in tests skipped.
- Production wallet browser acceptance passed: one connection, navigation/reload,
  account changes, chain 4663, disconnect, permission cancellation, Rabby and a
  390 px header.
- Production Stealth browser acceptance passed: scoped backup, discovery, token
  transfer on Anvil, journal/reload and scope changes.
- Production Monero browser acceptance passed: create/backup/sync/review/send/
  journal on an owned offline regtest using verified official CLI binaries.
- Application/script TypeScript, production build and 17 protocol artifact hashes
  passed. No user key, mainnet signature or real-money transfer was used.

Additional regressions cover sparse scans spanning millions of blocks, adaptive
RPC ranges, raw JSON-RPC without OR topics, strict ABI decoding, invalid V2 nonce
rejection, shared consumers and live-provider/recipient guards. Wallets were
simulated; the user's extension and production hosting were not tested here.
