# Permissionless pool factories

The source now includes separate native ETH and ERC-20 factories and an unsigned transaction preparation tool.
These factories are **not deployed or independently audited**. No independently reviewed factory release is registered.
Existing mainnet pools, proving assets, deployment records and application activation are unchanged.

## Ownership and keys

`PrivacyPoolV2ETHFactory.createPool(publisher, minimumDeposit)` and
`PrivacyPoolV2ERC20Factory.createPool(asset, publisher, minimumDeposit)` make **the transaction caller** the new pool owner.
The publisher is selected explicitly. The factory deployer has no special rights over pools created by other users.
The factories have no owner, upgrade mechanism, fee, admin forwarding function or payable entry point. Deposits and
token approvals go directly to the selected pool in separate transactions. `creatorOf` records the original caller;
it does not change when that caller later transfers pool ownership. `PoolCreated` identifies the pool, caller, asset,
publisher, minimum and SCOPE.

Both verifier addresses, their code hashes, the release ID and the proving-manifest digest are fixed at factory
construction. Pool creation cannot supply replacement verifiers, and creation stops if either verifier's bytecode
changes. Every new pool has its own SCOPE bound to its address, chain and asset. The existing pool permissions remain:
the creator may stop new deposits, change the minimum or publisher, and transfer ownership; the publisher controls
private eligibility. Neither role has a privileged transfer of user funds. Original depositors can use `ragequit`
without ASP approval, with a valid ownership proof and the original depositing wallet, exposing the deposit link.
Issuer controls can still prevent ERC-20 transfers, including public exits.

Proving and verification keys are public artifacts. User seeds and note secrets remain in the existing local vault
and proof-generation flow; the factory and transaction planner never accept them. Setup entropy is a different secret.
These contracts do not lock, recover or destroy previously generated setup entropy. They do not repair the existing
single-operator setup. A proxy or malicious verifier can retain the same bytecode while changing behavior: hashing
bytecode is an integrity check, and review must establish that the pinned verifier is the exact generated, immutable
Groth16 implementation. Arbitrary factory/token addresses and release labels are not evidence of safety.

## Prepare transactions without a platform signer

```sh
npm run zk:contracts:build
npm run zk:v2:factory:prepare -- --help
```

Copy `config/pool-factory-deploy.example.json` or `config/pool-factory-create.example.json` into a new public request file
and replace **every placeholder** with the selected wallet and actual onchain configuration. Digests use `0x` plus
64 hexadecimal characters. The minimum is an unsigned integer string in wei for ETH or token base units for ERC-20.
For ERC-20 creation, set `kind` to `erc20` and add `asset`; ETH requests must omit `asset`. There is no per-user setup.
Reusing a ceremony requires the same reviewed circuit and public-input layout.

For an owned local Anvil only:

```sh
npm run zk:v2:factory:prepare -- \
  --request /tmp/my-pool-request.json \
  --rpc-url http://127.0.0.1:8545 \
  --out /tmp/my-pool-transaction.json \
  --local-dev
```

The planner validates the chain, reads dependency code and factory configuration at one block, and estimates the
transaction's execution. Factory deployment additionally links both Poseidon libraries and checks the exact build.
It writes a **new** JSON file containing the unsigned wallet transaction, expected configuration and simulation block.
No environment file or signing key is loaded; nothing is broadcast. It rejects secret/approval fields in requests
and refuses to overwrite an existing output. The wallet must use the specified `from` and chain, re-simulate at
signing time, and pay gas. Confirm the successful receipt and the creation event before using a pool. A simulation
does not reserve an address or guarantee future execution. For a contract wallet, the caller of `createPool` is that
contract wallet, so its address becomes owner; construct and simulate its wallet-specific execution separately.

The development flag requires literal HTTP loopback (`127.0.0.1` or `[::1]`), chain ID 31337/31338 and `anvil_nodeInfo`.
It cannot enable a public-chain deployment. Public preparation requires a matching entry in
`REVIEWED_FACTORY_RELEASES` in `shared/privacy/poolFactory.ts`; that registry is empty. Existing single-operator
authorizations and environment readiness flags do not bypass this boundary. Approved public creation also requires
the exact receipt-reconciled factory address and runtime hash. Reviewed verifier and Poseidon addresses/code hashes
are checked, together with the release and manifest pins. Newly created pools are not automatically trusted or
added to the hosted app, ASP or relayer; their exact deployment and artifact bindings require separate integration.

## Local verification

```sh
forge test --root contracts --match-contract PrivacyPoolV2FactoryTest -vv
npx vitest run server/privacy/poolFactory.test.ts
npm run zk:v2:factory:e2e
```

The E2E owns a disposable Anvil, uses clearly marked **development** verifiers and public local test accounts, prepares
and executes unsigned ETH/ERC-20 factory deployments and pool creations, then exercises a factory-created native pool
with real Groth16 proofs. It covers encrypted backup restoration, duplicated deposits with independent nullifiers,
wallet-approved ASP publication, relayed withdrawal, public exit, change recovery and a self-paid final withdrawal.
The ERC-20 factory permission/accounting tests are separate; the existing final-key ERC-20 tests remain intact.
No external chain is contacted and the local run does not establish independent ceremony participation or an audit.

## Independent release work

1. Publish source and reconcile it with the existing deployed contracts; preserve the single-operator disclosure.
2. Audit circuit constraints, contract accounting, factory/library integrity, ownership, ASP exits and client recovery.
   Fix findings and freeze the final circuit before its final phase-2 ceremony.
3. Have independent participants verify the circuit and contribute to **both** circuit-specific ceremonies using
   `mainnet-ceremony.md`. Preserve and verify transcripts. Names/counts alone do not prove independence or deletion.
4. Bind generated verifiers and proving artifacts to the exact reviewed release, then review the final factory build
   and rerun real-proof, wallet and operator checks. Only actual review evidence may populate the factory registry.
5. Prepare and sign a new factory deployment with the user's wallet. Reconcile receipts, runtime, libraries and
   constructor configuration before recording its address/hash as an approved factory. Preserve transaction evidence
   and reconcile ambiguous broadcasts rather than sending them again automatically.
6. Integrate exact new pool deployments and services explicitly, publish the audit/remediation report, and provide an
   exit/redeposit migration plan. Existing immutable pools cannot switch verifier addresses in place.

Factory deployment does not enlarge an anonymity set. A pool used by one depositor offers little practical unlinkability;
shared pools per asset/community should be considered before creating a separate pool per person.
