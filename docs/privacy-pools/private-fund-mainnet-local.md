# Private Fund mainnet service without Vercel

**Temporarily disabled at the owner's request, 25 November 2026.**
`config/features.json` currently sets `privateFund` to `false`.
`npm run private-fund:mainnet` now refuses startup before reading a packaged release
or signer. The instructions and service observations below are retained for a future
explicit reactivation; they are not the current running status. Changing source does
not update previously deployed clients or stop an already running old package.
The disable check found no listener on local port 4317. No deployment, transaction,
key deletion or rotation was performed. See [current feature status](private-fund.md).

The contracts are already deployed on Ethereum mainnet. The previous activation ran the verified dashboard and a dedicated USDC relayer on this computer; it did not publish a new public website or change the existing production deployment.

- Pool: `0x02845158aef237047B741af64178494fe2757fFA` (Ethereum USDC).
- Dedicated gas wallet: `0x4Ba481345707fF70FEE3e2D873381b8dCE916055`.
- Local dashboard: <http://127.0.0.1:4317/pools/private-fund?environment=ethereum-mainnet&asset=usdc>.
- Relayer quote: `http://127.0.0.1:4317/api/trpc/privacy.relayer.quote` with `x-hylsia-asset: usdc`.
- Quoted policy: 50 bps (0.5%), minimum 1 USDC; the user reviews the applicable fee before submitting.

After explicit reactivation and a matching rebuild/package, the loopback command is:

```sh
npm run private-fund:mainnet
```

The runner verifies every packaged file, checks the dedicated signer against its public metadata, binds only to `127.0.0.1`, and leaves automatic ASP publication off. It does not load the project `.env`, deployment key or owner signer into the relayer process. The dedicated service key remains in an ignored local file with mode `0600`; preserve it to retain control of the gas wallet. The local service is not a durable public hosting deployment.

The runner uses `output/private-fund-release-v15`, including the USDC/USDT picker, per-asset network-status cache, single-column layout, source-wallet relayer checks, cover preflight before deposit and relayer-bound receipt verification. Its health response identifies the loaded release. USDC uses its existing deployed pool. USDT opens a pending-pool view; no USDT deposit or funding is available until its own pool has been deployed and registered. Keep the terminal process running while using the dashboard. Restart with the command above after closing it or restarting the computer.

The normal development server at `localhost:3000` now reads the ignored `.env.local` overrides below. Restart `npm run dev` after changing this file. The existing dedicated relayer is loaded automatically, and the browser's default `This site` choice requests its quote without manually adding a URL:

```dotenv
PRIVACY_RPC_URL_1=https://rpc.mevblocker.io
VITE_PRIVACY_RPC_URL_1=https://rpc.mevblocker.io
PRIVACY_RELAYER_PRIVATE_KEY_1_USDC_FILE=.secrets/private-fund/ethereum-usdc-relayer.key
PRIVACY_RELAYER_MIN_FEE_WEI_1_USDC=1000000
PRIVACY_ASP_AUTO_PUBLISH_SECONDS=0
```

This references the already provisioned USDC relayer file; it does not create a wallet, send funds or auto-submit a withdrawal. The key file stays on the server. The source registry also defaults Ethereum reads to the public historical-log endpoint, so a fresh build no longer depends on an environment override to avoid PublicNode's archive restriction. A browser RPC override, if explicitly chosen in Connection settings, still takes precedence.

The public website does not inherit local `.env.local` settings. Its host needs `PRIVACY_RPC_URL_1` and the server-only secret `PRIVACY_RELAYER_PRIVATE_KEY_1_USDC` (the same dedicated service signer) configured in its own secret store. Build the frontend with `VITE_PRIVACY_RPC_URL_1` and deploy the matching client/API package. Do not upload the local key file or the project `.env`.

The service's browser vault belongs to the `http://127.0.0.1:4317` origin. A vault saved at `http://localhost:3000` does not automatically appear here. Restore its encrypted backup if you want to reuse that vault; changing the dashboard origin does not move funds or erase the other origin's vault.

Read-only service checks:

```sh
curl --fail http://127.0.0.1:4317/health/live
curl --fail -H 'x-hylsia-asset: usdc' http://127.0.0.1:4317/api/trpc/privacy.relayer.quote
curl --fail -H 'x-hylsia-asset: usdc' http://127.0.0.1:4317/api/trpc/privacy.asp.status
```

A healthy empty pool has a usable relayer quote and a successful ASP status read, but still has no eligible members or published root. The ASP response's `publishBlock: no_key` describes automatic server signing; wallet publication remains available only when `screening.walletPublishable` is true and an actual root update is due. Do not add the owner key to the relayer runtime to remove that label.

The service was restored on client date 2026-11-25: all five dashboard/API checks passed, the existing relayer quote was available, and ASP history reads returned no unavailable pools. The pool was still empty and no root update was due. No deposit, root publication, gas topup or Polymarket funding transaction was sent. See [restoration observations](../security/private-fund-mainnet-service-restored-2026-11-25.json).

## Publishing an eligible ASP root

On `localhost:3000`, the ASP publisher panel now remains visible when a deposit wallet is connected. It shows the exact authorized publisher address, eligible and waiting deposit counts, and whether wallet approval is due. Only the matching publisher can enable **Publish eligibility root**. A non-publisher, paused policy, pending operation or snapshot with no root update keeps it disabled.

For the Ethereum USDC pool, the publisher observed on 29 November 2026 was `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF`. Use the current **Required publisher account** shown by the app, since the owner can rotate that role. In **Withdrawal readiness → Publish the eligibility update**, click **Choose publisher account** and select that account in the wallet, or switch manually in the extension. Keep ETH for gas on Ethereum. Click **Publish eligibility root** and approve the separate transaction in the wallet. The vault seed and notes remain open across the account change; after confirmation, sync and review the positive-value notes before withdrawing. The publication action syncs complete public history, retrieves a fresh screening snapshot, independently rebuilds its root, checks the current on-chain publisher, simulates the exact call, and then asks the wallet to approve. The transaction calls `updateASPRoot` on the existing USDC pool with zero ETH value; ETH is used for gas. Confirm its details in the wallet. The owner/publisher secret remains outside the runtime.

At the 2026-11-25 09:44 UTC+08:00 check, one deposit was eligible, none were waiting, `rootDue` and `walletPublishable` were true, and the current on-chain ASP root was still zero. A separate unsigned preflight verified the chain, registered pool and publisher, complete history/root recipe, gas funding and pending nonce, and successfully simulated publication. No transaction was signed or broadcast by that preflight. Its public transaction details are in `output/private-fund-asp-publication-preflight-2026-11-25.json`; refresh all checks before signing instead of submitting an old snapshot blindly.

Publishing a root does not create other cover deposits. A pool containing only this user's eligible deposit still cannot provide the cover required by Private Fund.

The user subsequently confirmed publication in its publisher wallet. Ethereum receipt `0xf679c71fe6bb6471be88656151aa5c53c54897ef01dd0df22162ddc3108400d0` succeeded in block `26489028`; the service now reports a verified current ASP root, one eligible deposit and `rootDue: false`. The agent verified the publisher, pool, function, zero ETH transfer value, root event and receipt through read-only RPC. No agent signed or broadcast this transaction. See [confirmed publication](../security/private-fund-asp-publication-2026-11-25.json).

Actual gas was **0.00015171088976472 ETH**, above the **0.000008964516108348 ETH** preflight maximum estimate. The wallet-confirmed transaction used a higher effective gas price than that preflight; the estimate was not enforced as the wallet's fee cap. Use the confirmed receipt for accounting.

## Approved gas funding

The user explicitly approved a total maximum of **0.001 ETH** for relayer gas funding and eligible ASP publication. Two funding transfers were confirmed; the second followed a gas-price increase that made the initial reserve insufficient:

- [Ethereum transaction](https://eth.blockscout.com/tx/0xb65048bc5283b9a8f06f9035b78f1640d6c994d2c541b2130f14f9d058f6047a).
- [Budget-capped topup](https://eth.blockscout.com/tx/0x3a8fc96f5225f2ffdf3acb9799ea67b0fd20bede1aa332f34b9b6da07862dddd).
- Total moved to the relayer: **0.0009 ETH** (0.0007 + 0.0002).
- Combined network fees: **0.00001201398723 ETH**.
- Total counted against the approved limit: **0.00091201398723 ETH**.
- Remaining approved limit after those two topups: **0.00008798601277 ETH**.

The 0.0009 ETH is gas-wallet funding, not a fee burned or a deposit into the privacy pool. No user deposit or Polymarket funding was sent. Private durable attempt records store each exact signed transaction and prevent a duplicate funding transfer on a retry. Public accounting is in `docs/security/private-fund-mainnet-gas-funding-2026-11-24.json` and `docs/security/private-fund-mainnet-gas-topup-2026-11-24.json`.

After the user's later ASP publication, total observed activation spending is **0.00106372487699472 ETH**. This exceeds the original **0.001 ETH** limit by **0.00006372487699472 ETH**; no budget remains under that original limit. The higher publication fee was confirmed by the user in its wallet. No further agent transaction was sent. The publication report contains the updated budget accounting; retain the earlier topup reports as historical snapshots.

## Remaining conditions for private funding

At activation, the USDC pool has **zero state leaves and no published ASP root**. Private funding cannot proceed until there are real deposits, the notes meet the policy’s inclusion conditions, the authorized publisher posts their verified eligibility set, and other eligible deposits provide cover. Funding a relayer does not create anonymity-set participants. Operator-owned duplicate notes must not be presented as independent cover.

The pool policy requires 12 confirmations and a one-hour inclusion delay. ASP status also requires working RPC history reads. The local frontend and backend use `https://rpc.mevblocker.io`, which passed the full deployed USDC pool/verifier and eligibility-history checks. The original PublicNode endpoint requires a personal token for these historical log requests. An unavailable status must remain unavailable; it must not be replaced by an invented eligibility root. Current service observations are recorded in `docs/security/private-fund-mainnet-local-service-2026-11-24.json`.

The existing owner-wallet publication controls remain available. Any further operation performed by this agent under the approval must account for the already-used gas budget and stay within the remaining maximum. No contract upgrade, publisher-role change, new proving key or independent audit was performed.

See [Private Fund implementation and privacy limits](private-fund.md) for source-link privacy, bridge attribution limits, encrypted plans and receipt recovery.
