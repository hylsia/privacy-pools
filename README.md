<p align="center">
  <a href="https://hylsiapools.tech/">
    <img src="client/public/brand/hylsia/mark-256.png" alt="Hylsia logo" width="88" height="88" />
  </a>
</p>

<h1 align="center">Hylsia Privacy Pools</h1>

<p align="center"><strong>Your assets. Your privacy.</strong></p>

<p align="center">
  Privacy pools, local zero-knowledge proofs, and recoverable encrypted vaults.<br />
  Built by <strong>Hylsia Research</strong> for Ethereum and Robinhood Chain.
</p>

<p align="center">
  <a href="https://hylsiapools.tech/">Website</a> ·
  <a href="https://hylsiapools.tech/docs">Documentation</a> ·
  <a href="https://github.com/hylsia/privacy-pools">GitHub</a> ·
  <a href="https://hylsiapools.tech/docs/deployment">Contracts</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="SECURITY.md">Security</a>
</p>

Hylsia is an open-source privacy application for depositing assets into a shared pool and proving the right to withdraw without revealing which eligible deposit is being spent. Proofs are generated on the user's device, and an encrypted vault supports note discovery, partial withdrawals, and recovery from backup.

This repository contains the web application, Solidity contracts, Circom circuits, shared TypeScript modules, and publisher and relayer tooling. It also includes Hylsia Stealth and a separate native Monero wallet.

> [!WARNING]
> **Experimental software. No independent security audit.** Mainnet deployments use a disclosed single-operator trusted setup. Public transaction metadata and operator assumptions still affect privacy. Review the [security status](#security-and-trust) before using real funds.

## Features

| Feature                       | Implementation and scope                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Privacy pools**             | Native ETH and ERC-20 pool implementations, local Groth16 proofs, self-paid withdrawals, and optional relayer submission.                                                               |
| **Encrypted vault**           | Password-protected seed storage, encrypted backups, restore verification, and note discovery from public chain history.                                                                 |
| **Partial withdrawals**       | Withdraw part of a note and retain the remainder as a recoverable change note.                                                                                                          |
| **Association-set screening** | Prove membership in a published eligibility set; the dashboard shows confirmation, screening, and publication progress.                                                                 |
| **Hylsia Stealth**            | Ethereum USDC and Robinhood USDG receive links, fresh recipient addresses, encrypted profiles, payment discovery, and recovery files.                                                   |
| **Native Monero / XMR**       | Browser wallet with local signing, encrypted backups, HTTPS node synchronization, subaddresses, QR codes, and reviewed sends. An optional local Wallet RPC companion is also available. |
| **Funds origin certificates** | Recipient-signed certificates for confirmed Ethereum USDC private withdrawals, with verifier challenges, independent RPC verification, and JSON/print export.                           |
| **Public exit**               | Proof-based ragequit for an unspent note, using the original depositor wallet and subject to the protocol's conditions.                                                                 |

**Private Fund is temporarily disabled** through [the feature configuration](config/features.json). Its implementation and [research documentation](docs/privacy-pools/private-fund.md) remain in the repository. The factory and independent-ceremony workflows are development tooling, with public releases still subject to their documented review requirements.

## How a pool withdrawal works

1. **Create or restore a vault.** Export an encrypted backup and verify that it restores the same seed before depositing.
2. **Deposit into an enabled pool.** The wallet submits the deposit; ERC-20 deposits request a finite allowance when needed. Transactions require ETH for gas on the selected network.
3. **Wait for eligibility and publication.** Registered public pools require a one-hour screening delay and chain confirmations: 12 on Ethereum, 1 on Robinhood Chain. An authorized ASP publisher must then publish a root that includes the deposit.
4. **Prepare the recipient and withdraw.** Select a note, amount, and recipient. The browser generates the ownership and membership proofs, then a wallet or compatible relayer submits the transaction. A partial withdrawal creates a change note.

For a Stealth recipient, first prepare a fresh address, download the payment recovery file, and confirm that it has been saved. A relayer deducts its quoted fee from the gross withdrawal; self-paid submission requires the connected wallet to cover gas.

> [!IMPORTANT]
> **Eligible does not mean ready to withdraw.** A note marked “Waiting for eligibility publication” needs inclusion in a confirmed ASP root. Waiting alone cannot complete this step while automatic publication is inactive. Use [Withdrawal readiness and publisher handoff](docs/security/asp-withdrawal-handoff-2026-11-29.md) for the manual flow, or the [ASP worker runbook](docs/privacy-pools/asp-worker.md) for operator activation.

Public exit does not require ASP approval, but reveals the deposit label and can link a change note to earlier activity. It still requires an unspent note, a valid proof, the original depositor wallet, and gas.

## Networks and deployments

Each address links to the Privacy Pool contract on its network's block explorer. The deposit column shows the application policy in this checkout. Each chain and asset has its own pool and anonymity set.

| Network (chain ID) | Asset | Privacy Pool contract | Source verification | New app deposits |
| --- | --- | --- | --- | --- |
| Ethereum (1) | USDC | [`0x02845158aef237047B741af64178494fe2757fFA`](https://eth.blockscout.com/address/0x02845158aef237047B741af64178494fe2757fFA?tab=contract) | Fully verified on Blockscout | Beta |
| Ethereum (1) | ETH | [`0xAC84cFAC0a7C55760197b0681576CD27837cCfea`](https://eth.blockscout.com/address/0xAC84cFAC0a7C55760197b0681576CD27837cCfea?tab=contract) | Fully verified on Blockscout | Maintenance |
| Ethereum (1) | USDG | [`0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83`](https://eth.blockscout.com/address/0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83?tab=contract) | Fully verified on Blockscout | Maintenance |
| Robinhood Chain (4663) | USDG | [`0x02845158aef237047B741af64178494fe2757fFA`](https://robinhoodchain.blockscout.com/address/0x02845158aef237047B741af64178494fe2757fFA?tab=contract) | Fully verified on Blockscout | Beta |
| Robinhood Chain (4663) | ETH | [`0xAC84cFAC0a7C55760197b0681576CD27837cCfea`](https://robinhoodchain.blockscout.com/address/0xAC84cFAC0a7C55760197b0681576CD27837cCfea?tab=contract) | Fully verified on Blockscout | Maintenance |
| Robinhood Chain Testnet (46630) | Testnet ETH · legacy v1 | [`0xbBc4362133e4d50157206Cc907909d0C0211913f`](https://explorer.testnet.chain.robinhood.com/address/0xbBc4362133e4d50157206Cc907909d0C0211913f?tab=contract) | Fully verified on Blockscout | Disabled (H-01) |

Source status checked on 30 November 2026. [Explorer verification evidence](docs/security/pool-explorer-verification-2026-11-30.json)

The beta accepts custom positive amounts with up to six decimal places, subject to the contract minimum, wallet balance, and available capacity. Both enabled pools have a **100-token per-deposit maximum** and a **1,000-token pool-balance soft cap**. These limits are application checks; direct calls, direct token transfers, or concurrent activity can exceed or consume the configured capacity. Maintenance disables new app deposits; existing withdrawals and public exits retain their normal conditions.

Full addresses, deployment records, source references, and trust models are available in:

- [Contract documentation](https://hylsiapools.tech/docs/deployment) and [deployment records](contracts/deployments/).
- [Ethereum and Robinhood application profiles](docs/privacy-pools/application-mainnet.md).
- [Stablecoin pools](docs/privacy-pools/erc20-mainnet.md) and [beta deposit limits](docs/privacy-pools/flagship-deposit-limits.md).
- [Robinhood Chain USDG Privacy Pool v2 release](https://github.com/hylsia/privacy-pools/releases/tag/robinhood-mainnet-usdg-v2-2026-11-23) with its deployment receipt and artifact manifest.
- [Ethereum single-operator setup](docs/privacy-pools/single-operator-mainnet.md) and [Robinhood mainnet deployment](docs/privacy-pools/robinhood-mainnet.md).

### $HYL project token

**Network:** Robinhood Chain mainnet · **Chain ID:** `4663`

**Contract address:** [`0xaecf9909e55f5e98b84a9a737db0238b87393e1a`](https://robinhoodchain.blockscout.com/address/0xaecf9909e55f5e98b84a9a737db0238b87393e1a?tab=contract)

$HYL is separate from the privacy pool contracts and the supported deposit assets listed above.

## Getting started

### Requirements

- **Node.js 24** and **npm 11.6.2** match CI and [`.nvmrc`](.nvmrc). The package requires Node.js 20.19 or later.
- **Foundry** (`forge` and `anvil`) is needed for Solidity tests and local EVM end-to-end flows. CI pins Foundry `v1.7.1`.
- A modern browser with Web Worker support is required for browser proof generation.

### Run the application

```sh
git clone https://github.com/hylsia/privacy-pools.git
cd privacy-pools
npm ci
PRIVACY_ASP_AUTO_PUBLISH_SECONDS=0 npm run dev
```

Open **http://localhost:3000**, or the alternate port printed by the server. This starts the UI and API with automatic ASP publication disabled. A fresh checkout needs no `.env` file or service signer key for UI inspection and ordinary checks. The default development scope is Robinhood Chain Testnet, where new legacy v1 deposits are disabled.

For configuration, start with [`.env.example`](.env.example). Use [the v2 local profile](config/v2-local.env.example) and [native ETH v2 runbook](docs/privacy-pools/native-eth-v2.md) for disposable-chain transaction testing. Use [the mainnet application guide](docs/privacy-pools/application-mainnet.md) for matching client/server profiles and public RPC settings. Every `VITE_` variable is public and must contain no secrets.

| Route                        | Purpose                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| `/`                          | Landing page and project links.                                 |
| `/pools`                     | Pool statistics and public activity.                            |
| `/pools/vault`               | Vault, notes, deposits, withdrawals, and backup recovery.       |
| `/pools/stealth`             | Stealth profiles, receive links, discovery, and transfers.      |
| `/pools/monero`              | Native Monero browser wallet.                                   |
| `/funds-origin`              | Wallet-free introduction and educational certificate example.   |
| `/pools/funds-origin`        | Independent certificate verification and challenge generation.  |
| `/pools/funds-origin/create` | Certificate creation from a confirmed Ethereum USDC withdrawal. |
| `/docs`                      | Product documentation and guides.                               |

**Moving from localhost to the public website:** browser storage is isolated by origin. Restore the original encrypted vault backup to recover its notes. Connecting the same EVM wallet or creating another vault does not restore the original seed. Pool vaults, Stealth profiles, and Monero wallets have separate backups.

### Build and validate

```sh
npm run check
npm run check:privacy-scripts
npm run check:artifacts
npm test
npm run build
```

`npm run build` emits the client, standalone Node server, serverless API, and ASP worker bundle. Run the Node build with `npm start`; configure its network profiles and public RPCs for the intended environment. The beta rollout requires [API deployment before the client](docs/privacy-pools/flagship-deposit-limits.md#runbook-rollout-api-first-then-client).

Additional checks:

| Command                       | Scope                                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npm run zk:contracts:test`   | Solidity regressions; requires Foundry.                                                                               |
| `npm run check:prover:build`  | Real proofs in the emitted browser worker after building; no RPC or transactions.                                     |
| `npm run zk:v2:e2e`           | Local v2 deposit, recovery, publisher, relayer, and exit flows; requires the separate development artifacts.          |
| `npm run stealth:browser:e2e` | Opt-in Stealth browser acceptance on owned Anvil; see [setup](docs/privacy-pools/stealth.md#validation).              |
| `npm run monero:browser:e2e`  | Opt-in browser wallet acceptance with local regtest fixtures; see [setup](docs/privacy-pools/monero.md#verification). |

[CI](.github/workflows/ci.yml) runs application, artifact, build, browser-prover, and Solidity checks. Opt-in transaction and browser tests have additional fixture/tool requirements; they are not all exercised by `npm test`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the review process and toolchain.

> [!IMPORTANT]
> Preserve deployed proving artifacts. `npm run zk:build` regenerates setup material and is **not** a getting-started step. Changes to circuits, keys, verifiers, manifests, or deployment records require a coordinated, versioned release.

## Architecture

The EVM pool flow separates the local note witness from the public withdrawal transaction:

```mermaid
flowchart LR
    W[User wallet] -->|Deposit| P[Privacy pool]
    V[Local vault] -->|Note witness| Z[Browser prover]
    C[Public chain data] --> Z
    Z -->|Proof and public inputs| S[Wallet or relayer]
    S -->|Withdrawal transaction| P
    A[ASP publisher] -->|Eligibility root| P
    P -->|Asset transfer| R[Recipient]
```

The browser creates the proof from vault secrets and public chain data; the contract checks the submitted proof and its public inputs. The ASP publisher controls eligibility-root publication. A relayer submits proof-authorized withdrawals and charges a quoted fee; users can instead pay their own gas.

The web stack uses **React, TypeScript, Vite, Express, tRPC, and viem**. Pool proofs use **Circom, Groth16/snarkjs, Poseidon, and Solidity verifiers**. The separate Monero integration uses a self-hosted `monero-ts` WebAssembly worker and an explicitly selected HTTPS daemon.

```text
client/src/           Web app, local wallets, proof workers, and product docs
server/privacy/       Public pool APIs, ASP publication, and relayer services
server/monero/        Optional loopback Wallet RPC companion
shared/privacy/       Note derivation, trees, backups, protocols, and verification
contracts/            Solidity contracts, tests, deployment scripts, and records
circuits/             Separate v1/v2 Circom sources and build workspaces
client/public/zk/     Historical v1 public proving artifacts and integrity manifest
scripts/privacy/      Acceptance tests, release tooling, and operator commands
docs/privacy-pools/   Protocol references and operational runbooks
docs/security/        Findings, review evidence, and artifact integrity records
```

Shared pool modules are available through [`shared/privacy/index.ts`](shared/privacy/index.ts), with proving helpers in [`prover.ts`](shared/privacy/prover.ts). They are internal modules; there is no separately published stable SDK yet.

## Security and trust

- **Setup and audit:** mainnet uses final keys from one operator. Independent participation, toxic-waste destruction, and an independent security audit have not been established. Passing tests or source verification does not establish security.
- **Legacy v1:** [H-01](docs/security/findings.md) remains open. Concurrent use of the same backup across devices can reuse a nullifier and make another deposit inaccessible through both private withdrawal and public exit. New v1 app deposits are disabled; v2 uses label-bound nullifiers and random recovery nonces.
- **Privacy:** deposits and withdrawals remain public. Amounts, timing, gas funding, RPC access, relayer metadata, and small eligible sets can reveal relationships. Stealth does not provide Monero-equivalent privacy; stablecoin issuer controls remain relevant.
- **Recovery and custody:** keep backups and passwords private. Public chain history cannot recover a lost seed. An unlocked or compromised browser can operate its wallets. Native Monero mainnet spending has not been validated with real funds; automated send tests use owned regtest fixtures.
- **Certificates:** a funds origin certificate demonstrates historical association-set acceptance and recipient control for a challenge. It does not prove legal source, depositor identity, or that funds are free of illicit activity.
- **Known dependencies:** the [29 November 2026 repository review](docs/repository-review-2026-11-29.md) records unresolved production dependency advisories, including a critical entry, with scope and reachability limitations. The [scheduled audit](.github/workflows/dependency-audit.yml) reports findings rather than suppressing them.

**Deployment evidence integrity:** four historical authorization archives were translated into English. Their original deployment/signing hashes intentionally remain unchanged, so the translated files do not satisfy those historical pins. Deployment checks fail closed; consult the [translation and digest record](docs/security/authorization-language-translations-2026-11-29.json) before reusing deployment tooling. This did not change existing contracts or proving artifacts.

Read [SECURITY.md](SECURITY.md) for vulnerability reporting, [the release checklist](docs/privacy-pools/release-checklist.md) for release boundaries, and [the frozen artifact inventory](docs/security/frozen-artifacts.json) for historical integrity pins. Owner/deployer keys stay outside the application runtime; deployment and publisher commands can broadcast transactions.

## Documentation

| Topic                             | Reference                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Product guides and privacy limits | [Online documentation](https://hylsiapools.tech/docs)                                                                           |
| Protocol v2                       | [Design and validation notes](docs/privacy-pools/protocol-v2-candidate.md)                                                      |
| Mainnet operation                 | [Application profiles](docs/privacy-pools/application-mainnet.md) · [ASP worker](docs/privacy-pools/asp-worker.md)              |
| Stealth                           | [Receive, discover, recover, and spend](docs/privacy-pools/stealth.md)                                                          |
| Native Monero                     | [Browser wallet and local companion](docs/privacy-pools/monero.md)                                                              |
| Funds origin                      | [Certificate design and implementation](docs/privacy-pools/funds-origin-certificate.md)                                         |
| Ceremony and deployment research  | [Independent ceremony](docs/privacy-pools/independent-ceremony.md) · [Pool factory](docs/privacy-pools/permissionless-pools.md) |
| Historical v1                     | [Frozen testnet implementation](docs/privacy-pools/README.md)                                                                   |

## Contributing

Contributions are welcome in protocol research, recovery, testing, operator resilience, accessibility, and documentation. Read [CONTRIBUTING.md](CONTRIBUTING.md), discuss substantial protocol or cryptography changes before implementation, and submit focused pull requests with relevant validation. Use English for documentation, issues, pull requests, and code comments.

Never include seed phrases, note secrets, passwords, decrypted backups, private keys, or private environment configuration in issues, pull requests, or logs. Report exploitable vulnerabilities privately through [the security policy](SECURITY.md).

**Contact:** [hylsia101@gmail.com](mailto:hylsia101@gmail.com)

## License and attribution

The root [MIT license](LICENSE) applies to otherwise unmarked project files. Files with Apache-2.0 or GPL-3.0 notices, generated verifiers, vendored code, fonts, and dependencies retain their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution and upstream provenance.

Hylsia is an independent project. Robinhood Chain and its logo are trademarks of their owner; naming the network does not imply endorsement.
