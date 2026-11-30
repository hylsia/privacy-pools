# Robinhood Chain native ETH mainnet pool

On 22 November 2026, the project owner explicitly authorized deployment of the prepared native ETH v2
package to **Robinhood Chain mainnet, chain 4663**, using the same single-operator final keys as the
Ethereum release. All five deployment transactions succeeded. Receipt, runtime, library, immutable,
protocol, scope, owner, publisher and verifier checks passed before the deployment record was written.

| Field | Value |
| --- | --- |
| Pool | [`0xAC84cFAC0a7C55760197b0681576CD27837cCfea`](https://robinhoodchain.blockscout.com/address/0xAC84cFAC0a7C55760197b0681576CD27837cCfea) |
| Protocol / asset | `hylsia-pp-v2-eth` / native ETH, variable amounts |
| Chain ID | `4663` |
| Deployment block | `120668703` |
| Pool transaction | [`0x6fca5826b1d7a28db8143026cbddf9a76e3ef14594df1b21197bf2c5805bb407`](https://robinhoodchain.blockscout.com/tx/0x6fca5826b1d7a28db8143026cbddf9a76e3ef14594df1b21197bf2c5805bb407) |
| Deployer, owner, ASP publisher | `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF` |
| Minimum deposit | `0` wei configured; a deposit must still be positive |
| Actual deployment gas cost | `0.00021144662244 ETH` |
| Post-deployment deployer balance | `0.00578855337756 ETH`, confirmed and pending nonce `5` |
| Release ID | `dfae896b8433c612d8da5dcde8dfcc2c402a3dd63dab8134d1304409b947be4a` |
| Manifest SHA-256 | `835e3fef5f0c114830e2f39b6120806db02691588bab9a75f34a1a5a55568b71` |

The [deployment record](../../contracts/deployments/4663.json) contains all contract addresses and
transaction hashes. The [verification report](../security/robinhood-mainnet-deployment-verification.json)
records canonical receipts, actual costs and runtime checks. No deposit, withdrawal or ASP publication
was sent on mainnet as part of deployment. The pool balance was zero at the post-deployment check.

## Trust and source verification

This release uses a **single-operator trusted setup** and has **no independent security audit**.
The [exact authorization](../security/robinhood-mainnet-single-operator-release.json) binds chain 4663,
release, manifest, deployer, shared owner/publisher and final-key acceptance. Its SHA-256 is pinned in
`config/operator-mainnet-deployments.json`. Ethereum authorization was not reused as Robinhood approval.
The independently reviewed release registry remains empty.

Sourcify reports `runtimeMatch: exact_match` for the pool and both final verifiers. Both verifier
creation matches are also exact; the pool's creation match is `match`. The
[Sourcify results](../security/robinhood-mainnet-sourcify-results.json) preserve those precise outcomes.
Only source already public in the Ethereum Sourcify verification was submitted; all eight files were
compared byte-for-byte with the packaged source in the [provenance report](../security/robinhood-mainnet-public-source-provenance.json).
Direct Blockscout API requests returned HTTP 403 during the original source publication check.
On 30 November 2026, Robinhood Chain Blockscout displayed an exact source match for the
[native ETH pool](https://robinhoodchain.blockscout.com/address/0xAC84cFAC0a7C55760197b0681576CD27837cCfea?tab=contract).

The deployer originally reached five successful receipts but did not finish its explorer/verification
run cleanly. Read-only `--reconcile` completed all receipt and runtime checks without resending any
transaction. The release's `broadcast-attempt.json` is confirmed. **Do not delete that marker, replace
`4663.json`, or deploy the package again.**

## Application operation

The network menu now offers Robinhood Chain Mainnet alongside Ethereum Mainnet and Robinhood Testnet.
Use `?environment=robinhood-mainnet` or a canonical `/pools/robinhood-mainnet/<pool>` URL to select it.
The exact chain, pool, block, release, manifest and verifying-key pins are authorized in source.
The matching Ethereum pool address is a deployment coincidence; chain IDs, scopes, caches and proofs
remain separate, and switching does not bridge funds.

The private local `.env` selects `4663` and `hylsia-pp-v2-eth` for both browser and server, with the
mainnet feature enabled and automatic publishing disabled. Mainnet service keys do not inherit testnet
keys. The owner/deployer key is not a server publisher or relayer key. Runtime configuration accepts
all three profiles without configuration errors.

The ASP publisher signs manually through its wallet. Robinhood deposits need **1 confirmation**, the
**one-hour inclusion delay**, and a published root that includes them before private withdrawal.
The publisher must return to approve due roots. Withdrawals default to paying your own gas; a server
relayer is optional. See [application operation](application-mainnet.md) for backup and recovery rules.

Seven exact proving files are staged at `client/public/zk-v2-eth/<releaseId>/` and copied byte-for-byte
into the production build. **The updated client/server build has not been published to hosting.**
Deploy both together to expose the new profile on the hosted website. Keep deployment keys out of the
hosted environment; [the public application profile](../../config/robinhood-mainnet.env.example) contains
no private values.

## Validation and durable artifacts

The exact final-key package passed nine real proofs, all 46 public-input mutation rejections, and
17 local contract regressions. Application and privacy-script type checks passed, **658 tests in
43 files** passed, and the production build passed. A local Anvil E2E passed encrypted recovery,
duplicate deposits, private withdrawals, the public exit, wallet-only ASP publication and self-paid
withdrawal without a server publisher key. These local tests did not move mainnet funds.
All 37 frozen v1 files retained their SHA-256 hashes. Vitest explicitly selects its fixture environment
so a developer's mainnet `.env` cannot select the wrong vault namespace in legacy unit tests.

The original preparation archive remains unchanged. The deployed handoff archive and its SHA-256 are
recorded in [the archive report](../security/robinhood-mainnet-release-archive.json). Generated releases
are excluded from Git; preserve the deployed archive in durable storage. The release directory is
`releases/robinhood-mainnet-eth-v2-2026-11-22-single-operator`.
