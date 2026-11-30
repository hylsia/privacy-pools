# Application beta focus — 27 November 2026

Implemented locally in the existing working tree. Pre-existing Funds Origin/public UX changes were preserved. No commit, merge, push, hosting deployment, contract change, signing or broadcast was performed.

## Result

- The public mainnet application defaults to the exact Ethereum USDC deployment when no explicit URL/asset build override is supplied. Local and mainnet-disabled builds retain their existing scope. Canonical pool links infer the asset from the registered chain and address; unambiguous legacy address links, including v1, remain usable. An address reused on several chains still requires the original network to be selected.
- The initial landing API client now sends the same public asset header as the dashboard, preventing native ETH data from being presented as USDC. No amount-, note- or wallet-dependent API request was added.
- Only the exact Ethereum USDC public pool accepts new app deposits. Other public pools are in maintenance. All v1 application deposits are rejected before wallet access, note preparation and deposit-index reservation. V2 local development pools remain usable.
- Maintenance labels appear in the network/asset choices, pool list, pool detail and vault. The Open filter and first-deposit invitations omit maintenance pools. Maintenance deposit controls are disabled, while withdrawal links remain present.
- A maintenance vault opens the withdrawal workspace even if its deposit backup verification is incomplete. Restore/unlock and existing notes remain accessible. The new deposit policy is not called by ordinary withdrawal or public exit; all existing proof, screening, original depositor, gas, token issuer and H-01 limitations still apply.
- At the owner's follow-up request, the beta disclosure is shown only in the Security & status documentation (`/docs/security`). It has been removed from the landing, ordinary/certificate dashboards and public Funds Origin explainer. The documentation retains the audit/setup status, current soft deposit limits and maintenance scope.
- `privacy.networks` and pool summaries add `appDeposits` (`state`, `allowed`, `reason`) separately from the on-chain `dead` flag and RPC/service availability. This field reports application policy, not complete readiness. The client applies its own registry policy even if an older API omits the field or reports an outdated permissive value.

There is no server deposit-submission API: deposits are sent from the browser. The capacity endpoint remains fixed to Ethereum USDC and accepts no input. App restrictions cannot stop a previous client, direct contract calls or token transfers. Deploy the matching API/client and reload old tabs; no on-chain pause was executed.

## Validation

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test -- --reporter=dot` | 1,046 passed across 78 files; 1 opt-in certificate E2E skipped |
| `npm run build` | Passed: client, Node server, serverless API and ASP worker |
| `npm run check:artifacts` | 17 tracked frozen files unchanged; 20 local-only entries excluded |
| `git diff --check` | Passed |

Coverage includes default and explicit profile selection, canonical/legacy pool links, exact chain/asset/protocol binding, local isolation, v1 and other public deposit blocking, old API compatibility, maintenance form controls, v1 withdrawal/note workspace availability with and without deposit backup verification, locked-vault recovery, and API status remaining distinct from the contract's `dead` flag. Existing withdrawal, relayer, backup and public-exit suites passed.

The full-suite run needed loopback permission for the existing serverless/routing tests; its sandboxed attempt failed with `listen EPERM` and a related timeout. The authorized rerun passed. Four initial API-response expectations were updated to include the new field; the docs retained the token-allowance explanation required by its safety regression test.

A temporary, keyless static HTTP server returned 200 for `/`, `/pools`, `/pools/vault`, the explicit v1 vault URL, `/docs/deposit`, `/funds-origin` and `/pools/funds-origin`; an unknown document returned 404. The verifier retained `noindex, nofollow` and `no-store`. The initial smoke harness supplied a relative static directory and was corrected to an absolute path. No operator services or signers were started for this check.

Automatic approval review rejected opening the running Brave app because it could expose unrelated private tabs. The user chose to continue without a browser. Consequently no visual/mobile browser QA, wallet extension flow, real signature or mainnet transaction was performed. Build warnings remain the existing third-party PURE annotations and chunks over 500 kB; the build succeeds.

Dependency remediation, ASP activation/hosting, independent audit/ceremony and Safe ownership transfer remain separate work.

Follow-up disclosure placement: at the owner's request, removed the beta notice from all non-documentation pages and limited it to `/docs/security`. Type checking, 26 targeted tests across 3 files, the production build and `git diff --check` passed. This presentation change leaves the deposit policy unchanged.
