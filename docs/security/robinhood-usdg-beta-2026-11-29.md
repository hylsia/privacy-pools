# Robinhood USDG deposit beta — 29 November 2026 (WITA)

At the owner's request, application deposits were enabled for the registered
Robinhood Chain USDG pool. Contracts and proving keys were not changed or
redeployed. These changes are in the workspace; hosting was not updated.

## Scope and limits

| Setting | Value |
| --- | --- |
| Network | Robinhood Chain mainnet, 4663 |
| Pool | 0x02845158aef237047B741af64178494fe2757fFA |
| Issuer USDG token | 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168 |
| Protocol | hylsia-pp-v2-erc20 |
| Application deposit maximum | 100 USDG |
| Pool token balance soft cap | 1,000 USDG |
| Amount input | Positive, up to six decimals, subject to minimum and balance |
| Shortcuts | 50 / 100 USDG; Max follows wallet balance and remaining capacity |
| Gas | ETH on Robinhood Chain |

Separate configuration: [robinhood-usdg-beta.json](../../config/robinhood-usdg-beta.json).
Ethereum USDC limits remain separate. Chain, pool, token and protocol identity
are checked before enabling beta status. Other public pools and v1 retain
maintenance status. This is an application soft cap: direct contract calls or
concurrent deposits can exceed it.

The inputless `privacy.deposit.capacities` API always reads both fixed beta pools.
Its response contains successful capacities and per-pool unavailable entries.
The asset header does not select scope. The client selects a row locally and
validates identity, configuration and derived capacity fields. Incorrect,
duplicate, missing or stale rows never authorize a deposit. The legacy
`privacy.deposit.capacity` endpoint remains Ethereum USDC compatible.

The primary check reads pool balance at one fresh block through the client's RPC,
before approval and again before deposit. The API is only a scheduled comparison;
it receives no amount, note, wallet or request triggered by a deposit action.
Backup, balance, gas, network, active-pool and screening-readiness guards remain.
Contract identity reads are batched to reduce cold-start RPC round trips; chain,
code, SCOPE, protocol and ASSET checks remain unchanged.

## Acceptance evidence

`npm run robinhood:deposit:e2e` runs production Chromium and a fresh Anvil chain
4663 without public RPC access. Libraries occupy canonical local addresses;
the native verifiers actually used by the USDG deployment match recorded code
hashes. The pool is created at its canonical address using the public deployer's
nonce, impersonated **only on Anvil**. Pool runtime and SCOPE match the mainnet
record. The token is a six-decimal USDG fixture, not the mainnet issuer code.

Successful acceptance steps:

1. The browser creates a vault, exports an encrypted backup and verifies it.
2. A simulated wallet connects; amount input and capacity use USDG. The maintenance
   banner disappears, the pool is Open and the deposit button is enabled.
3. Clicking Deposit sends one exact 50 USDG approval and one 50 USDG deposit,
   confirmed on Anvil. No user extension signature is used.
4. Restore the encrypted seed and add two more local deposits. Amounts over
   100 USDG are refused; actual capacity code measures the pool balance.
5. Screening refuses notes before the delay, then admits three after local time
   advances 3,601 seconds and confirmations are satisfied.
6. The local publisher posts the recipe/root; membership verifies. Withdrawal
   proofs use final USDG artifacts with matching manifest/file hashes.
7. Withdrawal pays 50 USDG to a fresh Stealth address. Receipt/token transfers
   verify; a local announcement is posted and discovered by the recipient scanner.
8. Recovery marks the original note spent and excludes it from spendable balance.
   Every external connection is blocked throughout the E2E.

The browser offsets block numbers so the Anvil deployment appears at the public
registry's pinned deployment block; transactions, state, logs and proofs still
come from the local EVM. Ethereum intentionally points at chain 4663 in this
fixture to prove its failure cannot block USDG. Local screenshots:
`/tmp/hylsia-usdg-deposit-ready.png` and `/tmp/hylsia-usdg-deposit-confirmed.png`.

Public mainnet reads without a signer: USDG capacity succeeded at block
**125496602**, pool balance **0**, maximum **100000000** base units. The cold
read took about **2,070 ms** after batching. The official RPC accepted fresh
balance reads; it was not replaced with dRPC, whose free plan refused log ranges
over 100 blocks in this probe. These are observations, not uptime guarantees.
[Robinhood documentation](https://docs.robinhood.com/chain/connecting/) recommends
a production provider and archive endpoint for historical reads.

## Trial and rollout

1. Run the latest matching client/API build. Restart an old local dev server if
   needed; open `/pools/vault?environment=robinhood-mainnet&asset=usdg`.
2. Select Deposit, create/restore the matching USDG vault and verify its backup.
3. Connect a wallet holding USDG and ETH gas on Robinhood Chain. Enter an amount
   within the limits, approve exactly the requested allowance and confirm deposit.
4. Before private withdrawal, wait for confirmations, the **one-hour inclusion
   delay** and an ASP root including the note. The publisher approves with its
   authorized wallet; depositors do not need that role.
5. In Withdraw, select a note, enable a Stealth destination, paste a Robinhood USDG
   receive link, prepare a fresh address, review and confirm. The recipient scans
   after finalization/announcement according to the Stealth flow.

Deploy **API before client**, then reload old tabs. The new client stops with a
capacity-unavailable message if the new API is missing. No real-money USDG mainnet
transaction or hosting deployment was performed during this work.

## Final checks

- All 1,153 default tests passed; eight opt-in tests were skipped.
- Browser and real-proof USDG acceptance passed separately, including a confirmed
  Deposit click. Shared-wallet navigation/reload acceptance also passed.
- Application/script TypeScript, production build, diff checks and 17 tracked
  protocol artifact hashes passed.
- The combined mainnet capacity API returned in 1,302 ms without unavailable
  entries: Ethereum USDC balance 4 USDC at block 26518459; Robinhood USDG balance
  zero at block 125499073.
- The existing dev server at localhost:3000 returned HTTP 200 for the new capacity
  API. Robinhood network status reported `available=true` and
  `appDeposits={state:beta, allowed:true}`; ASP reported `walletPublishable=true`
  and `policyVersion=1`, without unavailable entries.

Those reads did not submit transactions. ASP publication after a real deposit
still requires the authorized publisher wallet's action.
