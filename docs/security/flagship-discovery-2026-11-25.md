# Phase 0 — Ethereum USDC flagship pool discovery

Date: **25 November 2026 (WITA / UTC+08:00)**. Branch:
`codex/flagship-discovery-2026-11-25`.

Reviewed pool: **Ethereum Mainnet, chain 1, USDC,
`0x02845158aef237047B741af64178494fe2757fFA`**. Owner and ASP publisher were the
same address. Ownership can move to a Safe without migrating the pool. The
contract has no configurable maximum deposit/TVL cap or reversible pause. Setup
remains single-operator; no evidence established toxic-waste destruction. The
production lockfile audit reported **50 high and one critical**. These are not
independent audit results or proof that every advisory is exploitable in Hylsia.

## Scope and evidence basis

- This phase was discovery/documentation only: no default-USDC activation,
  maintenance UI, deposit guard, feature flag, dependency update, hosting or role
  change.
- The workspace already had tracked/untracked work. Findings describe the
  **workspace snapshot**, not a claim that everything exists at base commit
  `8e5372958597d5a761086540125a88598b64a501`. Existing work was not folded into a
  new commit/PR; no PR was published.
  [Git evidence](flagship-discovery-evidence-2026-11-25.json#L6).
- Public RPC reads at **15:34:08 WITA** used block **26490731**, hash
  `0xdb7379ad10d6eecf5da19460bac0ff389fd8f978fa8e9f8f11c00357eb77143c`.
  Getters/bytecode share that block; later state may differ.
  [RPC snapshot](flagship-discovery-evidence-2026-11-25.json#L13).
- ERC-20 source SHA-256
  `5a252cfd5a42dfcd4c45bc1262b0e9e2bc4e91d954f16c03ed97c5bcf89d4b37`
  matched USDC acceptance. Pool and verifier runtimes matched deployment hashes.
  [Acceptance:10](ethereum-mainnet-usdc-v2-2026-11-23-acceptance.json#L10),
  [hash comparison](flagship-discovery-evidence-2026-11-25.json#L34).
- No private key, `.env`, seed, note secret or decrypted backup was read.
  RPC methods were read-only: **zero signatures and zero broadcasts**.
  [Methods/counters](flagship-discovery-evidence-2026-11-25.json#L57),
  [secret handling](flagship-discovery-evidence-2026-11-25.json#L128).

## 1. Pool identity and application profile

| Item | Finding | Source |
| --- | --- | --- |
| USDC pool | Chain 1, `hylsia-pp-v2-erc20`, six-decimal USDC | [record:2](../../contracts/deployments/erc20/1-usdc.json#L2) |
| Token | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, immutable ASSET | [record:5](../../contracts/deployments/erc20/1-usdc.json#L5), [contract:49](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L49) |
| Recorded owner/publisher | Both `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF` | [record:10](../../contracts/deployments/erc20/1-usdc.json#L10) |
| Rechecked owner/publisher | Matched record; neither had account bytecode at this block | [snapshot:21](flagship-discovery-evidence-2026-11-25.json#L21), [account code:48](flagship-discovery-evidence-2026-11-25.json#L48) |
| Minimum/dead | `minDeposit=0`, `dead=false` | [snapshot:24](flagship-discovery-evidence-2026-11-25.json#L24) |
| Withdraw verifier | `0x3482C211042894457b48F1870Fc83731cd085B13`, immutable | [record:8](../../contracts/deployments/erc20/1-usdc.json#L8), [contract:59](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L59) |
| Commitment verifier | `0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea`, immutable | [record:9](../../contracts/deployments/erc20/1-usdc.json#L9), [contract:60](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L60) |

`contracts/deployments/1.json` describes the **native ETH pool**
`0xAC84cFAC0a7C55760197b0681576CD27837cCfea`, not USDC. Profile resolution selects
ERC-20 through the asset registry. Authorization binds chain/token/pool/scope/
release/manifest/verifier. A later default-USDC choice must not replace ETH identity
or move balances/backups across pools.
[ETH record:3](../../contracts/deployments/1.json#L3),
[profile resolver:81](../../shared/privacy/applicationProfiles.ts#L81),
[ERC-20 registry:13](../../shared/privacy/erc20Deployments.ts#L13).

## 2. Owner and administrative powers

Observed owner: **`0x5636835544d9D49f43dfDA695a51dcB398dDE6cF`**. No bytecode is
consistent with the recorded EOA, but does not establish hardware/software custody,
human identity or backup quality. Those were not verified.
[Record:10](../../contracts/deployments/erc20/1-usdc.json#L10),
[account snapshot:48](flagship-discovery-evidence-2026-11-25.json#L48).

| Owner function | Effect and limitation | Source |
| --- | --- | --- |
| `windDown()` | Sets `dead=true`, permanently refusing new deposits. No unpause/revive; withdrawal/public exit do not check dead. | [admin:318](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L318), [deposit:194](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L194), [withdraw:231](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L231), [exit:270](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L270) |
| `setASPPostman(address)` | Changes root publisher. Zero is accepted and disables future posts, without seizing funds or immediately revoking old roots. | [setter:324](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L324), [guard:141](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L141), [ring:303](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L303) |
| `setMinDeposit(uint256)` | Changes the minimum in USDC base units, up to uint128.max; not a maximum deposit/TVL cap. | [setter:329](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L329), [deposit:195](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L195) |
| `transferOwnership(address)` | One-step transfer to a nonzero address; no acceptOwnership. Previous owner loses rights immediately on success. | [setter:335](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L335) |

All four use `onlyOwner` (`msg.sender == owner`). The complete matched contract
body has no admin seizure, token/verifier replacement, arbitrary call, upgrade or
proxy function. ASSET, SCOPE and both verifiers are immutable. Administrative
powers are distinct from Groth16 setup and issuer risks; this conclusion is based
on code/runtime, not just NatSpec.
[Guard:136](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L136),
[immutables:49](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L49),
[administration:315](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L315),
[payout:343](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L343),
[hash match](flagship-discovery-evidence-2026-11-25.json#L34).

## 3. Pause, maximum deposit and TVL

| Control | Present in deployed contract? | Available without redeployment? |
| --- | --- | --- |
| Temporary pause/resume | No | No |
| Permanently stop new deposits | `windDown()` | Owner transaction; not prepared/sent in this phase |
| Minimum deposit | `setMinDeposit()`, observed zero | Owner transaction |
| Configurable operational maximum deposit | No | Client/host soft limits only |
| Configurable total TVL cap | No | No setter/check |
| Technical per-deposit maximum | `MAX_VALUE = 2^128 - 1` base units | Constant, not a configurable beta cap |
| Tree capacity | Depth 20, 1,048,576 insertions | Deposits/withdrawals consume slots; public exit does not insert |

[Amount checks:189](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L189),
[MAX_VALUE:51](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L51),
[admin:315](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L315),
[depth:17](../../contracts/src/MerkleTreeWithHistory.sol#L17),
[tree full:47](../../contracts/src/MerkleTreeWithHistory.sol#L47),
[withdraw insertion:254](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L254).

**Phase 1 implication:** increasing `minDeposit` rejects small deposits rather
than capping large ones. `windDown` permanently closes deposits and was not chosen
automatically.

Wallets submit deposits directly; the API supplies reads, ASP and withdrawal relay,
not deposit submission. Relayers cannot enforce contract deposit/TVL limits.
Client/host soft caps are bypassable by direct calls/other clients. Capping relayer
withdrawals is not a deposit cap and can obstruct exits. The user later selected a
**1,000 USDC total pool-balance** limit, detailed below.
[Approval:7](../../client/src/privacy/token.ts#L7),
[deposit:189](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L189),
[API:40](../../server/privacy/router.ts#L40),
[relay submission:134](../../server/privacy/relayer.ts#L134).

`balanceOf(pool)` can include direct transfers without notes. Historical deposit/
ASP counts are neither unspent note balance nor independent-user counts. Private
withdrawals hide the source note; cap policy cannot claim to know every user's
balance.
[Deposit record:200](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L200),
[public signals:225](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L225).

## 4. Safe ownership without migration

The current owner can call `transferOwnership(safeAddress)`. Only nonzero is
required; the recipient is not restricted to an EOA. Pool address, token,
verifiers, SCOPE, notes and balances remain on the existing contract. No pool
redeployment/fund migration is needed.
[Setter:335](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L335),
[immutables:49](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L49).

Before any unsigned transaction:

1. Verify the actual Ethereum chain-1 Safe code, address, owners and threshold
   controlled by the user. These had not been supplied; no address was assumed.
2. Account for the one-step transfer. The pool does not test Safe execution;
   a wrong target can lose admin access.
3. Ownership transfer does not change `aspPostman`. A separate publisher needs a
   separately approved `setASPPostman`, with explicit ordering/signers.
4. A multisig does not change Groth16 setup, immutable verifier, USDC controls or
   metadata privacy.

Phase 0 prepared no ownership payload because the Safe was unspecified and
unsigned transactions belonged to Phase 1. No admin call was simulated/broadcast.

## 5. Roles and key custody

| Role | Capability | Holder | Key form | Target |
| --- | --- | --- | --- | --- |
| USDC owner | Four admin functions; no privileged user-fund transfer | `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF` | No code at snapshot, consistent with EOA; custody unverified | User-specified Ethereum Safe; owner key outside runtime |
| ASP publisher | `updateASPRoot(root,cid)` controls private eligibility, not owner/verifier or privileged payout | Same EOA as owner then | Holder's signing key; recorded local automatic publisher off | Dedicated EOA separate from owner/relayer after approved rotation |
| Recorded local USDC relayer | Fee/deadline/policy checks, simulation and withdrawal gas | `0x4Ba481345707fF70FEE3e2D873381b8dCE916055` | Dedicated EOA and ignored 0600 secret file according to records; contents not read | At least two separate key/gas services, no owner key; Phase 2 not started |
| User/depositor | Wallet deposits; seed controls notes; original depositor can publicly exit a valid unspent note | Each user, not server | Separate transaction wallet and browser-encrypted note seed | User retains seed/verified backup, never sends them to operator |
| Setup operator | Setup-process custody, not an on-chain role | One operator in records; independent custody unproven | Entropy/toxic waste distinct from wallet and public proving/verifying keys | No destruction claim; a separately reviewed ceremony/migration plan |

[Owner/publisher snapshot:21](flagship-discovery-evidence-2026-11-25.json#L21).
Publisher can submit a nonzero root; the contract does not enforce off-chain
screening policy and accepts the last 16 roots. Private payout still requires a
valid proof.
[Publisher guard:141](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L141),
[root update:290](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L290),
[ring:303](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L303),
[proof check:246](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L246).

[Relayer activation:10](private-fund-mainnet-activation-2026-11-24.json#L10),
[balance:53](flagship-discovery-evidence-2026-11-25.json#L53).
The observed 0.0009 ETH proves funding only at that block, not service uptime.
There is no contract relayer whitelist/setter: proofs bind fee recipient,
recipient and deadline. Relayers hold no seed or user-token custody.
[Withdrawal structure:30](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L30),
[context:220](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L220),
[payout:257](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L257).

Configuration names, not secrets: `PRIVACY_RELAYER_PRIVATE_KEY_1_USDC` / `_FILE`
and `PRIVACY_ASP_POSTMAN_PRIVATE_KEY_1_USDC` / `_FILE`. Asset mapping refuses
implicit testnet/native-key inheritance. The local runner checks a dedicated
relayer, strips inherited signers, avoids project `.env`, loads only that relayer
and disables automatic ASP publication. The generic loader at this historical
checkpoint did not independently enforce owner separation; do not generalize
runner-specific guarantees to every deployment.
[Mapping:145](../../shared/privacy/applicationProfiles.ts#L145),
[loader:3](../../server/_core/runtimeSecrets.ts#L3),
[runner:45](../../scripts/privacy/v2/run-private-fund-mainnet.ts#L45),
[environment:71](../../scripts/privacy/v2/run-private-fund-mainnet.ts#L71).

Public exit needs original depositor, commitment and a valid proof, not ASP
approval. It still transfers USDC, so issuer controls can block it.
[Exit:270](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L270),
[token call:349](../../contracts/src/v2/PrivacyPoolV2ERC20.sol#L349),
[issuer controls:35](../privacy-pools/erc20-mainnet.md#L35).

## 6. Toxic waste and single-operator setup

**No available record proves destruction of the deployed setup's toxic waste.**
This is not proof that entropy was retained: the review examines available process
and documentation, not the operator's machine forensics.

- USDC uses the same Ethereum verifier/key pins as the single-operator ETH release,
  with `trustModel: single-operator` and `independentReview: false`.
  [USDC record:8](../../contracts/deployments/erc20/1-usdc.json#L8),
  [key pins:19](../../contracts/deployments/erc20/1-usdc.json#L19),
  [trust:40](../../contracts/deployments/erc20/1-usdc.json#L40),
  [ETH record:5](../../contracts/deployments/1.json#L5).
- Finalization records **zero independent participants**, one custody operator,
  two contributions by that operator and a beacon. zkey/R1CS checks establish
  artifact consistency, not erasure or independence.
  [Finalization:5](ethereum-mainnet-single-operator-finalization.json#L5),
  [contributions:17](ethereum-mainnet-single-operator-finalization.json#L17).
- Finalization uses `fill(0)` and drops string references after contribution.
  Libraries/strings may retain copies; that is not an erasure certificate.
  [Finalizer:96](../../scripts/privacy/v2/finalize-single-operator.ts#L96).
- Later participant tooling explicitly cannot prove JavaScript/library erasure;
  it supplies no retroactive evidence for the existing setup.
  [Worker:12](../../scripts/privacy/v2/contribution-worker.ts#L12),
  [ceremony guide:87](../privacy-pools/independent-ceremony.md#L87).
- Safe ownership, dependency fixes and more deposits do not remove this assumption.
  Existing verifiers cannot be replaced; a new ceremony requires a new release/
  pool and separate migration decision. Phase 0 changed no setup artifact.

## 7. Dependency audit of the lockfile

The historical audit queried npm using Node **24.12.0**, npm **11.6.2**, at
**15:33 WITA** on 25 November. Lockfile SHA-256:
`95e02916e6521016934309e6696cd755af8ca620726817cb1e08b4d7f91d755c`.
It ran no install, audit fix, lifecycle script or lockfile change.
[Provenance/commands](flagship-dependency-audit-2026-11-25.json#L3).

| Scope | Low | Moderate | High | Critical | Total | Exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All dependencies, including dev | 1 | 39 | 54 | 3 | 97 | 1 |
| Production (`--omit=dev`) | 0 | 35 | 50 | 1 | 86 | 1 |

Exit 1 means findings, not failure to retrieve data. The first sandbox attempt had
DNS `ENOTFOUND`; network-permitted reruns produced both complete reports.
[Initial failure](flagship-dependency-audit-2026-11-25.json#L15),
[all scope:3831](flagship-dependency-audit-2026-11-25.json#L3831),
[production command:3852](flagship-dependency-audit-2026-11-25.json#L3852).

### Complete reported high/critical inventory

`P` also appears high/critical in production; `D` appears that way only in the
all-dependency audit. Versions belong to the lockfile locations identified by
`nodes`, `range` and `via`. Inherited entries are not distinct proven exploits.
The fix column is npm metadata: **available** means no exact version was supplied
for that entry. Suggested major versions are neither selected upgrades nor proof
of compatibility.

| Package | Version at audited location | Severity | Scope | Direct | npm suggested fix | Source reference |
| --- | --- | --- | --- | --- | --- | --- |
| `@aztec-labs/aztec.js` | 6.0.0 | high | P | yes | `@aztec-labs/aztec.js@6.1.0` | [audit:46](flagship-dependency-audit-2026-11-25.json#L46) |
| `@aztec-labs/bb-prover` | 6.0.0 | high | P | no | available | [audit:71](flagship-dependency-audit-2026-11-25.json#L71) |
| `@aztec-labs/blob-lib` | 6.0.0 | high | P | no | available | [audit:90](flagship-dependency-audit-2026-11-25.json#L90) |
| `@aztec-labs/constants` | 6.0.0 | high | P | no | available | [audit:105](flagship-dependency-audit-2026-11-25.json#L105) |
| `@aztec-labs/entrypoints` | 6.0.0 | high | P | no | available | [audit:119](flagship-dependency-audit-2026-11-25.json#L119) |
| `@aztec-labs/ethereum` | 6.0.0 | high | P | no | available | [audit:137](flagship-dependency-audit-2026-11-25.json#L137) |
| `@aztec-labs/foundation` | 6.0.0 | high | P | no | `@aztec-labs/wallet-sdk@6.1.0` | [audit:153](flagship-dependency-audit-2026-11-25.json#L153) |
| `@aztec-labs/key-store` | 6.0.0 | high | P | no | available | [audit:185](flagship-dependency-audit-2026-11-25.json#L185) |
| `@aztec-labs/kv-store` | 6.0.0 | high | P | no | available | [audit:202](flagship-dependency-audit-2026-11-25.json#L202) |
| `@aztec-labs/native` | 6.0.0 | high | P | no | available | [audit:218](flagship-dependency-audit-2026-11-25.json#L218) |
| `@aztec-labs/noir-protocol-circuits-types` | 6.0.0 | high | P | no | available | [audit:232](flagship-dependency-audit-2026-11-25.json#L232) |
| `@aztec-labs/protocol-contracts` | 6.0.0 | high | P | no | available | [audit:250](flagship-dependency-audit-2026-11-25.json#L250) |
| `@aztec-labs/pxe` | 6.0.0 | high | P | no | available | [audit:266](flagship-dependency-audit-2026-11-25.json#L266) |
| `@aztec-labs/simulator` | 6.0.0 | high | P | no | available | [audit:290](flagship-dependency-audit-2026-11-25.json#L290) |
| `@aztec-labs/standard-contracts` | 6.0.0 | high | P | no | available | [audit:310](flagship-dependency-audit-2026-11-25.json#L310) |
| `@aztec-labs/stdlib` | 6.0.0 | high | P | no | available | [audit:325](flagship-dependency-audit-2026-11-25.json#L325) |
| `@aztec-labs/telemetry-client` | 6.0.0 | high | P | no | available | [audit:344](flagship-dependency-audit-2026-11-25.json#L344) |
| `@aztec-labs/wallet-sdk` | 6.0.0 | high | P | yes | `@aztec-labs/wallet-sdk@6.1.0` | [audit:374](flagship-dependency-audit-2026-11-25.json#L374) |
| `@aztec-labs/world-state` | 6.0.0 | high | P | no | available | [audit:397](flagship-dependency-audit-2026-11-25.json#L397) |
| `@coinbase/cdp-sdk` | 1.45.0 | high | P | no | available | [audit:446](flagship-dependency-audit-2026-11-25.json#L446) |
| `@opentelemetry/host-metrics` | 0.36.2 | high | P | no | available | [audit:687](flagship-dependency-audit-2026-11-25.json#L687) |
| `@opentelemetry/propagator-jaeger` | 1.30.1 | high | P | no | available | [audit:755](flagship-dependency-audit-2026-11-25.json#L755) |
| `@opentelemetry/sdk-trace-node` | 1.30.1 | high | P | no | available | [audit:876](flagship-dependency-audit-2026-11-25.json#L876) |
| `@reown/appkit` | 1.7.8 | high | P | no | `wagmi@3.7.11` (major) | [audit:893](flagship-dependency-audit-2026-11-25.json#L893) |
| `@reown/appkit-controllers` | 1.7.8 | high | P | no | `wagmi@3.7.11` (major) | [audit:919](flagship-dependency-audit-2026-11-25.json#L919) |
| `@reown/appkit-pay` | 1.7.8 | high | P | no | `wagmi@3.7.11` (major) | [audit:942](flagship-dependency-audit-2026-11-25.json#L942) |
| `@reown/appkit-scaffold-ui` | 1.7.8 | high | P | no | available | [audit:964](flagship-dependency-audit-2026-11-25.json#L964) |
| `@reown/appkit-ui` | 1.7.8 | high | P | no | `wagmi@3.7.11` (major) | [audit:981](flagship-dependency-audit-2026-11-25.json#L981) |
| `@reown/appkit-utils` | 1.7.8 | high | P | no | available | [audit:1004](flagship-dependency-audit-2026-11-25.json#L1004) |
| `@reown/appkit-wallet` | 1.7.8 | high | P | no | `wagmi@3.7.11` (major) | [audit:1020](flagship-dependency-audit-2026-11-25.json#L1020) |
| `@wagmi/connectors` | 6.2.0 | high | P | no | `wagmi@3.7.11` (major) | [audit:1113](flagship-dependency-audit-2026-11-25.json#L1113) |
| `@walletconnect/ethereum-provider` | 2.21.1 | high | P | no | `wagmi@3.7.11` (major) | [audit:1152](flagship-dependency-audit-2026-11-25.json#L1152) |
| `@walletconnect/utils` | 2.21.0, 2.21.1 | high | P | no | `wagmi@3.7.11` (major) | [audit:1219](flagship-dependency-audit-2026-11-25.json#L1219) |
| `bfj` | 7.1.0 | high | P | no | available | [audit:1275](flagship-dependency-audit-2026-11-25.json#L1275) |
| `body-parser` | 1.20.4 | high | P | no | available | [audit:1289](flagship-dependency-audit-2026-11-25.json#L1289) |
| `brace-expansion` | 2.0.2 | high | P | no | available | [audit:1334](flagship-dependency-audit-2026-11-25.json#L1334) |
| `browserslist` | 4.28.1 | high | D | no | available | [audit:1465](flagship-dependency-audit-2026-11-25.json#L1465) |
| `decode-uri-component` | 0.2.2 | high | P | no | `wagmi@3.7.11` (major) | [audit:1511](flagship-dependency-audit-2026-11-25.json#L1511) |
| `defu` | 6.1.4 | high | P | no | available | [audit:1566](flagship-dependency-audit-2026-11-25.json#L1566) |
| `hono` | 4.12.9 | high | P | no | available | [audit:1709](flagship-dependency-audit-2026-11-25.json#L1709) |
| `jsonpath` | 1.3.0 | high | P | no | available | [audit:2338](flagship-dependency-audit-2026-11-25.json#L2338) |
| `lodash` | 4.17.23 | high | P | no | available | [audit:2354](flagship-dependency-audit-2026-11-25.json#L2354) |
| `nanoid` | 3.3.11, 5.1.7 | high | P | yes | available | [audit:2430](flagship-dependency-audit-2026-11-25.json#L2430) |
| `path-to-regexp` | 0.1.12 | high | P | no | available | [audit:2524](flagship-dependency-audit-2026-11-25.json#L2524) |
| `picomatch` | 2.3.1, 4.0.3 | high | P | no | available | [audit:2553](flagship-dependency-audit-2026-11-25.json#L2553) |
| `postcss` | 8.5.8 | high | D | no | available | [audit:2631](flagship-dependency-audit-2026-11-25.json#L2631) |
| `proxy-addr` | 2.0.7 | critical | P | no | available | [audit:2710](flagship-dependency-audit-2026-11-25.json#L2710) |
| `query-string` | 7.1.3 | high | P | no | `wagmi@3.7.11` (major) | [audit:2820](flagship-dependency-audit-2026-11-25.json#L2820) |
| `socket.io-parser` | 4.2.6 | high | P | no | available | [audit:2856](flagship-dependency-audit-2026-11-25.json#L2856) |
| `source-map-js` | 1.2.1 | high | D | no | available | [audit:2886](flagship-dependency-audit-2026-11-25.json#L2886) |
| `systeminformation` | 5.23.8 | high | P | no | available | [audit:2978](flagship-dependency-audit-2026-11-25.json#L2978) |
| `tinypool` | 1.1.1 | critical | D | no | `vitest@5.1.1` (major) | [audit:3139](flagship-dependency-audit-2026-11-25.json#L3139) |
| `underscore` | 1.13.6 | high | P | no | available | [audit:3191](flagship-dependency-audit-2026-11-25.json#L3191) |
| `vite` | 5.4.21, 7.3.1 | high | D | yes | `vitest@5.1.1` (major) | [audit:3295](flagship-dependency-audit-2026-11-25.json#L3295) |
| `vitest` | 2.1.9 | critical | D | yes | `vitest@5.1.1` (major) | [audit:3636](flagship-dependency-audit-2026-11-25.json#L3636) |
| `ws` | 7.5.10, 8.18.0, 8.18.3 | high | P | no | `wagmi@3.7.11` (major) | [audit:3708](flagship-dependency-audit-2026-11-25.json#L3708) |
| `zod` | 3.22.4, 3.25.76, 4.4.3 | high | P | yes | `wagmi@3.7.11` (major) | [audit:3786](flagship-dependency-audit-2026-11-25.json#L3786) |


### Proposed Phase 1 priorities

- **Production critical:** `proxy-addr@2.0.7`, mapped-IPv6 trust-subnet spoofing.
  A fix was offered; review reverse-proxy/Express configuration and reachability
  before claiming application impact.
  [Entry:2710](flagship-dependency-audit-2026-11-25.json#L2710).
- **Development critical:** `vitest@2.1.9` and `tinypool@1.1.1`, UI/worker and
  prototype-pollution/RCE advisories. This phase used `vitest run`, not a public
  Vitest UI server. Suggested `vitest@5.1.1` was a major, not compatibility-tested.
  [Tinypool:3139](flagship-dependency-audit-2026-11-25.json#L3139),
  [Vitest:3636](flagship-dependency-audit-2026-11-25.json#L3636).
- Direct high entries included Aztec JS/wallet SDK, nanoid, vite and zod, sometimes
  via transitive dependencies. Existing Aztec experiments remain; hiding a feature
  does not remediate a lockfile or prove a dependency absent from runtime/bundles.
- npm suggested major wagmi and Aztec updates requiring API/compatibility review.
  No forced audit fix or experiment deletion was performed to manufacture a clean
  score.
- Remediation, reachability and residual-risk analysis required separately approved
  Phase 1 work. The older 22 November audit was not presented as current.

## 8. Phase 0 verification results

| Check | Actual result |
| --- | --- |
| Application/script checks | Passed, exit 0 |
| Artifact check | 17 tracked frozen files unchanged; 20 local-only excluded |
| Sandboxed test attempt | 875 passed, one serverless loopback failure (`EPERM`) |
| Loopback-permitted rerun | **876 tests / 67 files passed**, exit 0, 19.61 seconds |
| All/production npm audits | Both exit 1 with findings; complete responses saved |
| RPC at block 26490731 | Owner/ASP/token/SCOPE/runtime/verifier hashes match records |
| Before/after SHA-256 | **71 files**: circuits, contracts, proving artifacts, deployment/profile/package files unchanged |
| `npm run build` | Not separately run for documentation; serverless test built its own bundle |
| Contract/v2 E2E tests | Not repeated; no contract/circuit/runtime change |

[Commands/counters/log hashes](flagship-discovery-evidence-2026-11-25.json#L74),
[inventory](flagship-discovery-evidence-2026-11-25.json#L133).
No new behavior required new implementation tests. This is not an independent
audit, latest-hosting proof or mainnet-transaction acceptance.

## 9. Phase report and approval checkpoints

### 1) Files changed or created

- This discovery report: findings, source references, audit and open decisions.
- `SECURITY.md`: draft role/custody/target table, preserving disclosure policy.
- `flagship-dependency-audit-2026-11-25.json`: full npm responses, lockfile hash,
  commands and exit status.
- `flagship-discovery-evidence-2026-11-25.json`: public RPC snapshot, checks and
  unchanged 71-file inventory.

### 2) Verification

Section 8 distinguishes passed, failed and unrun checks. No application, Private
Fund, other pool, circuit, verifier or proving-key change, or mainnet transaction,
occurred during discovery.

### 3) User decisions and required inputs

- The user authorized **only Phase 1 deposit limits**, requesting a report before
  other work. Phases 2–4 had not started.
- Decisions: maximum **100 USDC per deposit**, **1,000 USDC total pool-balance soft
  cap**, fixed **50/100** choices. This did not authorize on-chain transactions.
- Unsigned ownership needs the actual Ethereum Safe, signers/threshold and any
  proposed dedicated publisher address. No secret needs to be sent in chat.
- No Safe/publisher address was assumed. Future on-chain actions still require
  reviewed unsigned payloads and separate user approval.

### Post-discovery decision: 1,000 USDC total cap

- The user clarified **total pool balance**, not an uncapped per-deposit policy,
  with maximum 100 and initially fixed 50/100 choices. This superseded earlier
  conversation notes suggesting no per-deposit maximum.
- Scope was only Ethereum USDC. `balanceOf(pool)` is in six-decimal base units:
  1,000 USDC = **1,000,000,000** units, including direct transfers.
- Amount must fit configured choices, per-deposit maximum and
  `max(0, 1,000 - observed balance)`. At 950, at most 50 fits. At or above 1,000,
  stop application deposits with **Beta capacity full** until space exists.
- Withdrawals/public exits are not capped. No windDown, automatic withdrawal or
  on-chain minimum change is implied.
- This is **soft**, bypassable by direct calls, other clients and concurrency.
- The local deposit-limit branch implemented this subset; see the
  [implementation report](../privacy-pools/flagship-deposit-limits.md). Other
  Phase 1 work awaited further decisions; no hosting/mainnet transaction occurred.

### 4) Findings affecting later work

- Configurable on-chain maximum/reversible pause do not exist; no admin transaction
  can enable absent contract features.
- Owner/publisher were the same EOA; ownership alone leaves the publisher unchanged.
- Toxic-waste destruction and independent review were unproven; Safe/UI changes
  do not alter the deployed setup.
- Production still had one critical and 50 high entries. Major upgrades need
  compatibility review; remediation was not established.
- Deposit does not pass through the API. UI/API guards do not stop direct calls.
- Separate any future PR from earlier uncommitted work. Discovery did not reset,
  stash, commit or publish that work.

Phase 0 ended with this report. Subsequent authorization covered the deposit-limit
subset with another report before other phases. No pool-safety or public-readiness
certification is claimed.
