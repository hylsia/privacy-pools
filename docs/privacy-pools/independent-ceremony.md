# Independent review, ceremony and migration

The current mainnet pools use a **single-operator** setup. The new factories do not change that fact or rotate the
existing immutable verifiers. No independent participant, auditor appointment, final independent setup or new public
deployment is claimed by the workflows below. Contributor names and transcript counts never establish independence.

## Stablecoin source publication

The exact five Solidity sources and compiler settings for each deployed stablecoin pool are reproduced from its
immutable release snapshot under `contracts/verification/erc20/`. `manifest.json` binds each payload to its release,
constructor arguments, library addresses, creation transaction and individual source hashes. It includes the actual
`PrivacyPoolV2ERC20` implementation and its four dependencies; environment files and signing keys are excluded.

```sh
# Local, deterministic preparation; no network upload.
npm run zk:v2:source:erc20 -- --prepare
# Upload only those packages to https://sourcify.dev/server.
npm run zk:v2:source:erc20 -- --publish
# Read-only reconciliation of known submissions, including after an interrupted upload.
npm run zk:v2:source:erc20 -- --status
```

The verification report is `docs/security/erc20-public-source-verification.json`. An upload ticket alone does not
establish success: check each entry's observed runtime match. A verified source reproduces bytecode; it is not an audit
and does not establish deletion of setup secrets. The release snapshots and original deployment evidence remain intact.

## Freeze and independently review the circuit

Before final contributions, auditors should review the exact circuit snapshot, both Groth16 relations, contracts and
factory build. Resolve findings that affect constraints before fixing the ceremony inputs. Any changed constraint system
requires matching new setup artifacts; public source publication alone is insufficient.

The review scope includes:

- Deposit/withdrawal/change conservation, unsigned 128-bit boundaries, fee accounting and context binding.
- Label-bound nullifiers, duplicate/copy deposits, cross-pool/chain/asset replay and competing exit paths.
- Constraint completeness, Merkle membership, association membership and optimizer/compiler sensitivity.
- Immutable verifier/library integrity, factory caller ownership, admin permissions and token transfer behavior.
- Publisher outage/censorship, historical ASP roots, public-exit ownership and privacy consequences.
- Browser vault/backup recovery, proving artifacts, relayer requests, wallet signing and metadata disclosure.

Keep findings, fixes, unresolved risks and final review evidence tied to source/constraint/build hashes. The project owner
must select and engage real independent reviewers. Do not use an auditor's name or logo as evidence of a booked/completed
audit. Existing single-operator authorizations do not approve the reviewed factory route.

## Prepare a portable challenge

`zk:v2:ceremony:handoff` copies only the authenticated public initial challenge, source snapshot, public verification
evidence, review sources and the participant tool. It produces an ignored archive with an inventory/checksum and a
small evidence record under `docs/security/`. It does not send the archive or contact anyone.

```sh
npm run zk:v2:ceremony:handoff -- \
  --ceremony ceremonies/robinhood-mainnet-v2-2026-11-21-challenges \
  --manifest-sha256 a9d41a1c509d2753e7fbbef58e0b1585d964ff062da328068327f2d2722f5ce5 \
  --out ceremonies/independent-ceremony-2026-11-24
```

The selected initial constraint snapshot is unchanged and has zero contributions. Independent circuit review remains
required. If review changes it, prepare a new authenticated initial challenge instead of continuing this chain. Authenticate
the handoff archive digest through a separate trusted channel. The archive includes a runnable bundled participant tool
and a dependency lockfile, not installed npm packages. Its README explains installation and verification.

## Participant verification and contribution

The coordinator provides the exact current zkey for **each** circuit and its authenticated SHA-256. Each independent
participant runs on a machine under their own control and reviews the circuit and transcript provenance. Run the tool
from this checkout with Node.js 24 and the installed locked dependencies:

```sh
npm run zk:v2:ceremony:participant -- \
  --action verify \
  --ceremony ceremonies/<authenticated-snapshot> \
  --manifest-sha256 <authenticated-manifest-sha256> \
  --withdraw-zkey <current-withdraw.zkey> \
  --withdraw-sha256 <authenticated-current-withdraw-sha256> \
  --commitment-zkey <current-commitment.zkey> \
  --commitment-sha256 <authenticated-current-commitment-sha256> \
  --out ceremonies/<new-verification>
```

The default run verifies the public phase-1 transcript afresh, rechecks source/output hashes and pinned tool binaries,
recompiles both circuits with O1 and compares R1CS digests, then verifies both input keys. Full phase-1 verification can
take tens of minutes. `--reuse-verified-phase1` is available only when this repository's pinned successful receipt, CLI,
log and public transcript bytes are present and unchanged; it does not establish a new independent verification.

To contribute, use `--action contribute`, a new output directory and `--name <public-handle>`. A separate short-lived
worker generates fresh entropy internally for each circuit, makes the response, then exits. Entropy is never accepted
in argv, an environment variable, chat or a file, and is never included in the public response/logs. JavaScript/library
memory erasure cannot be proven; process exit and best-effort cleanup must not be advertised as a cryptographic guarantee.
The report always retains `independenceEstablished: false`, `productionReady: false` and `broadcastAllowed: false`.

Return the two response zkeys, `response.json` and public logs. The coordinator verifies the returned artifacts with:

```sh
npm run zk:v2:ceremony:participant -- \
  --action verify-response \
  --ceremony ceremonies/<authenticated-snapshot> \
  --manifest-sha256 <authenticated-manifest-sha256> \
  --withdraw-zkey <exact-previous-withdraw.zkey> \
  --withdraw-sha256 <authenticated-previous-withdraw-sha256> \
  --commitment-zkey <exact-previous-commitment.zkey> \
  --commitment-sha256 <authenticated-previous-commitment-sha256> \
  --response ceremonies/<returned-response-directory> \
  --out ceremonies/<new-response-verification>
```

This verifies the returned keys cryptographically and requires an exact one-contribution extension of each preceding
chain. Rewritten prefixes, repeated transcripts, changed files, wrong input keys and contributions after a final beacon
are refused. Coordinator review must separately establish participant identity, independent custody and attestations.
Participants contribute **sequentially**: two responses to the same initial key cannot be combined by concatenation.
Do not finalize merely because names or contribution counts look diverse.

## Finalization and migration

1. Record actual independent participant attestations and verified sequential responses for both circuits. Agree on and
   commit to a future unpredictable beacon before it becomes known. Do not reuse the single-operator finalization command.
2. Apply the agreed beacon, verify the final keys and build an exact unapproved release with `zk:v2:release:build`.
   Run real proofs, public-input mutation tests and the factory/application acceptance flows against those exact keys.
3. Publish independent audit/fix-review evidence and bind the final verifier, factory and proving-artifact hashes to the
   reviewed release registry. A JSON readiness flag or this document is not release authorization.
4. Simulate and review the new deployment with the user's wallet, then reconcile actual receipts, runtime, constructor
   values, token addresses, scope, libraries and published source. Existing pool verifier addresses cannot be replaced.
5. Integrate exact new pools, backups, indexing, ASP publication and optional relayers. Seed recovery and backup imports
   must remain scoped to the original pool; importing a backup must never imply funds migrated.
6. Publish an exit/redeposit migration guide for existing holders. They exit the old pool through an available normal
   withdrawal or original-depositor public exit, then explicitly deposit into the new pool. Amount/timing and public exits
   may link the transactions. No automatic transfer, wind-down, wallet signature or mainnet transaction occurs here.

Unspent balances in the old pools retain the old setup's assumptions until actually exited. A new ceremony or new factory
cannot retroactively secure them. Keep the single-operator disclosure visible for every old pool.
