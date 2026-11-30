# Public UX review implementation — 27 November 2026

Local working tree on the existing `main` branch. No commit, merge, push, deployment, mainnet signature, transaction or ASP activation was performed.

## Result

- The Deposit form now shows separate public statuses immediately before its checklist and CTA: pool deposits, screening eligibility, ASP publication and relayer service. New deposits always wait for valid inclusion in a confirmed root verified locally. A worker heartbeat or an already published root does not establish eligibility for a new deposit.
- Publisher states distinguish manual wallet approval, fresh healthy automation, publication on request, policy pauses and unavailable/stale status. A missing app-server key can still correspond to an authorized manual publisher. The notices use existing scheduled public answers and do not add amount-, wallet- or note-dependent API requests or bypass safety checks.
- Missing relayer service does not imply all withdrawals fail. Self-paid submission requires ETH, a spendable note and valid root inclusion. It does not bypass screening or the ASP. Public exit requirements and its disclosure of the deposit connection are explicit.
- Minimum screening delay and confirmations are separated from the additional wait for publication. Neither a one-hour timer nor an automatic schedule promises withdrawal readiness.
- Homepage navigation, a feature section and its footer now introduce Funds Origin. `/funds-origin` is an indexable public explainer; `/docs/funds-origin` is included in documentation navigation, introduction cards and local search. Public explainer HTML includes useful explanatory content before JavaScript.
- The wallet-free educational walkthrough creates a local random challenge, lets the visitor copy it, loads a fictional receipt and checks challenge matching/expiry. It explicitly verifies no transaction, signature or on-chain evidence. Its separate educational schema is rejected by the real certificate parser. It runs outside wallet/vault/API providers and performs no RPC or API calls.
- The real verifier remains in the shared dashboard and now leads with **Create challenge → Share with the recipient → Verify the returned certificate**. Advanced archival-RPC selection remains available. RPC consent and independently retained challenge requirements are preserved. Real creator/verifier routes and aliases remain `noindex`, `no-store` and `no-referrer`.
- Unknown documents now receive HTTP 404 in actual Vite development middleware and Node static hosting, with 404 metadata and a client-side not-found view. The build emits a useful, script-free `404.html`. Vercel rewrites only known SPA route patterns; the homepage catch-all was removed. The docs introduction alias retains its chapter metadata. Static assets and API routing remain separate.

A syntactically valid pool-address route is still an application route: the pool page/RPC validates its actual pool identity. This change does not introduce server-rendered RPC checks for arbitrary addresses.

## Validation

| Command | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run check:privacy-scripts` | Passed |
| `npm test` | 1,029 passed in 76 files; 1 opt-in certificate E2E skipped |
| `npm run build` | Passed: client, Node server, serverless API and ASP-worker bundles |
| `npm run check:artifacts` | 17 tracked frozen files unchanged (SHA-256); 20 local-only entries excluded |
| `git diff --check` | Passed |

New coverage exercises manual publication without a server signer, healthy/stale/failed worker telemetry, policy pauses, self-paid withdrawal conditions, educational schema rejection, challenge mismatch/tampering/expiry, workflow reading order, public/private metadata, generated HTML and actual HTTP status/security headers.

HTTP smoke checks against temporary local production/static and Vite development servers both returned 200 for the public explainer, docs, docs introduction alias and real verifier, and 404 for unknown site/docs/pool paths. Verifier responses retained `noindex`, `no-store` and `no-referrer`.

Desktop browser QA used a fresh Brave Guest session against the built local app. Creating a challenge, loading the fictional receipt and checking it reached “Walkthrough complete”, with the explicit no-signature/no-chain-evidence notice. No wallet was connected. Full mobile browser QA, real recipient signing, a new real certificate E2E and production/Vercel HTTP checks were not performed in this update. The existing opt-in certificate E2E was not rerun.

Build warnings concern existing third-party PURE annotations and chunks larger than 500 kB; the build exits successfully. Deployment should still be smoke-tested by the operator, including an unknown URL. Vercel documents that a root `404.html` handles unmatched files, while a catch-all rewrite prevents a true 404: [Vercel custom 404 documentation](https://vercel.com/docs/routing/custom-404-pages).

## Operator follow-up

This UX change creates no new unsigned transaction and requires no new signature. The previously prepared ASP rotation and worker activation remain separate: owner approval of `setASPPostman`, gas funding for the dedicated publisher, persistent-worker deployment and status-endpoint configuration are still required before claiming live automation. The existing unsigned transaction and activation runbook remain unchanged. Production publication remains with the user.

## Changed files

- `README.md`
- `client/src/App.tsx`
- `client/src/areas.ts`
- `client/src/components/landing/landing.css`
- `client/src/components/pools/types.ts`
- `client/src/components/privacy/DepositPanel.tsx`
- `client/src/components/privacy/DepositReadiness.tsx`
- `client/src/components/privacy/PrivacyCheck.tsx`
- `client/src/docs/content.ts`
- `client/src/pages/Docs.tsx`
- `client/src/pages/FundsOrigin.tsx`
- `client/src/pages/Landing.tsx`
- `client/src/pages/NotFound.tsx`
- `client/src/pages/OriginCertificate.tsx`
- `docs/security/public-ux-review-2026-11-27.md`
- `readme.txt`
- `scripts/vite/siteSeo.ts`
- `server/_core/siteRoutes.test.ts`
- `server/_core/vite.ts`
- `server/privacy/depositReadiness.test.ts`
- `server/privacy/originCertificate.test.ts`
- `server/privacy/originDemo.test.ts`
- `shared/privacy/originDemo.ts`
- `shared/siteMetadata.ts`
- `shared/siteRoutes.ts`
- `vercel.json`
