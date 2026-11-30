# Mainnet stablecoin pools

The application supports separate immutable ERC-20 pools alongside the existing native ETH pools. Each pool holds exactly one issuer token. Select a network and asset in the header; changing either locks the current vault and reloads the corresponding application profile. Networks and token balances are never combined into one anonymity set.

| Network | Asset | Privacy pool | Deployment transaction |
| --- | --- | --- | --- |
| Robinhood Chain (4663) | USDG | `0x02845158aef237047B741af64178494fe2757fFA` | [Receipt](https://robinhoodchain.blockscout.com/tx/0xb43a0ad53f62cac7da680c64703bf36f8f9e0de3a5bc656af5296ca194df2309) |
| Ethereum (1) | USDC | `0x02845158aef237047B741af64178494fe2757fFA` | [Receipt](https://eth.blockscout.com/tx/0x4785aabfe24ebd264445e26e36fa5327c9968e8b82144131429d2a1839ccd214) |
| Ethereum (1) | USDG | `0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83` | [Receipt](https://eth.blockscout.com/tx/0x4a0c783566816a4d92774d401a1d0f5aeb530e58b2d8f5c011a829863b5af16f) |

The same address on two networks is intentional: the deployer used the same nonce. The token, chain, SCOPE and release identity distinguish them. Native ETH pools retain their original addresses and artifacts.

On **24 November 2026 (UTC+08:00)**, source publication completed on Sourcify for
[Ethereum USDC](https://repo.sourcify.dev/1/0x02845158aef237047B741af64178494fe2757fFA),
[Ethereum USDG](https://repo.sourcify.dev/1/0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83), and
[Robinhood USDG](https://repo.sourcify.dev/4663/0x02845158aef237047B741af64178494fe2757fFA).
All three report `runtimeMatch: exact_match`; their creation results are `match`, not `exact_match`.
The [publication evidence](../security/erc20-public-source-verification.json) records the actual results and submission
identifiers. This source verification does not establish an independent audit or change the single-operator setup.

## Issuer tokens and amounts

- Robinhood USDG: `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, confirmed by [Robinhood](https://docs.robinhood.com/chain/contracts/) and [Paxos](https://docs.paxos.com/guides/stablecoin/usdg/mainnet).
- Ethereum USDG: `0xe343167631d89B6Ffc58B88d6b7fB0228795491D`, confirmed by Paxos.
- Ethereum USDC: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, confirmed by [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses).

All three tokens were checked onchain for deployed code, symbol and **6 decimals**. No native USDC Robinhood pool is offered: Circle's current issuer registry does not list one. Selecting USDC from Robinhood explicitly opens the available Ethereum profile; wallet switching remains a separate approval.

Deposits request a finite ERC-20 approval for exactly the entered amount, followed by `deposit(value, precommitment, recoveryNonce)` with no native transaction value. Existing sufficient allowance avoids another approval. ETH is still needed on the selected network for gas. Withdrawals, public exits, change notes and any relayer fees use the selected token's base units. Inputs with more than six decimal places are rejected. The standard stablecoin amounts are 10, 50, 100, 500 and 1,000.

## Trust and issuer controls

These pools reuse the existing final v2 Groth16 relations and verifier contracts. The circuits conserve unsigned 128-bit integer values and do not encode ETH or a decimal scale. SCOPE binds each note to the pool address, chain ID and immutable token address. Protocol `hylsia-pp-v2-erc20` separates stablecoin keys, encrypted backups and device storage from native ETH and development profiles. Importing a backup does not bridge funds.

This is a **single-operator trusted setup, without an independent audit**. Runtime/source verification is not an audit. The pool itself cannot be upgraded; its owner cannot move user funds or pause exits. However, the external token issuer may freeze addresses, pause transfers or upgrade its token. Those controls can prevent both private withdrawals and public exits. The contract rejects non-exact token transfers, including sender/recipient transfer taxes; a future incompatible token upgrade may cause operations to revert.

ASP publication remains wallet-approved by the pool's publisher. Private withdrawals require confirmation, the configured inclusion delay and an eligible published root. The public exit needs no ASP approval but reveals the deposit relationship. The deployed pools start empty; no user's token funds were deposited during deployment or acceptance testing.

## Release and operations

The exact compiler/source publication payloads are retained in `contracts/verification/erc20/`, with constructor,
library, release and transaction bindings in its manifest. Use `npm run zk:v2:source:erc20 -- --status` to reconcile
Sourcify results; the separate `docs/security/erc20-public-source-verification.json` report records actual results.
See [source publication and independent ceremony](independent-ceremony.md). Successful source verification does not
change these deployments' single-operator trust model or establish an audit.

Actual receipt records are in `contracts/deployments/erc20/`; `config/erc20-deployments.json` and the separate application pins in `config/erc20-application-releases.json` activate only exact deployed releases. Final artifacts are staged under `client/public/zk-v2-erc20/<releaseId>/`. Each package remains under `releases/*-mainnet-*-v2-2026-11-23` with its immutable identity, original plan and broadcast marker.

The keyless deployment simulator is `npm run zk:v2:deploy:erc20 -- --release <directory> --network <mainnet>`. `--broadcast` requires exact owner authorization plus token/final-key acceptance evidence, checks the canonical issuer and existing verifiers/libraries, estimates constructor gas, enforces the configured ETH budget, and checks pending nonce and balance before reading a signer. It creates one pool with zero transaction value. A durable transaction hash is recorded before its one send. Any existing attempt requires `--reconcile`; never delete the marker or retry a broadcast. Reconciliation checks canonical receipt, transaction data and nonce, all constructor getters, exact compiled pool runtime and immutable values before recording the pool.

The request header `x-hylsia-asset` selects a finite public asset profile. AsyncLocalStorage isolates concurrent requests; API responses vary on this header. Every public request still covers the full selected asset's public pool set and never names a private note. Server caches include the chain and pool address. The shared RPC is reused, while the app's token balance comes from the selected token's `balanceOf`.

Native service keys are never implicitly reused for a stablecoin pool. If separately configuring a server operator, use explicit asset suffixes such as `PRIVACY_ASP_POSTMAN_PRIVATE_KEY_4663_USDG`, `PRIVACY_RELAYER_PRIVATE_KEY_1_USDC` and `PRIVACY_RELAYER_MIN_FEE_WEI_1_USDC`. Despite that legacy variable name, the minimum fee is in the selected token's integer base units. The deployed configuration uses wallet publication and self-paid withdrawals; no stablecoin server signer was enabled.

## Acceptance evidence

The reports `docs/security/*-mainnet-*-v2-2026-11-23-acceptance.json` bind the exact release, artifact manifest, source hash, proof fixtures and raw Forge results. Acceptance includes 19 token-accounting tests, six real final-key contract tests per token fixture, nine real Groth16 proofs and 46 rejected public-input mutations per fixture, authenticated backup recovery, and three fork tests against the actual issuer proxies. Fork tests use local test funds and mock proof verifiers; the separate final-key suite uses real Groth16 verifiers. None of these tests broadcasts to mainnet. The raw result is `docs/security/erc20-contract-acceptance-output.json`.

Official ETH, Robinhood, USDG and USDC logo assets are stored locally. Asset provenance and checksums are recorded in `client/public/crypto-icons/assets-provenance.json`.
