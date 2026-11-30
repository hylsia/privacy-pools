# Security policy

## Current security status

Hylsia has not been independently audited. Ethereum mainnet uses a separately finalized,
single-operator trusted setup. The Robinhood Chain Testnet v1 deployment has the documented
H-01 duplicate-precommitment/nullifier issue. Mainnet v2 uses a different protocol and artifact
package; its existence does not establish that all browser, hosting, or operational checks pass.

See [known findings](docs/security/findings.md), the
[Ethereum trust model](docs/privacy-pools/single-operator-mainnet.md), and
[application operation](docs/privacy-pools/application-mainnet.md).
The dependency findings in [the repository review](docs/repository-health.md) remain open.

## Funds origin certificate boundary

Level-1 Ethereum USDC certificates are created locally and bind public withdrawal evidence to an explicit
recipient EOA signature and verifier challenge. The `/pools/funds-origin/create` and `/pools/funds-origin` pages
reuse the dashboard visual frame, while mounting no dashboard wallet/vault/tRPC provider. Legacy
`/create-origin` and `/verify-origin` links retain the same boundary. Local page search, fixed-scope menus
and the theme switch do not query Hylsia. The optional header wallet connection requests accounts only
after an explicit MetaMask/Rabby choice; signature approval remains a separate form action. All fonts
are served locally. Certificate pages suppress analytics/debug collection and background API polling.
No certificate, signature, challenge, selected deposit, note opening or vault data is sent to Hylsia.
Only user-triggered, read-only requests go to the explicitly selected independent RPC; that RPC can observe
public transaction/address lookups, IP and timing. RPC truthfulness, canonical historical data and the pinned
deployed single-operator setup remain trust assumptions. Missing archival/finality evidence is incomplete,
not a verified result. EOA recipients, direct pool withdrawals and screening policy v1 are supported initially.

The verifier compares a separately supplied challenge, validates the full typed signature, reconstructs the
historical ASP publication ring and publisher role, and rebuilds the public recipe. Acceptance consumes a
nonce under Web Locks in a local durable ledger containing hashes/expiry only. Clearing/rolling back that
ledger or using separate devices without shared coordination removes single-use protection across them.
Recipient control does not prove note/depositor identity, absolutely clean funds, or current screening status.
Ragequit is ineligible. No opening-note export or new provenance circuit is implemented. See the
[certificate report](docs/privacy-pools/funds-origin-certificate.md#11-phase-b-implementation).

## Report a vulnerability privately

Email **hylsia101@gmail.com** with the affected commit, protocol/network, impact, and a minimal
reproduction using synthetic data. Public contract addresses and transaction hashes are useful.
Do not open a public issue for an exploitable vulnerability before coordinated disclosure.

Never send wallet private keys, seeds, note secrets, passwords, decrypted backups, `.env` contents,
or RPC credentials. Do not test against other users' assets or submit mainnet transactions to
demonstrate a vulnerability. A local reproduction is preferred.

No response deadline or paid bug bounty is promised. A fix in source does not update an immutable
deployed contract; affected deployments and required migration steps must be disclosed separately.

## Public evidence

- [Ethereum deployment record](contracts/deployments/1.json)
- [Deployment and source-verification evidence](docs/security/ethereum-mainnet-deployment-verification.json)
- [Frozen v1 artifact inventory](docs/security/frozen-artifacts.json)

Source verification, automated tests, and repository scores are distinct from an independent audit.

### English translations of historical authorization evidence

On 29 November 2026, the owner requested English translations of four historical
authorization archives, including their original quoted requests. Those files now
identify themselves as translations and retain original Git object IDs and hashes.
Historical deployment hashes and signing allowlists were not rewritten to pretend
the translated bytes existed at deployment. Consequently, those translations do
not match the original signing pins: deployment tooling rejects them until a
fresh exact authorization is reviewed. No validation bypass was added. See the
[translation integrity record](docs/security/authorization-language-translations-2026-11-29.json)
and [current repository review](docs/repository-review-2026-11-29.md).

## Phase 0 draft: Ethereum USDC flagship pool

Draft date: **25 November 2026 (WITA)**. The role table and evidence below describe
Phase 0. The user subsequently authorized the Phase 1 deposit-limit subset,
implemented in local source. That work did not change hosting, custody, ownership
or other phase deliverables. [Discovery report and source references](docs/security/flagship-discovery-2026-11-25.md).

Pool: Ethereum Mainnet (chain `1`), USDC
`0x02845158aef237047B741af64178494fe2757fFA`. Token:
`0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, six decimals.
[USDC record:2](contracts/deployments/erc20/1-usdc.json#L2).

The user's decision at this phase was **100 USDC maximum per deposit**, a
**1,000 USDC pool-balance soft cap**, and fixed **50 or 100 USDC** choices.
Amounts are compared only on the client: its own RPC is primary, with the
inputless public `privacy.deposit.capacity()` snapshot as a scheduled comparison.
The amount-bearing preflight endpoint was removed; deposit does not fetch or
refetch the API. This beta requires both a usable RPC and a valid fresh comparison.
When full, application deposits stop with a beta-capacity-full message; withdrawals
and public exits are not capped. Withdrawal/change amount advice and 50/100/Full
shortcuts are advisory. Direct transfers and concurrent deposits can exceed the
soft cap because the contract does not enforce it.
[Implementation, disclosure boundaries and API-first rollout](docs/privacy-pools/flagship-deposit-limits.md).

### Roles and target custody

| Role | Capabilities | Holder | Key custody | Target |
| --- | --- | --- | --- | --- |
| USDC owner | Permanently close new deposits with `windDown`; replace publisher/minimum deposit; transfer ownership. No admin function to seize user tokens, pause exits or upgrade the pool. | `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF` at snapshot block 26490731 | No account bytecode, consistent with an EOA. Hardware/software custody unverified; no key read. | Ethereum Safe; address, signers, threshold and unsigned transaction not yet specified. Owner key outside runtime. |
| ASP publisher | Publish eligibility roots, affecting private access. Cannot change ownership or verifiers. Public exit does not require ASP approval, but USDC restrictions still apply. | Same address as owner at the snapshot | Holder's wallet signing key; local automatic publication recorded as off | Dedicated ASP key separate from owner/relayer; changing `aspPostman` requires a separately approved transaction. |
| Recorded local USDC relayer | Validate/broadcast proof-authorized withdrawals, pay gas and receive proof-bound fees; not a note/seed custodian | `0x4Ba481345707fF70FEE3e2D873381b8dCE916055` in operating evidence | Dedicated EOA; ignored 0600 secret file according to the runner and records. Contents were not inspected. | At least two services with separate keys/gas and reservation-preserving failover; Phase 2 work. |
| User/depositor | Deposit, prove note ownership and withdraw; original depositor can publicly exit a valid unspent note | Each user | EVM wallet plus browser-encrypted vault seed/notes; server receives no seed or note secrets | User retains seed and verified backup; never hand secrets to the operator. |
| Groth16 setup operator | Custody of setup generation, not an on-chain admin role | One operator; zero independent participants in the finalization record | Setup entropy/toxic waste is distinct from wallet keys and public proving/verifying keys | Destruction is not established. Audit, ceremony and migration are separate decisions without replacing active pool artifacts. |

Role evidence: [owner/ASP snapshot:21](docs/security/flagship-discovery-evidence-2026-11-25.json#L21),
[account code:48](docs/security/flagship-discovery-evidence-2026-11-25.json#L48),
[contract administration:315](contracts/src/v2/PrivacyPoolV2ERC20.sol#L315),
[publisher:290](contracts/src/v2/PrivacyPoolV2ERC20.sol#L290),
[relayer custody:10](docs/security/private-fund-mainnet-activation-2026-11-24.json#L10),
[runner checks:45](scripts/privacy/v2/run-private-fund-mainnet.ts#L45),
[setup record:5](docs/security/ethereum-mainnet-single-operator-finalization.json#L5).

A Safe can receive ownership without migrating the pool using
`transferOwnership(nonzeroAddress)`. It is a one-step transfer and does not change
the publisher. No Safe address had been supplied; no unsigned ownership payload,
signature or broadcast was produced in this phase.
[Setter:335](contracts/src/v2/PrivacyPoolV2ERC20.sol#L335).

### Risks that must remain disclosed

- The pool is on **mainnet**, has no independent audit and uses a **single-operator
  trusted setup**. No evidence establishes toxic-waste destruction; clearing
  JavaScript buffers/references does not prove erasure.
  [Setup review](docs/security/flagship-discovery-2026-11-25.md#6-toxic-waste-and-single-operator-setup).
- There is no configurable maximum deposit, TVL cap or reversible pause.
  `setMinDeposit` changes a minimum; `windDown` permanently stops deposits.
  Client/host limits are soft and direct contract calls can bypass them. The
  relayer handles withdrawals, not deposits.
  [Deposit:189](contracts/src/v2/PrivacyPoolV2ERC20.sol#L189),
  [administration:315](contracts/src/v2/PrivacyPoolV2ERC20.sol#L315),
  [API:40](server/privacy/router.ts#L40).
- USDC issuer controls can restrict private withdrawals and public exits.
  Pool immutability does not remove issuer powers.
  [Issuer controls:35](docs/privacy-pools/erc20-mainnet.md#L35),
  [token transfer:349](contracts/src/v2/PrivacyPoolV2ERC20.sol#L349).
- ASP member/deposit counts do not establish independent people or unspent private
  balances. A valid proof does not guarantee unlinkability against amounts,
  timing, source-wallet reuse or metadata.
- The 25 November production lockfile audit reported **50 high, one critical and
  86 total entries**; all dependencies reported **54 high, three critical and 97
  total**. Entries can inherit the same advisory and do not establish an
  application exploit. Phase 0 did not update dependencies.
  [Full audit](docs/security/flagship-dependency-audit-2026-11-25.json),
  [high/critical inventory](docs/security/flagship-discovery-2026-11-25.md#7-dependency-audit-of-the-lockfile).

### Verification evidence for that phase

Application/script type checks passed; the suite rerun with loopback permission
passed **876 tests / 67 files**. The first attempt failed one test because sandbox
`listen` returned `EPERM`; npm audit exited 1 with findings. Seventeen tracked
frozen artifacts remained unchanged; a broader inventory compared 71 protected
files before/after. Pool/verifier runtimes matched deployment records at the
recorded block.
[Results and limits](docs/security/flagship-discovery-evidence-2026-11-25.json#L74).

Phase 0 changed no circuit, proving key, verifier, deployed contract, package,
lockfile, application, Private Fund or other pool. Subsequent work implemented
only the Phase 1 client/API deposit-limit subset described in its
[implementation report](docs/privacy-pools/flagship-deposit-limits.md); contracts,
circuits, proving artifacts and dependency files remained unchanged. These checks
are not an audit or a production-readiness claim. The vulnerability-reporting
policy above remains applicable.
