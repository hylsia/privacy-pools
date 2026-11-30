# Funds origin certificate — level 1 design and implementation

Date: **26 November 2026 (WITA / UTC+08:00)**. Status: **Phase A documented;
Phase B implemented locally after the user requested direct implementation**.
Not deployed during that phase. Branch: `codex/flagship-deposit-limits-2026-11-25`.

Fixed scope: Ethereum Mainnet, chain `1`, USDC pool
`0x02845158aef237047B741af64178494fe2757fFA`, token
`0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, six decimals; protocol
`hylsia-pp-v2-erc20`. Identity, deployment block `26472102`, scope, verifiers and
code hashes come from the [deployment record](../../contracts/deployments/erc20/1-usdc.json),
not visitor input or API responses. No deployed contract, circuit, verifier, key
or artifact was changed.

Sections 1–9 retain Phase A's design basis; proposal/approval wording describes
the period before implementation. Section 10 records historical Phase A checks.
**Section 11 records Phase B implementation and acceptance.** Level 2 remains a
proposal. Other Phase 1 items—optional API comparison, global polling, default/
maintenance selection, v1 guard, banners, dependency remediation and unsigned
custody transactions—were separate work, not completed by this certificate feature.

## 1. Claims and evidence boundaries

Proposed descriptive name: **Withdrawal association-set certificate**. The feature
and menu remain **Funds origin certificate**, with scope explained before signing.

A level 1 certificate can establish:

- Transaction X successfully called `withdraw` on the fixed USDC pool for a
  particular recipient, gross amount and fee. The contract accepted a Groth16
  proof with ASP root R as a public signal.
- R was published at chain position B by the publisher authorized at that position
  and remained accepted when the withdrawal began execution.
- R's public record stated policy version V. Complete chain events rebuild the
  recipe's member list to root R.
- The recipient signed the certificate for a particular verifier challenge. This
  proves key control at attestation time, not at withdrawal time, or ownership
  of the seed/note.

The certificate does **not** establish absolutely clean funds, economic origin
outside the pool, legal identity, compliance in a jurisdiction, complete wallet
history or an exchange's risk assessment. ASP policy depends on the operator's
exclusion-list accuracy and coverage. Rebuilding a root neither audits exclusion
reasons nor identifies omitted exclusions. These are technical claim boundaries,
not legal conclusions.

It also does not establish unchanged screening after withdrawal, current recipient
ownership or an unspent recipient balance. The recipient can differ from the note
holder. It is not a Hylsia endorsement/signature, exchange-acceptance guarantee or
substitute for the verifier's due diligence. Proof validity inherits the recorded
contract/verifier and single-operator Groth16 assumptions in [SECURITY.md](../../SECURITY.md).
No independent audit or new toxic-waste destruction is claimed.

### Level 1 privacy boundaries

Exports do not identify the selected deposit. A strict field whitelist never
serializes a `Note`, vault, activity item, proof witness or full `publicSignals`.
Forbidden fields include seed, master keys, note nullifier/secret, deposit label,
deposit commitment/precommitment, recovery nonce, deposit transaction/block/time/
wallet, pre-withdrawal note value, state/ASP membership paths or indices, hop
number, change chain, vault fingerprint and activity ID. Public spent-nullifier
hashes and change commitments also need not be exported; they are transient
internal calldata/event checks only.

Do not add `full`, `partial` or `from-change` tags: those require private note
knowledge and narrow deposit candidates. `action` is always `private-withdrawal`.
Full, partial and change-note withdrawals use the same schema.

Root, amount, time and recipient are already public withdrawal facts. R narrows
origin candidates to its association set; a one-member set or distinctive amount/
timing can reveal a likely origin. Not exporting a deposit means adding no private
selection/link beyond public withdrawal facts, not preventing inference. The
recipe lists public exclusion indices for the entire set; it neither selects the
user's leaf nor exports member labels.

## 2. Level 1: versioned JSON schema

The envelope has exactly `format`, `version`, `level`, `payload`, `attestation`.
Initially `format = "hylsia-funds-origin"`, `version = 1`, `level = 1`. Every object
rejects unknown fields, duplicate keys and prototype keys. No arbitrary extensions
or free-text notes are allowed in v1.

This structural template is **not a valid certificate**. Replace `<...>` only with
verified chain/challenge data. Timestamps use Unix seconds; block/value strings
are canonical unsigned decimal integers without leading zeros, not floats.
Chain/version/index values are safe JSON integers. Addresses/hashes require exact
lengths; invalid mixed checksums are rejected, then canonical JSON uses lowercase
addresses.

```json
{
  "format": "hylsia-funds-origin",
  "version": 1,
  "level": 1,
  "payload": {
    "chainId": 1,
    "pool": "0x02845158aef237047b741af64178494fe2757ffa",
    "protocol": "hylsia-pp-v2-erc20",
    "asset": "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    "assetDecimals": 6,
    "action": "private-withdrawal",
    "withdrawal": {
      "transactionHash": "<32-byte hash>",
      "transactionIndex": 0,
      "logIndex": 0,
      "blockNumber": "<uint256>",
      "blockHash": "<32-byte hash>",
      "blockTimestamp": "<uint64>",
      "recipient": "<20-byte address>",
      "relayer": "<20-byte address>",
      "grossBaseUnits": "<uint128>",
      "feeBaseUnits": "<uint128>",
      "deadline": "<uint256>"
    },
    "asp": {
      "root": "<nonzero field element>",
      "publication": {
        "transactionHash": "<32-byte hash>",
        "transactionIndex": 0,
        "logIndex": 0,
        "blockNumber": "<uint256>",
        "blockHash": "<32-byte hash>",
        "blockTimestamp": "<uint64>",
        "publisher": "<20-byte address>"
      },
      "record": {
        "encoding": "hylsia-asp-recipe",
        "policyVersion": 1,
        "cid": "<exact ASPRootUpdated cid string>"
      }
    }
  },
  "attestation": {
    "scheme": "eip712-v1",
    "recipient": "<same recipient address>",
    "challenge": {
      "verifierId": "<authenticated verifier identifier>",
      "nonce": "<32 random bytes, 0x-prefixed>",
      "issuedAt": "<uint64>",
      "expiresAt": "<uint64>"
    },
    "signature": "<65-byte ECDSA signature>"
  }
}
```

`logIndex` is the global block log index, not a receipt-array offset.
`transactionIndex` orders transactions within a block. A locator inconsistent
with its receipt/header fails; the verifier must not silently find another
transaction. Net amount is derived as `grossBaseUnits - feeBaseUnits`, not another
asserted field. Validate `gross > 0`, `fee <= gross`, integer domains and scalars.

`cid` is the pool's published **inline** recipe string, not a URL to download.
Current v1 form is `hylsia-asp:v1;n=N;x=...;asOf=B;t=T;delay=D;conf=C`.
Raw bytes must equal the selected event's cid. `parseRecipe` extracts version,
considered count, exclusions and snapshot parameters. Parsed fields are not
separate JSON assertions, avoiding contradictory representations. No operator
exclusion file or server data is requested to complete the record.

Proposed bounds: 64 KiB file, object depth eight, cid up to 16,384 characters subject
to local exclusion limits, verifier ID up to 256 printable ASCII characters and
exactly 65 signature bytes. Render JSON as text, never HTML. Do not load files,
scripts, URLs, IPFS or fonts from imported content. Unknown versions/formats are
**unsupported**, never silently downgraded.

### EIP-712 and the complete signed message

V1 uses **EIP-712 only**. [EIP-712](https://eips.ethereum.org/EIPS/eip-712) provides
structured encoding/domain separation; application replay protection remains
necessary. [EIP-191](https://eips.ethereum.org/EIPS/eip-191) is a possible separate
version, not an automatic `personal_sign`/`eth_sign` fallback after rejection.

Fixed domain: `name = "Hylsia Funds Origin"`, `version = "1"`, `chainId = 1`,
`salt = keccak256(UTF8("hylsia-funds-origin:level-1:v1"))`. There is no
`verifyingContract`: the pool does not verify certificate signatures. Pool/token
are bound in the message. Local constants define the domain, primary type and
types, never an uploaded file.

These nested types specify the message, not a new contract:

```text
OriginCertificate(
  string format, uint32 version, uint8 level, OriginPayload payload,
  string scheme, address recipient, OriginChallenge challenge
)
OriginPayload(
  uint256 chainId, address pool, string protocol, address asset,
  uint8 assetDecimals, string action, OriginWithdrawal withdrawal, OriginASP asp
)
OriginWithdrawal(
  bytes32 transactionHash, uint32 transactionIndex, uint32 logIndex,
  uint256 blockNumber, bytes32 blockHash, uint64 blockTimestamp,
  address recipient, address relayer, uint128 grossBaseUnits,
  uint128 feeBaseUnits, uint256 deadline
)
OriginASP(uint256 root, OriginPublication publication, OriginRecord record)
OriginPublication(
  bytes32 transactionHash, uint32 transactionIndex, uint32 logIndex,
  uint256 blockNumber, bytes32 blockHash, uint64 blockTimestamp, address publisher
)
OriginRecord(string encoding, uint32 policyVersion, string cid)
OriginChallenge(string verifierId, bytes32 nonce, uint64 issuedAt, uint64 expiresAt)
```

Field order is exact; primary type is `OriginCertificate`, with referenced types
encoded under EIP-712. Every JSON field except the signature is signed. The
attestation object only groups `scheme`, `recipient` and `challenge`; arbitrary
`JSON.stringify` output is not signed. Certificate digest excludes the signature.
No unsigned imported field may be accepted for display; print uses revalidated data.

V1 supports EOA recipients able to sign typed data. Locally verify canonical low-s
and library-supported v against the recipient. Accounts with code/delegation,
Safes, custodial/exchange recipients without signing, and counterfactual accounts
have **unsupported/unavailable recipient attestation**. A Safe owner's or depositor's
signature is not a substitute. [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271)
needs a later design: validity is state-dependent and RPC verification would carry
the digest/signature. Do not deploy accounts or approve hashes to bypass this limit.

### Challenge and replay protection

1. The verifier creates a CSPRNG 32-byte nonce, `verifierId`, `issuedAt` and
   `expiresAt`. Agree verifier identity through an authenticated channel, such as
   an HTTPS origin or organization ID; the UI does not fetch that origin. Proposed
   maximum TTL is 15 minutes, clock tolerance 60 seconds, expiry after issuance.
   This nonce is unrelated to a transaction/wallet nonce.
2. The verifier sends the challenge through the parties' own channel. Hylsia does
   not create verifier accounts/sessions, host challenges, contact verifiers or
   send certificates automatically.
3. In My vault, select a local withdrawal. Build payload from chain data, display
   recipient, amount, verifier identity, expiry and disclosure preview, then
   explicitly request the recipient's **off-chain** chain-1 signature. No token
   approval or transaction is requested. Phase A performed no signing.
4. At `/pools/funds-origin`, the verifier supplies the **challenge it retained
   independently**, not merely the file's challenge. Unknown expected fields are
   never filled automatically. Nonce, verifier and times must match exactly.
5. After all checks pass, atomically consume the nonce in the verifier's own
   ledger. Hylsia has no server ledger. Tabs/apps need a shared ledger to prevent
   repeated acceptance. Browser-local coordination cannot guarantee cross-device
   single use after storage deletion, backup rollback or unshared ledgers.
6. Historical facts can be checked again in JSON/print/PDF. Expired or consumed
   challenges do not establish fresh control; issue a new challenge when needed.
   Offline signature/challenge matching alone cannot prove a nonce was never
   accepted elsewhere.

Anyone may obtain a recipient signature by persuading that recipient to sign.
Do not claim this proves the requester is the depositor, proof creator, beneficial
owner or a particular person. Challenges prevent copying a public transaction into
another verifier's attestation without the appropriate recipient signature.

## 3. Data sources, exports and local workflow

Read encrypted activity only while the vault is unlocked; locally rediscover from
pool events if activity is absent. Logs are UI hints, not proof: `confirmed` or a
stored tx hash still requires receipt/calldata and local ownership discovery.
Recipient signing remains necessary. Lock/Forget discards note data and drafts.

Full, partial and change-note certificates omit original value, balance changes
and hops. They all use `withdraw`. Even a full withdrawal inserts a new commitment,
so its presence does not imply positive change. Ragequit has a different selector/
circuit and no ASP-membership proof: refuse it as **public exit is not an
association-set withdrawal**.

Export JSON through a local `Blob` and generic filename without hash/recipient/
amount. Human output includes chain/pool/token, withdrawal/publication locators,
time with timezone, gross/fee/net, root, recipe version, historical publisher,
verifier/challenge expiry and attestation status. Explain claim boundaries; never
print deposit lists or vault contents.

Use browser **Print / Save as PDF**, without a cloud renderer or new PDF dependency.
A PDF is a human view; verification still requires JSON and chain checks. A printed
digest can be compared with JSON but proves nothing by itself. Any QR should contain
only empty route `/pools/funds-origin`, never a certificate/hash/nonce, upload or
server lookup ID. The user shares files manually.

### Explicit network boundaries

- No Hylsia API is used to create, verify or complete certificates, including
  `privacy.asp.set/status`, relay status or explorer proxies. No per-label record
  or membership proof is requested.
- Isolate creator/verifier workspaces from analytics, telemetry, debug collection,
  payload logging, background API queries, automatic balance/ENS reads and query
  caches persisting input. Verification needs no wallet, unlocked vault or online
  publisher.
- Only after explicit Verify does the chosen RPC receive public reads. The proposed
  default is `https://rpc.mevblocker.io`, replaceable before the first request.
  Missing archive/log data yields **incomplete**, not a Hylsia API fallback. A
  certificate cannot choose or embed an RPC endpoint.
- Do not upload certificate JSON, challenge, signature or PDF. Hosted RPC still
  sees public tx hashes, pool/block lookups, returned recipients, timing and IP.
  A literal promise that no certificate field ever reaches any server is incompatible
  with hosted transaction lookup. The boundary is **no certificate upload; only
  disclosed public reads to the chosen RPC**. A verifier can use its own node.
  Phase A identified this distinction for Phase B approval.
- No automatic RPC fallback, IPFS gateway, explorer API, remote image/font, URL
  preview, Hylsia POST or automatically opened link. Keyed RPC URLs remain in
  memory, outside exports/logs/persistence. Disable redirects, use a read-method
  allowlist, and refuse transactions, verifier signatures or JSON-selected methods.
- EOA verification is local. Creation passes typed data only to the intentionally
  selected wallet; that provider may observe the signature request. Never connect
  a verifier wallet automatically or promise zero signing metadata.

The earlier Phase 1 global capacity-polling request required an exception for these
isolated workspaces to satisfy no-Hylsia-request acceptance. Do not put certificate
data into query keys/headers/bodies or claim both literal requirements without
that exception. Phase A changed no polling; Phase B settled the scope.

Use local text/file input, not query/hash URLs, plaintext localStorage, replay,
autosave or clipboard reads for certificates/challenges. Cached public events can
assist performance but must be checked against the selected canonical chain.
Nonce ledgers retain only chosen minimal verifier metadata, without automatic
cloud synchronization. Print spoolers, file sharing and verifier storage remain
outside the application boundary and require disclosure.

## 4. Historical chain verification algorithm

Each step yields `passed`, `failed`, `incomplete` or `unsupported`. Missing history
and timeouts are neither passes nor evidence of forgery. **Verified for this
challenge** requires chain, recipe, signature, challenge, freshness/finality and
atomic nonce acceptance. Imported JSON/print cannot dictate a result.

1. **Parse and scope.** Apply schema/bounds/unknown-field rejection before connecting.
   Match fixed chain/pool/token/protocol/decimals/format/level. Refuse ragequit,
   label, commitment and secret fields. Build the signature domain locally.
2. **RPC and canonical chain.** Require `eth_chainId = 1`; read transaction,
   receipt, block header and finalized head. Match all hashes, numbers, indices,
   successful status and canonical finalized block. Missing finalized/archive
   support is incomplete; confirmation counts alone are not finality. Verification
   head/time are local results, not trusted certificate assertions. Reread the
   canonical hash before completion to detect a reorg during verification.
3. **Target and code.** Support only direct top-level `to = pool` calls with exact
   selector/ABI `withdraw(Withdrawal,Groth16Proof,uint256[6])`. Strictly decode proof
   and signals; reject ambiguous/trailing calldata under decoder policy. Historical
   code/protocol/ASSET/SCOPE and verifier addresses/hashes must match deployment
   pins. Events from another contract cannot substitute. Router/multicall/internal
   withdrawals outside this pattern are unsupported; events alone do not supply
   missing calldata. No new contract is needed.
4. **Withdrawal and payout.** Match the exact pool `Withdrawn` locator with decoded
   recipient, relayer, gross and fee. Deadline must match and be valid at block
   time. Signal order is `[newCommitmentHash, existingNullifierHash, withdrawnValue,
   stateRoot, ASPRoot, context]`: compare gross/R at indices 2/4 and event hashes/
   commitments internally at 1/0; recompute `computeContext(SCOPE,w)` at 5. Do not
   export state root, nullifier hash, new commitment or proof. A successful pinned
   runtime receipt establishes accepted proof/token transfer calls, not off-chain
   origin or current recipient balance. Deposit/ragequit/failed/pending/fictitious
   transactions do not pass.
5. **Replay the pre-withdrawal root ring.** Read every canonical `ASPRootUpdated`
   from deployment to **immediately before the withdrawal transaction**, ordered
   by `(blockNumber, transactionIndex, logIndex)`. Replay all posts into a 16-slot
   ring; identical-root posts still consume slots. Direct withdrawal checks roots
   before external token transfers, so the pre-transaction boundary is appropriate.
   Later transactions in the same block do not count. End-of-block/current getters
   are not execution-time snapshots. R must be present then, not necessarily today.
   The receipt proves the execution guard; ring replay cross-checks history.
6. **Choose publication deterministically.** Select the latest R-valued publication
   in that pre-withdrawal ring. The supplied locator, root, exact cid, successful
   receipt, canonical header and ordering must match it. Do not pick a favorable
   older cid or a post-withdrawal record. The circuit binds a member root, not its
   recipe metadata; the claim concerns the selected public record, not a circuit
   choice between multiple cids yielding R.
7. **Historical publisher.** Replay `ASPPostmanUpdated` from constructor through
   the position immediately before publication; it must match the asserted
   publisher. Today's owner/postman and `tx.from` are not substitutes for historical
   `msg.sender`, especially for contracts/Safes. A verified immutable runtime's
   successful root event passed `onlyPostman`; role replay and guard establish
   authorization. Direct `tx.from` can be an extra check; an internal publisher
   call is not invalid merely because another EOA originated the transaction.
   Missing role/creation logs are incomplete. Respect same-block log order;
   optional traces are not Hylsia server evidence.
8. **Rebuild the historical recipe.** Use complete pool events through publication,
   including withdrawal leaves to detect state-tree gaps. Use `parseRecipe` and
   `checkRoot({root,cid,events,at})` at publication, not `verifySet` over future
   history. Rebuild considered deposit labels minus excluded indices using a
   depth-20 Poseidon tree. Change leaves are not new association-set deposits.
   Enforce consideration floors, nondecreasing n and no downgrade to open policy.
   Match parsed policy version; certificate v1 supports policy 1 only. Check
   snapshot block/time consistency and reject future snapshots. Delay/confirmation/
   exclusion metadata remains operator claims; today's configuration or private
   exclusion file cannot reconstruct historical truth.
9. **Signature and challenge.** Compare the independently retained active challenge,
   TTL and verifier ID; hash all typed data and locally recover the signer.
   Require `recipient == attestation.recipient == signer`. Check supported account
   class against finalized state; code/delegation is unsupported, not replaced by
   an owner's EOA signature. This attests recipient control, not note ownership.
10. **Result and nonce consumption.** Display individual results, boundaries, RPC
    and finalized head. Only after all passes, atomically consume the verifier's
    nonce. Reuse refuses new acceptance, while historical facts can still display.
    No Hylsia callback, telemetry or server certificate storage is involved.

As [screening.ts](../../shared/privacy/screening.ts) explains, the root binds the
member list, not snapshot time/block, delay, confirmations or the distinction
between excluded and not considered. Matching event cid proves **what the
publisher posted**, not every external assertion's truth. Display **Root membership
recipe matches** separately from **Operator screening claims — not independently
audited**.

An RPC can consistently lie about receipts, code, logs and finalized headers.
Independence from the **Hylsia API** still trusts the verifier's Ethereum view.
Self-hosting or independent cross-checks reduce reliance; two agreeing RPCs do not
prove consensus. Consensus-root-verified light-client/receipt inclusion proofs
are outside v1. Do not call v1 fully trustless.

## 5. Level 2 — proposal only

### Option A: disclose note/deposit openings to one verifier

A note opening requires value, label and commitment-opening secrets. Labels and
commitments identify deposit events, breaking deposit–withdrawal separation.
Revealing spend secrets can let a verifier build a new eligible proof and pay
itself while the note remains unspent. Context binding does not protect a note
whose secrets are disclosed.

| Disclosed data | Disclosure and capability |
| --- | --- |
| Deposit label/commitment/transaction only | Identifies origin, depositor, value/time; linking the chosen withdrawal still needs proof. No spend secret, but public exits sharing the label may correlate. |
| Opening of an already spent note | Can match the public nullifier hash to its spending withdrawal. Cannot respend it, but one opening does not prove an entire multi-hop path to a selected withdrawal. |
| Positive unspent/change-note opening | May confer private-spend capability. Original-depositor checks restrict public exit, not private theft by someone holding valid eligible secrets. |
| All change-path openings | Links deposit, intermediate withdrawals, remaining balance and recipients. One opening need not derive the next hop's secrets, but explicit chain disclosure supplies those links. |
| Seed/master keys | May expose other historical/future notes. Never include in a certificate. |

Proving a path to W from spent openings requires reconstructing every step's
old-nullifier hash, new commitment, next opening and inherited label. The first
opening alone is insufficient. Never request current unspent change as balance
proof or a seed to automate the chain. Even spent-input disclosure can expose
intermediate transactions and reveal change balances arithmetically. Encrypted
sharing cannot stop the recipient from copying or misusing it. Hylsia would not
intermediate. This option is **not recommended for the product** and was not
implemented in Phase B.

### Option B: a separate ZK relation between deposit D and withdrawal W

An off-chain proof could bind D/W publicly while hiding openings. It still reveals
the D–W relation to the verifier: ZK hides secrets, not the public statement.
Private challenge-bound delivery does not guarantee nontransferability.

This needs a new circuit/version, authenticated origin/end chain facts, commitment/
nullifier/value conservation, shared label, pool/token/chain context and sufficient
intermediate authentication. ASP membership alone does not bind a label to W's
proof. Linking witnesses needs separate cryptographic design, such as recursive
verification or per-hop provenance; hidden labels cannot simply be read from W's
public signals. Per-hop witnesses/constraints grow with paths/hops. Fixed bounds
need length-hiding padding; recursion adds complexity. Feasibility, benchmarks,
review and setup/ceremony analysis precede credible cost/time estimates. No numeric
estimate is justified without a prototype. A separate local verifier need not
change the existing pool/key, but its artifacts/trust model are independent.
No new circuit, key, proof, deployment or migration was part of this task.

**Recommendation:** implement level 1 after design approval; do not export level 2
openings. Specific deposit-link demands require a separately approved Option B
project. Level 1 honestly proves policy membership at withdrawal, not a selected
deposit origin.

## 6. Threats and result behavior

| Threat | Check/mitigation | Disclosed limitation |
| --- | --- | --- |
| Forged JSON/changed fields/PDF | Strict schema, complete typed-data binding and receipt/log/calldata/cid/code rechecks | PDF alone proves nothing; signature alone does not establish chain facts. |
| Claiming another person's public transaction | Recipient signs verifier challenge | Recipient control, not depositor identity. |
| Cross-verifier replay | Signed random nonce, verifier ID and expiry matched independently | File-supplied verifier ID is not an expected challenge. |
| Same-verifier/cross-device replay | Atomic shared nonce ledger | Browser-local storage alone cannot guarantee cross-device single use. |
| Dishonest RPC/omitted logs | Chosen node, canonical hashes/finality/code/history checks | Consistency is not honesty; missing history is incomplete. |
| Root eviction/later exclusion | Historical 16-slot ring including duplicate posts | Historical claim only, not current screening. |
| Same root/different cid | Latest pre-withdrawal R publication, exact locator/cid | Circuit binds R, not the narrative. |
| Publisher rotation/contract publisher | Historical role replay and pinned guard | Today's owner or origin transaction sender is insufficient. |
| Downgrade/unknown policy | Historical `checkRoot`, policy 1 only | Legacy/open policy is not screened v1. |
| Reorg/same-block ordering | Canonical finalized hashes, pre-transaction ring, hash reread | Pending/unfinalized means incomplete. |
| Creation/verification metadata | No Hylsia API/analytics, explicit RPC/signing consent, local export | Providers and recipients may correlate IP/timing/recipient. |
| Small set/distinct amount | Disclosure preview and small-set warnings | No new private selector, but public inference remains. |
| Malicious import/exhaustion | Bounds, duplicate/unknown-key rejection, text rendering, cancellation, no URL loads | Generic rejection without echoing content. |
| Fake cache/activity | Local data is a hint; chain/signature checks remain | A log or JSON does not confer recipient control. |
| Unsupported recipient signing | No depositor substitute | Chain facts may pass while challenge attestation remains unverified. |
| Level 2 spend disclosure | No opening/seed export in level 1 | Option A is separate and not recommended. |

## 7. Proposed UI copy (en-US)

| Location/status | Copy |
| --- | --- |
| My vault button | **Create funds origin certificate** |
| User explanation | “Show that this private withdrawal was accepted against a published association-set root. This does not prove that funds are absolutely clean or identify the original deposit.” |
| Disclosure preview | “This file contains the public withdrawal amount, recipient, transaction, screening record and your verifier's challenge. It does not contain your seed, note secrets or a selected deposit link. Sharing it can reveal your relationship with the verifier.” |
| Inference warning | “This association set is small. Public amounts and timing may still identify a likely deposit.” |
| Challenge input | “Paste the challenge provided by your verifier. Confirm the verifier identity and expiry before signing.” |
| Signature CTA | **Sign certificate with recipient wallet** |
| Before wallet prompt | “Sign an off-chain message for this verifier. This requests no token approval or on-chain transaction. Your wallet provider may observe the signing request.” |
| Unsupported recipient | “The withdrawal recipient cannot provide a supported signature here. Do not sign with the depositing wallet as a substitute.” |
| Ragequit | “This transaction is a public exit (ragequit). It does not prove association-set membership and cannot receive this certificate.” |
| Public page | **Verify a funds origin certificate** |
| Verifier input | “Paste JSON or choose a local file. Enter the challenge you issued independently. The file's own nonce is not your expected challenge.” |
| RPC disclosure | “Only the RPC you choose receives public chain lookups. It can see the transaction and your IP address. The certificate, signature and challenge are not uploaded to Hylsia.” |
| Button | **Verify using this RPC** |
| Root result | **Root membership recipe matches** |
| Policy result | **Operator screening claims — not independently audited** |
| Overall pass | **Verified for this challenge** — “Chain facts, root recipe and recipient signature match. This is not a guarantee of clean funds or current screening status.” |
| Historical-only | **Chain checks passed; recipient control not proven** |
| Missing data | **Verification incomplete** — “This RPC did not provide enough canonical history. No verified result was issued.” |
| Unknown format/policy | **Unsupported certificate or screening policy version** |
| Challenge mismatch/used | **Challenge rejected** — “The challenge does not match, has expired, or was already accepted.” |
| Generic failure | **Verification failed** — show the failing field/step without uploading or echoing the payload in logs. |
| Export | **Download JSON** · **Print / Save as PDF** |


Signature copy applies only to approved Phase B. Phase A neither opened wallets
nor requested signatures. Verifier pages add no automatic network switch or
connection prompt.

## 8. Phase B implementation and test plan

Separate pure parsing/typed-data construction, explicit single-RPC reading,
historical validation, local activity/rediscovery creation, challenge/result UI
and print styles. Reuse ABI, `computeContext`, `parseRecipe`, `checkRoot`, Poseidon
and decoding. The historical reader needs transaction indices, block hashes and
admin role events absent from the earlier pool cache. Do not change cache or
withdrawal semantics to equate current and historical checks.

Level 1 planned no new dependency: viem supplies ABI/typed-data/signature helpers,
and local browser JSON/print suffices. A strict parser must reject duplicates;
`JSON.parse` alone loses them. Any genuinely needed parser dependency would require
name/version/reason and audit review. No new proving engine is called.

| Test group | Acceptance criteria |
| --- | --- |
| Positive | Full/partial/change withdrawals share one schema without private-note classification. |
| Tamper | Alter every signed field; reject domain/schema/hash/recipe/signature mismatches and unsigned display claims. |
| Scope/action | Refuse wrong scope, deposit/public exit, failed/pending/forged transactions; mark unsupported router/internal patterns. |
| Root/policy | Never-posted/evicted root, missing history, wrong cid, old/future policy, lowered consideration, malformed/future-dependent recipe. |
| Historical order | Same-block posts on either side of withdrawal, repeated-root ring slots, role changes and post-withdrawal records. |
| Publisher | Correct historical publisher survives later rotation; missing/wrong roles fail/incomplete; contracts are not equated to `tx.from`. |
| Challenge | Wrong signer/nonce/verifier, expiry/future times, reuse, two-tab race, forged domain and unsupported contract recipient. |
| RPC | Wrong/inconsistent chain, receipt/header mismatch, reorg, absent archive/finality; fail closed, while consistent lies remain a trust limitation. |
| Export privacy | Recursive whitelist; no seed/note secrets, label, commitments, witness, vault ID or selected deposit locator; synthetic markers inspect files/URLs/queries/logs. |
| Network privacy | Capture fetch/HTTP/beacon/analytics/WebSocket; no Hylsia requests; allowlisted RPC reads only after consent; no raw payload/nonce/signature upload or imported resource loads. |
| Signature/print | Export/import digest agreement and validated human display without external printing service. |
| Optional E2E | Owned Anvil: matching real proof, deposit → ASP → partial/change withdrawals → certificate → verification; public fixture signatures, no mainnet fork/broadcast. |

Fixtures must not weaken production scope: use isolated test injection rather
than URL flags accepting arbitrary chains/pools. No user notes or secrets are used.
After implementation run application/script checks, tests, build and artifact
checks, plus `npm run zk:v2:e2e` if certificate E2E is added. Phase A's existing
application suite cannot validate a feature not yet implemented.

## 9. Source basis and decisions before Phase B

| Reviewed source | Design relevance |
| --- | --- |
| Historical `readme.txt` and [SECURITY.md](../../SECURITY.md) | Disclosure boundaries, ASP/setup assumptions and metadata |
| [screening.ts](../../shared/privacy/screening.ts) | Inline recipe grammar, root binding, historical `at`, `rootRecordOf` and ring |
| [associationSet.ts](../../shared/privacy/associationSet.ts) | Local current-root withdrawal checks, distinct from historical certificate checks |
| [PrivacyProvider.tsx](../../client/src/privacy/PrivacyProvider.tsx) | Client/root checks, activity and withdrawals |
| [ERC-20 v2 pool](../../contracts/src/v2/PrivacyPoolV2ERC20.sol) | Selector/guards/signals, payout, root ring, role events and public exit |
| [Withdrawal circuit](../../circuits/v2/withdraw.circom) | Inherited label, conservation and context; reviewed read-only, release pins unchanged |
| [V2 notes](../../shared/privacy/v2/notes.ts), [indexer](../../shared/privacy/indexer.ts), [activity](../../client/src/privacy/activityStore.ts) | Hop derivation, rediscovery and encrypted storage, never exported |
| [context.ts](../../shared/privacy/context.ts) | Recipient/relayer/fee/deadline/scope binding |

Decisions required at the design checkpoint:

1. Limit level 1 to historical receipt/member-recipe facts and recipient control
   for a challenge, without clean-funds, depositor-ownership or current-screening
   assertions.
2. Start with EIP-712, EOA recipient, direct pool calls and policy v1. ERC-1271,
   custodial recipients and internal withdrawal routes require separate work.
3. Use a 15-minute challenge TTL, authenticated verifier identity and verifier-owned
   single-use ledger. No cross-device replay guarantee without a shared ledger.
4. Accept disclosed minimal public RPC lookups and exempt these workspaces from
   global Hylsia polling. Literal zero data to hosted RPC cannot provide chain reads.
5. Keep level 2 as a proposal, without opening exports or new circuits/keys/proofs.
   Browser print suffices; no new dependency was planned.

Phase A required no user transaction signature. Recipient challenge signing was
planned only for approved Phase B and is off-chain. This certificate feature did
not prepare earlier Phase 1 `setASPPostman`/`transferOwnership` transactions.

## 10. Phase A verification (historical)

Checks reran on **26 November 2026 (WITA)** after the design document:

| Command/check | Result |
| --- | --- |
| `npm run check` | Passed, exit 0 |
| `npm run check:privacy-scripts` | Passed, exit 0 |
| `npm test` | **924 tests / 71 files passed**, exit 0, 20.20 seconds; loopback serverless tests used permission outside the sandbox |
| `npm run build` | Client, Node and serverless API passed; existing annotation/>500 kB chunk warnings |
| `npm run check:artifacts` | 17 tracked frozen SHA-256 hashes unchanged; 20 local-only entries excluded |
| Local links/template JSON | Source targets, JSON syntax and fixed scope passed; one v1 archive reference retained |
| `git diff --check` | Passed |

Expected negative RPC/exclusion fixtures emitted stderr, but final checks passed.
Build warnings were not errors. Phase A added this document and proposed disclosure
rules to historical `readme.txt`; earlier README/report changes were preserved.
Application, server, shared runtime, contract, circuit, package/lockfile and
deployment records were unchanged in that phase.

There were no new certificate tests, signature fixtures or E2E because implementation
was not yet authorized. The existing suite checked the pre-certificate repository.
`npm run zk:v2:e2e` was not run in Phase A. No merge, deployment, signature or
broadcast occurred. Work resumed after the user requested implementation.

## 11. Phase B implementation

### Feature access and implemented design

- **Funds origin certificate** appears in **My vault**, even when locked. Creation
  requires an unlocked idle vault and a confirmed Ethereum USDC private withdrawal
  in encrypted activity or local rediscovery. Other pools and public exits are
  not candidates.
- Opening `/pools/funds-origin/create` locks/unmounts the vault and transfers only
  public tx hash and UI source in memory. Seed, note/value/label/commitment/witness
  do not cross into the workspace. Reload drops selection; select again in My vault.
- Sidebar **Funds origin** opens `/pools/funds-origin`. Creator/verifier share
  `DashboardFrame`, desktop sidebar/mobile drawer, local page search, theme and
  Ethereum Mainnet/USDC context. `/create-origin` and `/verify-origin` retain the
  same layout.
- Direct verifier access needs no wallet/vault. Certificate routing precedes pool
  wallet/vault/API providers. There is no Hylsia polling, analytics, debug collector
  or external font load. Local Inter, Space Grotesk and JetBrains Mono include OFL
  notices. Initially the header asked for explicitly selected MetaMask/Rabby only,
  without auto-reconnect, balances/ENS, signatures or transactions; see the later
  shared-session update below. Form signing remains a separate user action.
  The global Manus preview runtime was removed because its parent-frame channel
  lacked a privacy-route gate.
- Creator: chain read/review → fresh challenge → explicit recipient signing → local
  signature verification → JSON/print. The assistant signs no user certificate.
  Tests use public Anvil keys; the feature requests no token approval or transaction.
- Verifier: strict parse → independent expected challenge/signature → chosen RPC →
  canonical finalized receipt/calldata/event/pinned identity → historical root ring
  and publisher → recipe rebuild → atomic nonce acceptance. Entire chain-derived
  payload is compared; a valid signature over false chain fields is still refused.
- Scope remains fixed chain/pool/token, EOA recipient, direct withdrawal and policy
  v1. Contract/delegated recipients and routed/internal calls are unsupported.
  No URL/config option changes production scope.
- TTL is at most 15 minutes. Parties authenticate verifier identity themselves.
  Web Locks make local nonce+verifier digest/expiry acceptance atomic. There is no
  Hylsia ledger. Other devices need shared coordination; storage clearing/rollback
  weakens operational single use.
- Lookups require privacy consent plus Read/Verify, never input-change requests.
  RPC URL stays in memory; transport omits cookies, redirects and referrers. Only
  chain/transaction/receipt/block/code/log/call reads are allowed. Raw certificate,
  challenge and signature are not uploaded; needed public locators remain visible.
- Browser **Print / Save as PDF** hides controls and prints validated facts. JSON
  is required for independent verification; print/digest alone is not proof.
  No new dependency was added.

### Phase B files

| File | Change |
| --- | --- |
| `shared/privacy/originCertificate.ts` | Strict versioned whitelist, bounded duplicate-key-rejecting parser, challenge, EIP-712, signatures and export |
| `shared/privacy/originVerification.ts` | Historical selected-RPC receipt/calldata/code checks, root ring, roles, recipe and acceptance |
| `client/src/privacy/originRpc.ts` | Explicit read-only endpoint, no cookies/referrer/redirect or API fallback |
| `client/src/privacy/originLedger.ts` | Durable local digest/expiry ledger, Web Locks and fail-closed acceptance |
| `client/src/privacy/originHandoff.ts` | Local candidates and memory-only tx-hash/UI-source handoff |
| `client/src/privacy/originSigning.ts` | Recipient-triggered account/chain checks and typed-data signing, no transactions |
| `client/src/components/privacy/OriginCertificateCard.tsx` | Vault entry and locked/busy/no-withdrawal guards |
| `client/src/components/pools/PoolsShell.tsx`, `client/src/components/privacy/OriginDashboardShell.tsx` | Shared frame/sidebar/search and certificate controls without API queries |
| `client/public/fonts/`, `THIRD_PARTY_NOTICES.md` | Shared local fonts and upstream OFL notices |
| `client/src/pages/OriginCertificate.tsx` | Creator/verifier, import, challenge, consent, results and JSON/print |
| `client/src/pages/Vault.tsx` | Certificate card integration |
| `client/src/App.tsx` | Certificate routes before pool providers; mode-change reset |
| `client/src/areas.ts` | Privacy/no-analytics classification |
| `client/src/privacy/evmWallets.ts` | Explicit MetaMask/Rabby provider selection reuse |
| `client/src/index.css` | Shared fonts and dashboard-hiding print styles |
| `client/index.html` | Remove eager external font links/preconnect |
| `client/public/__manus__/debug-collector.js` | No certificate-route recording or transmission |
| `vite.config.ts` | Collector gates/drop rules and removal of global preview channel |
| `server/privacy/originCertificate.test.ts` | Chain/crypto, tamper/replay/history/scope/privacy/transport/ledger and SSR tests |
| `server/privacy/originCertificate.e2e.test.ts` | Opt-in owned-Anvil final-key partial/change proofs, fixture signing and historical verification |
| `server/privacy/areas.test.ts` | Route/provider isolation regressions |
| `README.md`, historical `readme.txt` | Feature routes, workflow, limits and results |
| `SECURITY.md`, this document | Threat/trust and replay/RPC/signature boundaries; implementation report |

Contract/circuit source, deployed proving keys/verifiers, deployment records and
dependencies were unchanged. Local replacement records exist **only inside isolated
Vitest mocks**. Anvil uses local pool/token and unchanged final artifacts;
production keeps fixed allowlists and mainnet pins.

### Verification and limits

The five main commands reran after dashboard integration on **26 November 2026**.
The proof/E2E results below passed earlier that day, before layout changes, and
were not repeated just for that UI change.

| Check | Result |
| --- | --- |
| Application/script type checks | Passed, exit 0 |
| `npm test` | **970 tests / 72 files passed**, one opt-in test/file skipped; 18.07 seconds |
| Targeted certificate tests | **46 passed**: dashboard/sidebar/header/scope/aliases and engine/crypto/history/privacy/ledger |
| `HYLSIA_ORIGIN_LOCAL_E2E=1 npm test -- server/privacy/originCertificate.e2e.test.ts` | **One E2E passed**, 22.29 seconds, two real final-key partial/change proofs, explicit fixture signatures and captured read-only HTTP |
| `npm run zk:v2:e2e` | Disposable local deployment, real relayed proof, public exit, encrypted backup and change recovery passed; no public chain |
| `npm run build` | Client (8.74 seconds), Node/serverless passed; existing annotation/chunk warnings |
| `npm run check:artifacts` | 17 tracked SHA-256 hashes unchanged; 20 local-only entries excluded |
| E2E artifact hashes | Manifest and withdrawal wasm/zkey/vkey matched final ERC-20 manifest |
| Emitted HTML/fonts | No `manus-runtime` or Google Fonts links; three local WOFF2 files/licenses match source |
| Links/template/archive/diff | Passed, including parseable JSON and retained v1 archive reference |

Browser host access was unavailable for the latest layout at that date. SSR proved
shared frame, active sidebar, header/search, fixed scope and aliases without pool
providers. Print styles hide dashboard/popovers, but screenshots, interactive
responsive checks and print dialogs were not validated in that session.

Captured E2E requests went only to the selected Anvil origin with `credentials:
omit`, without certificate payload/format, verifier ID, challenge times or
signature. Necessary public tx hashes, contracts/addresses and blocks remain in
lookups. Unit checks cover method allowlists, no redirects/referrer and refusal
of Hylsia/same-origin endpoints.

Resolved early failures: missing `WITHDRAW_VERIFIER` in a fixture ABI, overly
narrow URL state type, duplicate global log index and SSR without router. Targeted
and full reruns passed. Sandboxed Anvil initially failed to open a port (`EPERM`);
a loopback-permitted rerun passed. No final check failure remained.

The review found eager Google Fonts and an ungated global preview parent-frame
channel. Local fonts and removal of preview injection addressed those issues;
certificate routes retained provider isolation and collector/analytics gates.
No dependency was added.

The assistant created/signed no user/mainnet certificate. Certificates require no
on-chain transaction; recipient **off-chain EIP-712 signing** is an explicit user
action. Acceptance uses only public Anvil fixture keys.

To repeat the opt-in tests with Foundry and matching final artifacts:

```sh
HYLSIA_ORIGIN_LOCAL_E2E=1 npm test -- server/privacy/originCertificate.e2e.test.ts
npm run zk:v2:e2e
```

Default tests skip opt-in E2E so a unit checkout does not need compilers/Anvil/local
artifacts. Report E2E separately. It validates real local receipts/proofs and the
core engine, not user extensions, mobile interaction, print dialogs, host CSP or
exchange workflow. Native UI inspection stopped when browser access was unavailable;
no user wallet/signature was tested. SSR/core acceptance is not live extension
validation.

Residual risks include consistently dishonest RPC, single-operator setup, exclusion
quality, amount/timing correlation, signature/RPC metadata and cross-device nonce
coordination. Recipient signatures do not establish depositor/beneficial ownership.
No level 2 opening export, merge, hosting deployment or mainnet signing/broadcast
occurred in that phase.

## 12. Local Ethereum mainnet mode — 27 November 2026

The owner clarified that this feature must use mainnet contracts/data and that
hosting would be deployed separately by the owner. This work deployed no website
or new contract.

### Actual mainnet observations

Read-only chain-1 preflight checked the fixed USDC pool at finalized block
**26500701**. Pool and both verifier hashes matched the registry; asset, scope,
protocol and historical publisher were readable. One finalized withdrawal was
available; `readOriginPayload` verified canonical receipt/calldata, finality,
16-root ASP ring, publication-time publisher and v1 recipe. No certificate or
recipient signature was created for that user transaction. The report omits
payload, note, label, amount and recipient.

The default public RPC answered POST/Content-Type CORS. Local startup selected
`usdc` / chain `1` / `hylsia-pp-v2-erc20`. Public USDC-header `privacy.networks`
reported the correct available pool and capacity returned a chain-1 snapshot.
Automatic publication was off. This was not visual/extension validation; browser
host access remained unavailable.
[Full readiness evidence](../security/funds-origin-mainnet-readiness-2026-11-27.json).

### Running and using the feature

```sh
npm run dev:funds-origin:mainnet
```

Open the printed localhost URL. **Funds origin** opens verification. To create,
unlock/restore the matching Ethereum USDC vault in **My vault** and choose a
confirmed private withdrawal through its card. Localhost and production storage
are separate; restore the user's own encrypted backup when moving origins.
The assistant did not open user seeds/backups.

The verifier issues a fresh challenge; the recipient pastes it during creation
and approves off-chain MetaMask/Rabby signing. Verify against the independently
retained expected challenge. No token approval/new transaction is requested;
real extension signatures remain user actions and were not tested here.
Read-only preflight can be repeated without a signer:

```sh
npm run origin:mainnet:preflight
```

### Additional files and release hardening

| File | Change |
| --- | --- |
| `config/funds-origin-mainnet.env.example`, `package.json` | Public chain-1/USDC startup, preflight/packaging and disabled automatic publisher; no dependency change |
| `scripts/privacy/v2/origin-mainnet-preflight.ts` | Read-only pinned identity/history/withdrawal checks without dotenv, signer or raw RPC errors |
| `scripts/privacy/v2/package-funds-origin.ts`, `scripts/privacy/v2/package-private-fund.ts` | Shared prebuilt packaging, manifests, existing Private Fund command, secret-leak and integrity checks |
| `scripts/vite/siteSeo.ts`, `vercel.json` | Four certificate entry documents, rewrites and noindex/no-store/no-referrer; excluded from public sitemap |
| `server/_core/securityHeaders.ts` | Equivalent certificate privacy headers for Node hosting |
| Certificate/hosting/private-fund release tests | HTML, route/header and packaging regressions without activating Private Fund |
| `.gitignore`, `README.md`, historical `readme.txt`, readiness report | Ignore local release archives; separate public mainnet reads from user signatures |

### Validation and owner package

Application/script checks, tests, build and artifact checks passed: **973 tests /
72 files**, one opt-in skipped. Separate real-proof certificate E2E passed in
23.34 seconds using owned Anvil/public fixtures. `npm run check:prover:build`
passed v1, native ETH v2 and ERC-20 v2, including mutated-signal rejection.
**Seventeen tracked frozen files remained identical**, with 20 local-only entries
excluded. Existing build warnings remained.

The packaged Ethereum USDC build used:

```sh
VITE_PRIVACY_ENABLE_MAINNET_APP=true VITE_PRIVACY_CHAIN_IDS=1 VITE_PRIVACY_PROTOCOL=hylsia-pp-v2-erc20 VITE_PRIVACY_ASSET=usdc npm run build
npm run origin:package -- --out output/<new-release-directory>
```

Packages: `output/funds-origin-release-2026-11-27` and its `.tar.gz`. Packaging
verified **239 files**. Manifest SHA-256:
`b4e13b694c48958576e2c94abe6725f415fc8bfd0ec61b4247add4c0c8aa991a`;
archive SHA-256: `ff87f5c0acb9bf7bab1876b3cdb958e5206f4ca22576ce1b3507581e0334b9a9`.
No `.env`, key, vault or source checkout is included. At that historical check,
public hosting lacked the feature and capacity returned 404; owners needed a
matching API-first rollout. Vercel access is not needed for local mainnet reads.

No merge, hosting deployment, mainnet transaction, role change, artifact
regeneration or mainnet recipient signature occurred. The temporary HTTP dev
server was stopped after that check.

## Shared wallet session update — 29 November 2026

The EVM provider now lives once above the router. Pools, Stealth and Funds Origin
headers share the selected MetaMask/Rabby account. Navigation does not re-request
permission. Reload restores only a previously selected, still-authorized connector;
a fresh visitor does not trigger account access. Disconnect clears restoration
selection, and account/chain events update shared state.

Earlier wallet-provider isolation descriptions document the pre-update design.
Certificate processing remains separate from vault and pool API providers, never
reads balances/ENS automatically, and verification works disconnected. Signing
uses the header connection, revalidates its active account against the recipient
and requests a separate explicit signature.
