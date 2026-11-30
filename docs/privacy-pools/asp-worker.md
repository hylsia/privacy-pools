# Dedicated Ethereum USDC ASP worker

Prepared on **27 November 2026 (WITA)**. This is an opt-in worker for the existing chain-1 USDC pool, not a new pool or permissionless screening policy. The source is ready for owner review; mainnet automation is **not active** until the owner completes the role change, gas funding and worker deployment below. No operator private key was created/read, and no transaction was signed or broadcast during preparation. Key-file tests use disposable fixture keys only.

## Scope and roles

| Item | Value |
| --- | --- |
| Pool | `0x02845158aef237047B741af64178494fe2757fFA` |
| Dedicated publisher supplied by owner | `0xbfda403d07e5B68d5b0fC0e3518D5BA8ACEA7221` |
| Recorded owner / original publisher | `0x5636835544d9D49f43dfDA695a51dcB398dDE6cF` |
| Default check interval | 60 seconds, independent of visitors, note selection and deposit/withdraw clicks |
| Source policy | [asp-worker.json](../../config/asp-worker.json) |
| Read-only preparation | [unsigned transaction and inspection](../security/asp-publisher-rotation-2026-11-27.json) |

At block **26,501,310**, the live owner and publisher were still the original account. The new publisher held **0 wei**. An `eth_call` simulation of `setASPPostman(newPublisher)` from the owner passed. This is a dated snapshot, not a reservation, current balance guarantee or a signed transaction. The report contains the exact chain, sender, pool, zero ETH value and calldata. Re-run preparation immediately before signing.

The worker requires a publisher separate from the current owner, the recorded original owner/deployer, and any configured relayer. Mainnet server publication also rechecks this separation before signing; an owner key is no longer accepted as an automatic ASP service signer. Manual publication by the live authorized publisher remains possible in the dashboard when automation is unavailable. Ownership and pool funds are not transferred by `setASPPostman`.

## What changes in the app

**My vault → Withdrawal readiness** is visible to everyone. It explains confirmations → screening → publication → ready to withdraw. Once a vault is unlocked, each positive-value unspent note gets progress calculated locally from the pool history, public block heights and existing screening copies. Only an included note under a verified root, with enough confirmations and complete local history, is labelled ready. Excluded, announced-removal, unverified and unknown states never become ready because of worker health. Existing proof, recipient, gas, relayer, privacy and issuer conditions still apply.

When an update is due, **Publish the eligibility update** is visible to everyone and shows the live publisher account, connected account, published member count and pending additions. **Choose publisher account** explicitly opens the connected extension's account permissions; if the extension does not support it, select the account manually in the extension. The unlocked vault remains open across this account change. Only the live `aspPostman` account can enable **Publish eligibility root**. Publication still requires its own wallet approval, sufficient ETH gas and no pending publisher nonce; choosing an account does not submit a transaction. A healthy automatic publisher disables manual publication. The header says **Update pending** while an older published root still omits eligible deposits; an old root is not proof that every current note is included.

A configured, fresh worker health response drives the public publication status and the API's readiness health. Starting, stopped, stale, unfunded, policy-error and failed workers are not advertised as healthy. A worker heartbeat is advisory operator telemetry: it is not cryptographic proof of note inclusion or a replacement for on-chain root verification.

## Build and read-only commands

```sh
npm run build
npm run asp:worker:check
npm run asp:worker:prepare
```

The build includes `dist/asp-worker.mjs` and does not run it. The source commands use the checked-in public configuration and optional `ASP_WORKER_RPC_URL`; they never load the project `.env`, read an ASP key or sign. Production bundles can use `node dist/asp-worker.mjs --check` or `--prepare`. To save another public report without overwriting a previous one:

```sh
npm run asp:worker:prepare -- --out /tmp/asp-rotation-reviewed.json
```

Inspection pins the pool runtime code hash, token and scope at one fresh block. Preparation simulates only the owner role-change call; it does not send it. A `null` unsigned transaction means the dedicated address is already appointed.

## Activation by the owner

1. Verify control of the exact dedicated address, its operational custody/backup and chain-1 gas funding. Keep only the intended operating funds in this service wallet. Do not paste or upload its private key into chat, the frontend or the web API.
2. Review the freshly generated unsigned report. In the owner wallet, review chain **1**, destination **the pool**, method **`setASPPostman`**, argument **the new dedicated publisher**, and ETH value **0**. The current owner signs and broadcasts this one admin transaction. This does not call `windDown`, change minimum deposit, move ownership to a Safe or migrate the pool.
3. Fund the dedicated publisher with the owner-chosen ETH operating budget. Readiness reports the balance and the estimated reserve for one root publication; that estimate is not a gas-price cap or a long-term operating budget.
4. Install the built worker on a persistent host as a dedicated OS user. Use [asp-worker.env.example](../../config/asp-worker.env.example) and [systemd service template](../../config/hylsia-asp-worker.service.example). The dedicated key must be a regular, non-symlink file with mode `0600`, readable only by that service user, and derive to the configured publisher. Remove inherited owner/deployer/relayer/legacy publisher keys from the environment. The worker refuses those secrets, Vercel runtime and a role that has not been changed, before starting its schedule.
5. Keep exactly **one worker instance** for this publisher. A local exclusive lock prevents a second process on the same host. Multi-host replicas are not coordinated: do not autoscale this service. Use the same screening confirmations, inclusion delay, exclusion configuration and code release on the worker and API. Neither confirmations nor screening delay is bypassed by automation.
6. Set `ASP_WORKER_ENABLE_MAINNET=true` only after the above review. The operator then starts `node dist/asp-worker.mjs --run` or the service. **This is the signing/broadcasting mode.** It was not executed during implementation. The worker verifies the live role, code identity and gas reserve on every tick, then uses the existing screened-set publisher, simulation, nonce checks, per-pool single flight and pending-transaction handling.
7. Keep the worker bound to loopback by default (`127.0.0.1:4318`). Configure an HTTPS reverse proxy exposing only GET `/status`, `/health/live` and `/health/ready`. There is no HTTP publish endpoint, signer endpoint, request body, admin route or visitor-triggered schedule. Status contains public identity, outcome, timestamps and a public transaction hash; it contains no seed, note, selected amount, secret or RPC URL.
8. On the **Vercel/API host only**, set `PRIVACY_ASP_WORKER_STATUS_URL=https://YOUR-WORKER-HOST/status` and rebuild/deploy the API and client. Keep the publisher key off Vercel. The configured endpoint is operator-trusted telemetry; its URL must contain no credential/query/fragment. Fetches omit credentials, reject redirects, have a 2.5-second deadline and an 8 KiB body limit, and are shared for 15 seconds. The API matches chain/pool/new publisher and the live on-chain role; a stale or invalid answer degrades health rather than claiming automation is active.

The UI does not claim automatic publishing merely because this source was deployed. A missing worker status URL retains explicit manual-publication wording. A configured worker that is down, stale or unfunded shows that operator attention is needed. The first root can be posted by the schedule without any user trying a withdrawal.

## Monitoring and recovery

- `/health/live` checks the process. `/health/ready` returns **503** before the first successful operational tick, on low gas, failed/paused/stopped work or stale heartbeat. Monitor both endpoints and the public `txHash`; `lastSubmittedAt` is a submission time, not a claim that a transaction finalized.
- An empty/current set sends nothing. Repeated ticks and pending transactions reuse the existing deduplication rules. The scheduler backs off after errors, and low gas resumes on a later funded tick. Review unexpected root changes and the public screening policy; automation does not make operator screening decentralized.
- If the role changes, the worker refuses further signing until the configured dedicated role is restored and verified. Mainnet signing performs a second fresh role/separation check before simulation/send.
- For maintenance, stop the worker, wait for pending transactions and check the publisher nonce before switching to the manual fallback. Stopping does not retract a transaction already submitted. Inspect a stale lock only after proving the old process has stopped; do not run another host against the same publisher to bypass it.
- If an eligible root remains due for more than two reported worker intervals, API readiness reports overdue work. Existing included notes retain their normal withdrawal checks. Manual fallback requires the **new publisher wallet**, not the former publisher/owner.
- `windDown()` is permanent and is not a worker restart or pause mechanism. Do not invoke it for routine publisher maintenance. No automatic role rotation, ownership transfer or cap change exists in this worker.

## Privacy and verification

The worker reads public pool history on its own schedule. The API's existing parameterless status query carries no selected note, amount, recipient or wallet. Progress is computed on the client from the existing shared public observations; no per-note lookup or new publication request is made. The monitor request goes to a fixed operator-configured URL, independent of the visitor. Publisher fallback visibility is a UX choice; the contract and final wallet-signing path enforce authorization.

Validation results and the changed-file inventory are recorded after the full checks finish. Unit tests use explicit fixtures/mocks for signing paths and do not broadcast mainnet transactions. The unsigned preparation above was checked against actual mainnet with read-only RPC calls; an end-to-end live worker run remains an activation task for the owner after rotation and funding.

## Validation — 27 November 2026

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test` | **1,018 passed across 73 files; 1 opt-in E2E skipped** |
| Publisher panel after final fixture update | 8 passed; ordinary account controls hidden, live role rotation, stale health, locked vault, confirmations and excluded/unverified states |
| `npm run build` | Passed: client, Node API, serverless API and dedicated worker; existing dependency annotation and >500 kB chunk warnings remain |
| `npm run check:artifacts` | Passed: 17 tracked frozen files unchanged; 20 local-only entries excluded |
| Built worker with explicit activation disabled | Refused startup as intended; no secret file read or signing/broadcast |
| Mainnet unsigned preparation | Pinned deployment read at block 26,501,310; `setASPPostman` simulation passed via `eth_call` only |
| Browser visual check | Not completed: clean preview window unavailable and ongoing user browser interaction interrupted automation; SSR/handler tests are not full visual or wallet-extension validation |

No deployed contract, verifier, circuit or frozen artifact was changed. The dedicated worker was not started in mainnet signing mode. End-to-end operational verification of the new publisher remains pending role rotation, gas funding, service deployment and monitor configuration by the owner.

## Changed files

26 files are included in this implementation:

- Worker and signing guard: [aspWorker.ts](../../server/privacy/aspWorker.ts), [aspWorkerMonitor.ts](../../server/privacy/aspWorkerMonitor.ts), [aspSignerPolicy.ts](../../server/privacy/aspSignerPolicy.ts), [autoPublish.ts](../../server/privacy/autoPublish.ts).
- Shared status and API integration: [aspAutomation.ts](../../shared/privacy/aspAutomation.ts), [api.ts](../../shared/privacy/api.ts), [asp.ts](../../server/privacy/asp.ts), [pools.ts](../../server/privacy/pools.ts), [health.ts](../../server/privacy/health.ts).
- Dashboard: [WalletPublisher.tsx](../../client/src/components/privacy/WalletPublisher.tsx), [Screening.tsx](../../client/src/components/privacy/Screening.tsx), [eligibilityProgress.ts](../../client/src/privacy/eligibilityProgress.ts).
- Operations: [asp-worker.ts CLI](../../scripts/privacy/v2/asp-worker.ts), [asp-worker.json](../../config/asp-worker.json), [environment example](../../config/asp-worker.env.example), [systemd template](../../config/hylsia-asp-worker.service.example), [package.json](../../package.json), [.dockerignore](../../.dockerignore).
- Tests: [aspWorker.test.ts](../../server/privacy/aspWorker.test.ts), [privateFundPublisherPanel.test.ts](../../server/privacy/privateFundPublisherPanel.test.ts), [screeningServer.test.ts](../../server/privacy/screeningServer.test.ts).
- Documentation/evidence: [README.md](../../README.md), [application-mainnet.md](application-mainnet.md), [unsigned transaction](../security/asp-publisher-rotation-2026-11-27.json), and this runbook.
