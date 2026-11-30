# Aztec and Polymarket funding

> Archived experiment: the user subsequently selected Hylsia’s own Circom/Groth16 Privacy Pools for Private Fund. The current page uses EVM wallets and the existing Hylsia vault. See [current Private Fund implementation](private-fund.md). The scope and limitations below describe the earlier Aztec work.

As updated on 24 November 2026, Private Fund has its own Aztec Wallet SDK connection area, outside the existing Hylsia wallet and vault providers. It discovers compatible Aztec wallets, establishes an encrypted channel, checks the selected chain/rollup version, and requests account access after explicit verification. **Aztec funding transfers remain disabled:** the repository contains no approved Hylsia Aztec token portal or exit relayer. A wallet connection is not evidence that the full route can settle. See [Private Fund](private-fund.md) for the implemented scope and tests. Other Hylsia pages retain their existing Privacy Pools flow.

The repository now includes an undeployed, unaudited Hylsia ERC20 portal and an unsigned L1 claim planner, with a local acceptance against actual Aztec v6 Outbox bytecode. The epoch root in that acceptance is synthetic; it is not an Aztec proof or Polymarket credit. See [settlement implementation](aztec-settlement.md). L2 contracts, wallet transactions, fee payment and relay operation remain unfinished.

## What would be private

The intended protection is the link between the original funding wallet and a later withdrawal to a destination. That protection depends on the chosen privacy protocol, its anonymity set, fee route, amounts, timing and wallet reuse. It does not hide subsequent balances or trading on a public destination chain. Polymarket credits pUSD on Polygon; an Aztec funding layer would not turn that Polygon wallet or its trades into private Aztec state.

Aztec Alpha is a live mainnet connected to Ethereum, currently in the Tierra/v6 release line. Its official documentation describes it as early software with expected bugs and recommends iterating on testnet before real-value deployment. Its mainnet existence does not establish that a Hylsia-to-Polymarket integration exists or has been verified.

## Candidate architecture, not an enabled route

One possible route inferred from the documented bridge mechanisms is:

`Ethereum asset → an audited Aztec token portal → private Aztec balance → proven exit to Ethereum → Polymarket bridge recipient → pUSD on Polygon`

Each arrow needs its own verified implementation. Depositing into a portal requires the portal's method and claim data; transferring tokens to an arbitrary portal address is not equivalent. A Hylsia pool withdrawal cannot be renamed an Aztec deposit. An Aztec private exit also needs an epoch proof and a valid Ethereum claim, not merely an EVM transfer.

Before this can be enabled in Hylsia:

1. Choose the exact mainnet token portal, L2 token, rollup version and deployed bytecode, and verify their provenance and withdrawal behavior. Use audited integrations rather than tutorial test portals or the Fee Juice portal. Fee Juice is a one-way fee asset and is not the user's spendable source token.
2. The matching Aztec Wallet SDK connection is implemented; transaction capabilities, asset registration and proving for the selected bridge still need implementation. Keep private state and claim secrets on the user's device or in the user's wallet. Ethereum and Aztec accounts are not interchangeable.
3. Implement sponsored fees or a fee-payment contract and a separately operated L1 claim relayer, with user-reviewed destinations and amounts. Requiring the original Ethereum wallet to claim the exit would publicly link that wallet to the destination.
4. Bind the exit to the generated Polymarket bridge recipient, support recovery after reload, handle upgrade/version changes and separately track the L2 exit, Ethereum claim and destination credit. A bridge deposit address or quote alone is not evidence that this multi-stage route can settle.
5. Validate the full integration with real proofs and recovery tests, review the added contracts and client flow independently, then perform a specifically authorized small-value mainnet transfer. Do not enable a production funding button against unverified or invented contract addresses.

The current Hylsia relayer template is [private-fund-relayer.env.example](../../config/private-fund-relayer.env.example). It configures Hylsia pool withdrawal relayers; it does not configure an Aztec wallet, portal or proving system.

Official references: [Aztec Alpha](https://docs.aztec.network/participate/alpha), [networks and deployed protocol addresses](https://docs.aztec.network/networks), [Ethereum/Aztec bridging](https://docs.aztec.network/participate/basics/bridging), [Aztec wallet integration](https://docs.aztec.network/developers/docs/tutorials/js_tutorials/webapp/wallet-sdk), [Polymarket bridge deposits](https://docs.polymarket.com/trading/bridge/deposit).
