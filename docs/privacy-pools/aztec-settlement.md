# Aztec v6 settlement implementation

> Archived experiment: the user subsequently selected Hylsia’s own Circom/Groth16 Privacy Pools for Private Fund. The current page uses EVM wallets and the existing Hylsia vault. See [current Private Fund implementation](private-fund.md). The scope and limitations below describe the earlier Aztec work.

This work implements the **Ethereum side** of a future Private Fund route. Funding remains disabled. No Hylsia Aztec portal or L2 token/bridge has been deployed or approved, no signing service has been activated, and there is no real Aztec-to-Polymarket transfer result.

## Portal

[`HylsiaAztecTokenPortal.sol`](../../contracts/src/aztec/HylsiaAztecTokenPortal.sol) implements Aztec v6 private-mint and withdrawal messages. Its token, rollup, Inbox, Outbox and rollup version are fixed at deployment. An explicit initializer may pair the L2 bridge once; successful pairing clears the initializer address. Deposits and withdrawals reject before pairing. No owner, proxy, upgrade, pause, sweep, arbitrary call or admin withdrawal exists.

The separate pairing step resolves the deployment dependency: deploy this portal, deploy the matching L2 bridge with this portal address, verify its token/configuration and class, then initialize the portal with that bridge. The L2 token must not retain an administrator able to mint unbacked tokens, grant extra minters or upgrade the token/bridge to bypass collateral accounting. Verify the one-time lock and deployed bytecode before accepting any deposits. An initializer choosing an incorrect bridge can make the deployment unsafe or unusable; the initialization is not itself a security review.

Private deposits lock the exact ERC20 amount and publish `mint_to_private(uint256)` with a claim-secret hash. The claim secret must remain in the user's wallet; the portal sees its hash. Withdrawals consume the v6 Outbox message, then transfer the exact amount directly to the message's recipient. Token failures and fee-on-transfer behavior revert the whole transaction, including message consumption. Both methods prevent token callback reentrancy. USDC issuer restrictions and Aztec rollup liveness remain external dependencies.

The app's claim planner uses `caller_on_l1=0` and `withCaller=false`. Anyone can submit that already-authorized claim, including an alternative relayer, while the message still binds the exact recipient and amount. The submitting wallet pays Ethereum gas and receives no user tokens. This does **not** implement an Aztec fee sponsor or Ethereum relayer service.

The upstream [`TokenPortal` test fixture at v6.0.0](https://github.com/AztecProtocol/aztec-packages/blob/v6.0.0/l1-contracts/test/portals/TokenPortal.sol) exposes a repeatable, unrestricted `initialize`. It must not be deployed unchanged for public deposits. The supported Hylsia adapter requires `initializer()==address(0)` as well as the expected bytecode and contract relationships. Other production portals require separate reviewed adapters.

## Public readiness

`aztec.settlement.readiness` returns both networks' status without account, recipient or network input. A 15-second shared cache limits RPC traffic. The Private Fund page displays the selected network's settlement status; switching wallets does not change the request or send account data. RPC URLs and raw errors are never returned.

`verified` means the **L1 portal identity and configuration checks** passed. It does not mean its code was audited, the L2 bridge was validated, wallet transaction permissions exist, fees are sponsored, or Polymarket funding works. The API and UI keep `transfersEnabled:false` in every state.

## Configuration

[`config/aztec-settlement.json`](../../config/aztec-settlement.json) starts with no routes. Set `AZTEC_SETTLEMENT_ROUTES_FILE` to a reviewed public JSON manifest on the server/operator machine, or set `AZTEC_SETTLEMENT_ROUTES_JSON` to the manifest JSON for a serverless host. Configure exactly one. See the [separate environment template](../../config/aztec-settlement.env.example). Its schema is `aztecSettlementManifestSchema` in `shared/aztec/settlement.ts`:

| Field | Meaning |
| --- | --- |
| `version`, `routes` | Manifest version `1`; at most one route per network |
| `id`, `network`, `adapter` | Unique route ID, `mainnet`/`testnet`, `hylsia-aztec-token-portal-v1` |
| `l1ChainId`, `rollupVersion` | Must match the fixed Aztec v6 network pins |
| `portal`, `portalCodeHash` | Reviewed deployment and Keccak-256 of its exact deployed runtime bytecode |
| `rollup`, `outbox`, `outboxCodeHash` | Official network deployment addresses and exact Outbox runtime hash |
| `l2Bridge` | Nonzero field-sized bridge address paired with that portal |
| `token`, `tokenDecimals` | Circle USDC for that network, decimals `6` |
| `maxAmountBaseUnits` | Explicit positive per-claim limit below `2^128` |

Only `AZTEC_SETTLEMENT_L1_RPC_1` and `AZTEC_SETTLEMENT_L1_RPC_11155111` configure RPC endpoints. Production endpoints require HTTPS without URL user/password credentials. These values remain server-side. There is no fallback to `PRIVACY_*` settings and no signer setting in this implementation. The manifest accepts no RPC URL or private key. The default release package does not contain the operator's manifest or RPC settings.

Read-only checks:

```sh
npm run private-fund:aztec:preflight
npm run private-fund:aztec:preflight -- --claim public-exit.json --gas-payer 0xPUBLIC_ADDRESS --output /tmp/unsigned-claim.json
```

The claim JSON contains only `routeId`, `recipient`, `amountBaseUnits`, `epoch`, `numCheckpointsInEpoch`, `leafIndex`, and `siblingPath`. Decimal integers use strings; checkpoint count is an integer from 1 to 32; sibling nodes are 32-byte hex strings. Do not put a claim secret, note, seed, source account, private key or arbitrary calldata in this file. Unknown fields are refused. Use actual membership data from the matching Aztec node, after the epoch proof is verified on Ethereum.

The planner checks a fresh chain ID; takes a block-consistent snapshot of code hashes, token/bridge/rollup/Outbox relationships, initializer lock and token decimals; computes the message using Aztec's truncated SHA-256 encoding; checks the exact partial-epoch root and stable consumed-leaf ID; then simulates the withdrawal and estimates gas. Unknown, pending, consumed and invalid claims are refused. Output is an **unsigned** zero-ETH-value transaction to the configured portal. It never signs or broadcasts, never creates a Polymarket bridge address, and never asserts that its recipient belongs to a particular Polymarket account. Before a future relayer broadcasts, it must re-run these checks and verify the user's bridge destination and terms.

The one-time recipient binding means an exit to a Polymarket bridge address cannot later be redirected to another address if bridge availability or fees change. Recovery and long-lived quote/bridge behavior need explicit validation before this route is offered to users.

## Validation and limits

```sh
forge test --root contracts --match-contract HylsiaAztecTokenPortalTest -vv
npx vitest run server/privacy/aztecSettlement.test.ts
npm run private-fund:aztec:e2e
```

The acceptance script launches only its own loopback Anvil, deploys the new portal and the **official Aztec v6 Outbox bytecode**, locks a fixture ERC20 deposit, and claims directly into a separate recipient using a gas-paying wallet. It checks exact amounts, no relayer token custody, wrong amount/recipient rejection, checkpoint-specific availability, cross-partial-root replay protection and the initialization lock.

The Inbox and Rollup are fixtures, and epoch roots are synthetic. No Aztec proof is generated or verified in this acceptance, and no Polymarket API or destination credit is involved. The public configuration loader refuses local chain routes; the acceptance calls the injected core verifier directly. This is not an independent audit, real-extension test, Testnet transfer or mainnet readiness evidence.

Next: paired Noir contracts and deployment, scoped wallet transactions/private-balance access, fee payment, durable client recovery, dedicated claim-relayer operation, Polymarket destination validation, and an actual proof-backed Testnet rehearsal before live validation.

Primary references: [Aztec networks](https://docs.aztec.network/networks), [v6 cross-chain message encoding](https://docs.aztec.network/developers/docs/aztec-nr/framework-description/ethereum_aztec_messaging), [Circle USDC contracts](https://developers.circle.com/stablecoins/usdc-contract-addresses), [Polymarket deposit route](https://docs.polymarket.com/trading/bridge/deposit).
