# ASP publication and withdrawal handoff — 29 November 2026

The affected Ethereum USDC vault held positive-value notes whose deposits had
passed screening, while the active published root still omitted them. This is
an operator publication requirement, not an additional screening countdown.
The user confirmed access to the publisher account. No key was read, role
changed, or mainnet transaction submitted during this fix.

## Changes

- Withdrawal readiness exposes the exact live publisher and connected account,
  a separate account-selection action, and the publication button when due.
  Only the current authorized publisher enables submission. A healthy automatic
  publisher still disables this manual action.
- Account selection uses the connected extension's permission request only after
  a click. Its actual account response is reconciled through the connector's
  account event handler even when an extension omits the event. Cancellation,
  unsupported permissions and disconnection preserve the authorization checks.
  Selecting an account never signs or sends a transaction.
- Existing publication checks remain: complete verified history, a freshly
  retrieved public screening snapshot, independently verified recipe/root,
  live chain and publisher role, pending nonce check, simulation, wallet approval
  and successful receipt. The vault remains open across account selection.
- Positive-value unspent notes alone appear in personal readiness. An empty
  change note no longer appears as Ready to withdraw. The header count is named
  Unspent notes, since unspent notes can still await eligibility publication.
- An older published root is labelled Update pending while a new one is due.
  Published-member and pending-addition counts appear separately.
- After confirmation, a cached due response cannot keep the display waiting or
  enable another publication if the local current root and its event recipe
  independently verify against the snapshot. This display-only reconciliation
  requires complete synced history and matching supported recipe versions, and
  preserves pending status for a same-valued root with unrecorded exclusions.
  It sends no request and changes no proof or withdrawal authorization.

Read-only status from the local USDC API at about 19:01 WITA still reported
three eligible deposits, zero waiting for screening, one published member and
two pending additions, with wallet publication enabled and the same publisher.
The root itself still needs the user's wallet approval.

## User operation

1. Reload the updated My vault page, selecting Ethereum USDC and restoring the
   original deposit vault if using another browser origin.
2. In Withdrawal readiness → Publish the eligibility update, click Choose
   publisher account. Select the address shown under Required publisher account
   in the connected extension. Select it manually if permissions selection is
   unsupported. Keep ETH for gas on Ethereum.
3. Click Publish eligibility root and approve the transaction in the wallet.
   This updates eligibility; it does not transfer the note's USDC to a recipient.
4. After successful confirmation, sync and inspect the positive-value notes.
   For Stealth, prepare a fresh recipient, download the payment recovery file
   and acknowledge saving it, then review and submit the withdrawal.

The operator account observed earlier on this date was
0x5636835544d9D49f43dfDA695a51dcB398dDE6cF. Always use the live role shown by
the app rather than assuming this address can never change. Waiting alone does
not publish the update while automatic publication is inactive.

## Validation

- Default suite: 1,160 passed, eight opt-in tests skipped. One interrupted run
  timed out in an unrelated CLI subprocess; the complete rerun passed.
- Application TypeScript, script TypeScript and production build passed.
- All 17 tracked frozen protocol artifacts retain their SHA-256 hashes.
- The owned Anvil/Chromium acceptance extends the existing Robinhood USDG flow:
  deposit and encrypted backup, restore into a fresh browser context, connect
  the depositor, explicitly choose the publisher without an account event,
  confirm one real local root transaction, verify the note is ready, generate
  the final-key proof, withdraw USDG to Stealth and discover the payment.
  All external connections are blocked; only fresh local accounts and test
  tokens are used. The acceptance passed in 27 seconds; Ethereum publication-role
  safeguards are also unit-tested. Screenshots: /tmp/hylsia-publication-ready.png
  and /tmp/hylsia-publication-confirmed.png.

The production hosting and mainnet root have not been updated by this work.
A publisher wallet confirmation remains necessary for the affected mainnet notes.
