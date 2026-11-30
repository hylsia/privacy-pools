# Withdrawal recovery after a reload — 30 November 2026

## Problem

The activity log previously marked every pending operation without a saved transaction
hash as failed after unlocking. A relayer may already have received or broadcast a
withdrawal when the page reloads or its HTTP response is lost. A missing hash does
not establish failure. Receipt/network timeouts were also recorded as failures.

## Changes

- Store an encrypted recovery marker before invoking either the relayer or the
  wallet. The marker binds the chain, pool, input note commitment and nullifier,
  recipient, gross amount, fee, relayer, change commitment and deadline. No witness,
  note secret or signed proof is retained for replay.
- Refuse submission when durable storage fails. Coordinate attempts with a Web Lock
  and check the saved log before sending, so competing tabs cannot submit the same
  note/nullifier through this app while its outcome is unresolved.
- Preserve explicit API validation/simulation refusals (`BAD_REQUEST`) and wallet
  rejection as failures before broadcast; transport failures and ambiguous signer
  responses remain unknown.
- Distinguish interrupted preparation from an unknown submission. An unknown
  submission displays **Checking chain**, preserves its reservation and has an
  explicit **Sync withdrawal status** action. It is never automatically resent.
- Reconcile unknown requests from the complete public history already scanned on
  the normal schedule. Confirmation requires the exact withdrawal nullifier,
  recipient, amount, fee, relayer and change commitment. A successful but unrelated
  receipt is insufficient. A conflicting withdrawal or public exit is reported
  separately.
- A finalized block beyond a finite contract deadline, covered by the verified full
  scan, can resolve a request for which no matching withdrawal was found. A local
  clock, partial snapshot or RPC timeout cannot establish that outcome. New
  self-paid requests also use a 15-minute deadline; a user must review a fresh
  withdrawal if it expires. Older self-paid proofs without deadlines cannot be
  automatically expired this way.
- Warn before a browser reload/full-page navigation while an operation is active.
  Leaving the pool area invalidates work that has not submitted yet and terminates
  its prover. A browser or OS can still close a page; recovery handles that case.
- Migrate the exact legacy reload error to an unverified status. Old entries lacking
  both a hash and a recovery marker cannot be matched authoritatively to a payment.
  Their wording tells the user to sync notes and inspect recipient activity before
  a new withdrawal; it does not invent a hash or claim payment succeeded.

## Recovery for an existing user

1. Use the same browser origin and pool profile as the original deposit, or restore
   the matching encrypted vault backup.
2. Unlock My vault and select **Sync withdrawal status** or the header Sync action.
3. A new-format interrupted request is matched against chain history. If its
   deadline is proven expired without a matching withdrawal, review the withdrawal
   again and explicitly submit a new request.
4. For an older entry without a hash/marker, check the refreshed notes and the
   recipient's explorer history before retrying. The old message alone proves
   neither a transaction failure nor a successful payment.

The feature does not publish missing ASP roots, fund a relayer, restore a different
vault's seed, or bypass note eligibility. Client/API deployment remains a separate
operational step. No user wallet, production key or real funds were used to develop
this change.

## Validation

Regression coverage includes encrypted persistence before send, a lost relayer
response, competing tabs, failed persistence, a vault change during encryption,
legacy status migration, exact receipt/event binding, incomplete history and
finalized deadline expiry. The owned Anvil/Chromium acceptance additionally tests
reload and unlock after a final-key withdrawal with its transaction hash withheld
from browser storage. See the corresponding tests and execution results for the
validation actually completed.

Completed checks:

- Application and privacy-script TypeScript checks passed.
- Default suite: **1,171 passed**, eight opt-in tests skipped.
- Production build passed for the client, Node server, serverless API and ASP worker.
- **17 tracked frozen artifact hashes unchanged**; 20 local-only entries excluded.
- Owned Anvil/Chromium acceptance passed separately, including final-key withdrawal,
  encrypted log recovery after reload, legacy-status handling and Stealth discovery.
- Browser screenshot reviewed at `/tmp/hylsia-withdrawal-reload-recovered.png`.

The first sandboxed default-suite run could not open localhost fixture ports. The
rerun with loopback access passed. Initial browser fixture attempts exposed an
ambiguous password selector and v1/v2 fixture encryption mismatch; both fixture
issues were corrected before the successful acceptance. No production vault data
was used or altered, and no mainnet transaction was signed or broadcast.
