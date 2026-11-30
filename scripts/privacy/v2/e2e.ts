import { PRIVACY_POOL_V2_ABI } from "../../../shared/privacy/v2/abi";
/** Local v2 app/server acceptance. Own Anvil only; no public RPC, owner key or mainnet transaction path. */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEther,
  zeroAddress,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvilKey } from "../anvilKeys";
import { forgeChildEnv } from "../deploymentRecords";
import { anvil } from "../../../shared/privacy/chains";
import {
  buildStateTree,
  fetchPoolEvents,
  privateBalance,
} from "../../../shared/privacy/indexer";
import { computeContext, computeScope } from "../../../shared/privacy/context";
import { protocolRuntime } from "../../../shared/privacy/runtime";
import { V2_PROTOCOL, V2_ETH_PROTOCOL } from "../../../shared/privacy/protocols";
import { V2_DEV_KEY_PINS } from "../../../shared/privacy/v2/devKeyPins";
import { proveWithdraw, proveCommitment } from "../../../shared/privacy/prover";
import { buildAssociationProof } from "../../../shared/privacy/associationSet";
import { createArtifactLoader } from "../../../client/src/privacy/artifacts";
import { publishWalletRoot } from "../../../client/src/privacy/publishRoot";
import type { PoolRef } from "../../../client/src/privacy/config";
import { networkById } from "../../../shared/privacy/networks";
import { loadV2DevelopmentAssets } from "../../../server/privacy/devArtifacts";

import { DEPLOYMENTS } from "../../../shared/privacy/deployments";
import { contentId } from "./release-policy";
import { prepareFactoryTransaction } from "./prepare-factory";
import { POOL_FACTORY_ABI } from "../../../shared/privacy/poolFactory";
import { assertFundingPlan, fundingFingerprint, type FundingPlan } from "../../../client/src/privacy/privateFund";
import { privateFundingCoverSize, privateFundingPrivacyBlocker } from "../../../client/src/privacy/privateFundWorkflow";
import { poolDeposits } from "../../../shared/privacy/guidance";
import { recipeLabels, memberPositions } from "../../../shared/privacy/screening";
import { submitReviewedWithdrawal } from "../../../client/src/privacy/submissionGuard";
import { EMPTY_FUNDING_JOURNAL, fundingDraftReady, saveDraft, submitFundingOnce, type FundingJournal } from "../../../client/src/privacy/fundingPolicy";
import { assertSourceFundingReceipt } from "../../../client/src/privacy/fundingReceipts";
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || !["--native-eth-local", "--factory-local", "--private-fund-local"].includes(args[0]))) throw new Error("Only --native-eth-local, --factory-local or --private-fund-local is supported");
const factoryLocal = args[0] === "--factory-local";
const privateFundLocal = args[0] === "--private-fund-local";
const nativeETH = args[0] === "--native-eth-local" || factoryLocal || privateFundLocal;
const protocol = nativeETH ? V2_ETH_PROTOCOL : V2_PROTOCOL;
const previousLocalRecord = DEPLOYMENTS[31337];
const root = path.resolve(import.meta.dirname, "../../..");
const runtime = protocolRuntime(protocol);
const port = Number(process.env.PRIVACY_V2_E2E_PORT ?? 8550);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid local v2 E2E port");
const rpc = `http://127.0.0.1:${port}`;
const client = createPublicClient({
  chain: anvil,
  transport: http(rpc, { retryCount: 0, timeout: 3000 }),
});
const wallet = (i: number) =>
  createWalletClient({
    chain: anvil,
    account: privateKeyToAccount(anvilKey(i)),
    transport: http(rpc),
  });
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
const record = `deployments/local/v2-e2e-${port}.json`;
const recordPath = path.join(root, "contracts", record);

async function main() {
  check(
    !fs.existsSync(recordPath),
    "A v2 E2E record already exists; reconcile it before retrying"
  );
  try {
    await client.getChainId();
    throw new Error("V2 E2E port already in use; choose an unused port");
  } catch (error) {
    if ((error as Error).message.includes("already in use")) throw error;
  }
  const child = spawn(
    "anvil",
    [
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--chain-id",
      "31337",
      "--silent",
    ],
    { stdio: "ignore" }
  );
  try {
    let started = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        started = (await client.getChainId()) === 31337;
        if (started) break;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check(started && child.exitCode === null, "Local Anvil did not start");
    const env = forgeChildEnv(process.env);
    delete env.PRIVACY_DEPLOYER_PRIVATE_KEY;
    env.PRIVACY_V2_NATIVE_ETH_LOCAL = nativeETH ? "true" : "false";
    env.PRIVACY_V2_FACTORY_LOCAL = factoryLocal ? "true" : "false";
    env.PRIVACY_ASP_POSTMAN = wallet(1).account.address;
    env.PRIVACY_V2_DEV_RECORD = record;
    execFileSync(
      "forge",
      [
        "script",
        "--root",
        path.join(root, "contracts"),
        "script/DeployV2Dev.s.sol:DeployV2Dev",
        "--rpc-url",
        rpc,
        "--unlocked",
        "--sender",
        wallet(0).account.address,
        "--broadcast",
        "--slow",
      ],
      {
        cwd: path.join(root, "contracts"),
        env,
        stdio: "pipe",
        maxBuffer: 1 << 24,
      }
    );
    const deployment = JSON.parse(fs.readFileSync(recordPath, "utf8"));
    const pool = deployment.pool as Address;
    check(
      deployment.protocol === protocol &&
        (await client.getCode({ address: pool })),
      "V2 local deployment failed"
    );
    const scope = computeScope(pool, 31337);
    check(BigInt(deployment.scope) === scope, "Local v2 scope mismatch");
    if (factoryLocal) {
      check((await client.readContract({ address: deployment.factory, abi: POOL_FACTORY_ABI, functionName: "creatorOf", args: [pool] })).toLowerCase() === wallet(0).account.address.toLowerCase(), "Factory took ownership instead of its caller");
      // Exercise the unsigned deployment and create planners using only this owned local wallet.
      for (const kind of ["eth", "erc20"] as const) {
        const creator = wallet(8);
        const factoryPlan = await prepareFactoryTransaction({ operation: "deploy", chainId: 31337, kind, from: creator.account.address,
          releaseId: "0x" + contentId({ purpose: "LOCAL-DEVELOPMENT-FACTORY", kind }),
          artifactManifestSha256: "0x" + contentId({ purpose: "LOCAL-DEVELOPMENT-ARTIFACTS", kind }),
          withdrawVerifier: deployment.withdrawVerifier, commitmentVerifier: deployment.commitmentVerifier,
          poseidonT3: deployment.poseidonT3, poseidonT4: deployment.poseidonT4 }, rpc, true);
        check(!factoryPlan.broadcast && !factoryPlan.independentlyReviewed, "Local preparation claimed independent review or broadcast");
        const sent = await creator.sendTransaction({ data: factoryPlan.transaction.data });
        const receipt = await client.waitForTransactionReceipt({ hash: sent });
        check(receipt.status === "success" && receipt.contractAddress, "Prepared factory deployment failed");
        let asset: Address | undefined;
        if (kind === "erc20") {
          const token = JSON.parse(fs.readFileSync(path.join(root, "contracts/out/PrivacyPoolV2ERC20.t.sol/ERC20TestToken.json"), "utf8"));
          const tokenTx = await creator.deployContract({ abi: token.abi, bytecode: token.bytecode.object });
          const tokenReceipt = await client.waitForTransactionReceipt({ hash: tokenTx });
          check(tokenReceipt.status === "success" && tokenReceipt.contractAddress, "Local factory token fixture deployment failed");
          asset = tokenReceipt.contractAddress!;
        }
        const poolPlan = await prepareFactoryTransaction({ operation: "create", chainId: 31337, kind, from: creator.account.address,
          factory: receipt.contractAddress, publisher: wallet(1).account.address, minimumDeposit: "0", ...(asset ? { asset } : {}) }, rpc, true);
        const creation = await creator.sendTransaction({ to: poolPlan.transaction.to, data: poolPlan.transaction.data });
        const created = await client.waitForTransactionReceipt({ hash: creation });
        check(created.status === "success", "Prepared pool creation failed");
        const poolLog = created.logs.find(log => log.address.toLowerCase() === receipt.contractAddress!.toLowerCase() && log.topics.length === 4);
        check(poolLog, "Factory creation event missing");
        const createdPool = ("0x" + poolLog!.topics[1]!.slice(-40)) as Address;
        check((await client.readContract({ address: createdPool, abi: PRIVACY_POOL_V2_ABI, functionName: "owner" })).toLowerCase() === creator.account.address.toLowerCase(), "Prepared pool has wrong owner");
        check((await client.readContract({ address: receipt.contractAddress!, abi: POOL_FACTORY_ABI, functionName: "creatorOf", args: [createdPool] })).toLowerCase() === creator.account.address.toLowerCase(), "Prepared pool creator not recorded");
      }
    }
    if (nativeETH) {
      // In-memory metadata for this owned local chain only. Development keys remain explicitly local.
      DEPLOYMENTS[31337] = {
        chainId: 31337, protocol, pool, scope: scope.toString(), deployBlock: "0", minDepositWei: "0",
        owner: wallet(0).account.address, aspPostman: wallet(1).account.address,
        withdrawVerifier: deployment.withdrawVerifier, commitmentVerifier: deployment.commitmentVerifier,
        releaseId: contentId({ purpose: "LOCAL-DEVELOPMENT-ONLY", protocol, pool }),
        artifactManifestSha256: contentId({ purpose: "LOCAL-DEVELOPMENT-ONLY", keys: V2_DEV_KEY_PINS }),
        vkeySha256: { ...V2_DEV_KEY_PINS },
      };
    }
    Object.assign(process.env, {
      PRIVACY_PROTOCOL: protocol,
      PRIVACY_CHAIN_IDS: "31337",
      PRIVACY_RPC_URL_31337: rpc,
      PRIVACY_POOL_ADDRESS_31337: pool,
      PRIVACY_RELAYER_PRIVATE_KEY_31337: anvilKey(2),
      PRIVACY_ASP_POSTMAN_PRIVATE_KEY_31337: nativeETH ? "" : anvilKey(1),
      PRIVACY_ASP_AUTO_PUBLISH_SECONDS: "0",
      PRIVACY_ASP_INCLUSION_DELAY_SECONDS_31337: "0",
    });
    delete process.env.PRIVACY_ASP_EXCLUSIONS_FILE;
    delete process.env.PRIVACY_ASP_EXCLUSIONS_JSON;
    if (nativeETH) delete process.env.PRIVACY_ASP_POSTMAN_PRIVATE_KEY;
    const asp = await import("../../../server/privacy/asp");
    const relayer = await import("../../../server/privacy/relayer");
    const seed = runtime.generateSeed();
    const file = JSON.stringify(
      await runtime.encryptSeed(seed, "v2-local-e2e-password")
    );
    const restored = await runtime.decryptSeed(
      runtime.parseBackup(file),
      "v2-local-e2e-password"
    );
    const keys = runtime.deriveMasterKeys(restored);
    const prepared = runtime.prepareDeposit(keys, scope, -1);
    check(
      prepared.recoveryNonce !== undefined,
      "V2 deposit is missing recovery nonce"
    );
    // Two independent wallets intentionally submit the same pair: neither deposit may consume the other's nullifier.
    for (const depositor of [wallet(3), wallet(4)]) {
      const hash = await depositor.writeContract({
        address: pool,
        abi: PRIVACY_POOL_V2_ABI,
        functionName: "deposit",
        args: [prepared.precommitment, prepared.recoveryNonce!],
        value: parseEther("1"),
      });
      check(
        (await client.waitForTransactionReceipt({ hash })).status === "success",
        "V2 deposit failed"
      );
    }
    // An independent-seed participant on this owned local chain. Own duplicate notes provide no privacy cover.
    const otherParticipantValue = privateFundLocal ? parseEther("1") : 0n;
    if (privateFundLocal) {
      const otherKeys = runtime.deriveMasterKeys(runtime.generateSeed());
      const other = runtime.prepareDeposit(otherKeys, scope, -1);
      const tx = await wallet(8).writeContract({ address: pool, abi: PRIVACY_POOL_V2_ABI, functionName: "deposit",
        args: [other.precommitment, other.recoveryNonce!], value: otherParticipantValue });
      check((await client.waitForTransactionReceipt({ hash: tx })).status === "success", "Independent participant fixture deposit failed");
    }
    if (nativeETH) {
      const unsigned = await asp.publishBehindRoots();
      check(unsigned.results.some(result => result.status === "no_key"), "Native local server unexpectedly has a publisher signing key");
      const snapshot = await asp.getScreenedSet({ chainId: 31337, fresh: true });
      const published = await publishWalletRoot({
        ref: { chainId: 31337, pool, protocol, network: networkById(31337)! } as PoolRef,
        events: snapshot.events, screening: asp.screeningOf(snapshot), client,
        getWallet: async () => wallet(1),
      });
      check(published && (await client.waitForTransactionReceipt({ hash: published })).status === "success", "Wallet-signed native eligibility publication failed");
      await asp.getScreenedSet({ chainId: 31337, fresh: true });
    } else {
      const publication = await asp.publishBehindRoots();
      check(publication.results.some(r => r.status === "published"), "V2 publisher did not publish");
    }
    const events = await fetchPoolEvents(
      client,
      pool,
      0n,
      await client.getBlockNumber({ cacheTime: 0 }),
      { protocol }
    );
    const notes = runtime.discover(keys, scope, events).notes;
    check(
      notes.length === 2 && notes[0].nullifierHash !== notes[1].nullifierHash,
      "V2 duplicated deposits share a spend nullifier"
    );
    const state = buildStateTree(events);
    const association = await buildAssociationProof({
      events,
      label: notes[0].label,
      currentRoot: await client.readContract({
        address: pool,
        abi: runtime.abi,
        functionName: "currentASPRoot",
      }),
      isKnownRoot: root =>
        client.readContract({
          address: pool,
          abi: runtime.abi,
          functionName: "isKnownASPRoot",
          args: [root],
        }),
    });
    const stateProof = state.proof(notes[0].leafIndex);
    const next = runtime.nextSecrets(keys, scope, notes[0]);
    const quote = (await relayer.getQuotes()).quotes[0];
    check(quote.available, "V2 relayer is unavailable");
    if (!quote.available) throw new Error("No v2 quote");
    const amount = parseEther("0.4");
    const minimumFee = BigInt(quote.minFeeWei);
    const fee =
      (amount * BigInt(quote.feeBps)) / 10000n > minimumFee
        ? (amount * BigInt(quote.feeBps)) / 10000n
        : minimumFee;
    const withdrawal = {
      recipient: wallet(5).account.address,
      relayer: quote.relayer!,
      fee,
      deadline: BigInt(quote.expiresAt),
    };
    const bundle = loadV2DevelopmentAssets(root);
    const loader = createArtifactLoader(
      { protocol: V2_PROTOCOL, vkeySha256: V2_DEV_KEY_PINS },
      async url => {
        if (url === "/zk-v2-dev/manifest.json")
          return Response.json(bundle.manifest);
        const bytes = bundle.files.get(url.slice("/zk-v2-dev/".length));
        return bytes
          ? new Response(bytes.slice())
          : new Response(null, { status: 404 });
      }
    );
    const proof = await proveWithdraw(
      {
        withdrawnValue: amount,
        stateRoot: state.root,
        ASPRoot: association.root,
        context: computeContext(scope, withdrawal),
        label: notes[0].label,
        existingValue: notes[0].value,
        existingNullifier: notes[0].nullifier,
        existingSecret: notes[0].secret,
        newNullifier: next.nullifier,
        newSecret: next.secret,
        stateSiblings: stateProof.siblings,
        stateIndex: stateProof.index,
        ASPSiblings: association.siblings,
        ASPIndex: association.index,
      },
      await loader.loadArtifacts("withdraw")
    );
    // A local bridge-recipient fixture: real pool, ASP root, proof and relayer transaction.
    // No public bridge call or simulated claim of Polymarket credit. Public route creation remains mainnet-only.
    const bridgeBefore = await client.getBalance({ address: withdrawal.recipient });
    const reviewedAt = Date.now();
    const fundingIntent = { chainId: 31337, pool, poolKey: `31337:${pool}`, token: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" as Address,
      decimals: 18, noteKey: notes[0].commitment.toString(), amountWei: amount, feeWei: fee, via: "relayer" as const, wallet: wallet(6).account.address };
    const fundingPlan: FundingPlan = { intent: fundingIntent, fingerprint: fundingFingerprint(fundingIntent), recipient: withdrawal.recipient,
      createdAt: reviewedAt, expiresAt: reviewedAt + 300_000,
      quote: { quoteId: "LOCAL-BRIDGE-RECIPIENT-FIXTURE", estInputUsd: 1000, estOutputUsd: 999, estToTokenBaseUnit: "999000000", estCheckoutTimeMs: 0 } };
    const fundingContext = { chainId: 31337, pool, recipient: withdrawal.recipient, amountWei: amount, feeWei: fee, via: "relayer" as const };
    const assertPrivacy = (coverOverride?: number, destination = fundingIntent.wallet, quotedRelayer = quote.relayer!, bridgeRecipient = withdrawal.recipient) => {
      if (!privateFundLocal) return;
      const own = { labels: new Set(notes.map(note => note.label)), addresses: new Set([wallet(3).account.address.toLowerCase(), wallet(4).account.address.toLowerCase()]) };
      const labels = recipeLabels(events, association.recipe);
      check(labels, "Verified association-set recipe could not be rebuilt");
      const cover = privateFundingCoverSize(poolDeposits(events, null, own), memberPositions(events, labels!), amount);
      check(cover === 1, "Own duplicate notes were counted as independent privacy cover");
      const problem = privateFundingPrivacyBlocker({ cover: coverOverride ?? cover, destination, sourceAddresses: own.addresses, relayer: quotedRelayer, bridgeRecipient });
      if (problem) throw new Error(problem);
    };
    if (privateFundLocal) {
      for (const problem of ["no-cover", "source-reuse", "source-relayer", "source-bridge"] as const) {
        let sent = false;
        try {
          await submitReviewedWithdrawal({ context: fundingContext,
            beforeSubmit: async () => assertPrivacy(
              problem === "no-cover" ? 0 : undefined,
              problem === "source-reuse" ? wallet(3).account.address : fundingIntent.wallet,
              problem === "source-relayer" ? wallet(3).account.address : quote.relayer!,
              problem === "source-bridge" ? wallet(3).account.address : withdrawal.recipient,
            ),
            assertSession: () => {}, send: async () => { sent = true; throw new Error("Unsafe private funding reached broadcast"); } });
          throw new Error("Missing private funding rejection");
        } catch (error) {
          check(!sent && /another eligible participant|Reusing it|quoted relayer|bridge recipient/.test((error as Error).message), "Private funding privacy rejection failed");
        }
      }
    }
    let cancelledSend = false;
    try {
      await submitReviewedWithdrawal({ context: fundingContext,
        beforeSubmit: async context => assertFundingPlan(fundingPlan, "cancelled-review", context), assertSession: () => {},
        send: async () => { cancelledSend = true; throw new Error("Cancelled review reached the relayer"); } });
      throw new Error("Cancelled funding review was accepted");
    } catch (error) {
      check((error as Error).message.includes("Funding details changed"), "Unexpected funding guard rejection");
      check(!cancelledSend, "Cancelled funding review broadcast a transaction");
    }
    let localJournal: FundingJournal = { ...EMPTY_FUNDING_JOURNAL };
    const editJournal = async (change: (journal: FundingJournal) => FundingJournal) => { localJournal = change(localJournal); };
    const attempt = { id: "local-funding", chainId: 31337, pool, noteKey: fundingIntent.noteKey, startedAt: Date.now(), outcome: "unknown" as const };
    const sendFunding = () => relayer.relayWithdrawal({ chainId: 31337, withdrawal, proof: proof.proof, pubSignals: proof.publicSignals });
    if (privateFundLocal) {
      await editJournal(j => saveDraft(j, { id: "local-waiting-plan", chainId: 31337, pool, noteKey: fundingIntent.noteKey, amountWei: amount.toString(), wallet: fundingIntent.wallet, minCover: 1, notBefore: Date.now(), createdAt: Date.now() }));
      const restoredPlan = localJournal.plans[0];
      check(fundingDraftReady(restoredPlan, 1, Date.now()), "Waiting plan did not require current conditions");
      check(!fundingDraftReady(restoredPlan, 0, Date.now()), "Waiting plan accepted zero cover");
    }
    const submitted = await submitReviewedWithdrawal({ context: fundingContext,
      beforeSubmit: async context => { assertPrivacy(); assertFundingPlan(fundingPlan, fundingPlan.fingerprint, context); }, assertSession: () => {},
      send: () => privateFundLocal ? submitFundingOnce({ edit: editJournal, attempt, assertReady: () => { assertPrivacy(); assertFundingPlan(fundingPlan, fundingPlan.fingerprint, fundingContext); }, send: sendFunding }) : sendFunding() });
    check(
      (await client.waitForTransactionReceipt({ hash: submitted.txHash }))
        .status === "success",
      "V2 relayed withdrawal failed"
    );
    check((await client.getBalance({ address: withdrawal.recipient })) - bridgeBefore === amount - fee, "Bridge recipient did not receive the exact reviewed net amount");
    const fundingReceipt = await client.getTransactionReceipt({ hash: submitted.txHash });
    check(fundingReceipt.from.toLowerCase() === quote.relayer!.toLowerCase(), "Funding withdrawal was not submitted by the relayer");
    if (privateFundLocal) {
      const expectedSource = { txHash: submitted.txHash, pool, recipient: withdrawal.recipient, feeWei: fee.toString(), netAmountWei: (amount - fee).toString(), nullifierHash: notes[0].nullifierHash.toString() };
      assertSourceFundingReceipt(fundingReceipt, expectedSource, quote.relayer!);
      let wrongSenderRejected = false;
      try {
        assertSourceFundingReceipt({ ...fundingReceipt, from: wallet(3).account.address }, expectedSource, quote.relayer!);
      } catch { wrongSenderRejected = true; }
      check(wrongSenderRejected, "A source-wallet receipt was labelled as relayed Private Fund");
      let duplicateSent = false;
      try {
        await submitFundingOnce({ edit: editJournal, attempt: { ...attempt, id: "duplicate" }, assertReady: () => {}, send: async () => { duplicateSent = true; return submitted; } });
        throw new Error("Duplicate funding was accepted");
      } catch (error) { check(!duplicateSent && /already has a funding attempt/.test((error as Error).message), "Funding reservation failed to stop duplicate broadcast"); }
      console.log("Waiting conditions checked; source relayer and bridge reuse rejected before broadcast; reservation stopped duplicate broadcast; source receipt matched relayer sender, pool, net amount, fee, recipient and nullifier.");
    }
    console.log("Private Fund local receiver: real proof, ASP, relayer and exact net amount passed; cancelled review sent nothing. External bridge credit was not tested.");
    const untouched = notes[1];
    const exit = await proveCommitment(
      {
        value: untouched.value,
        label: untouched.label,
        nullifier: untouched.nullifier,
        secret: untouched.secret,
      },
      await loader.loadArtifacts("commitment")
    );
    const hash = await wallet(4).writeContract({
      address: pool,
      abi: runtime.abi,
      functionName: "ragequit",
      args: [
        exit.proof,
        exit.publicSignals as [bigint, bigint, bigint, bigint],
      ],
    });
    check(
      (await client.waitForTransactionReceipt({ hash })).status === "success",
      "Second duplicated deposit could not ragequit"
    );
    const finalEvents = await fetchPoolEvents(
      client,
      pool,
      0n,
      await client.getBlockNumber({ cacheTime: 0 }),
      { protocol }
    );
    const recovered = runtime.discover(
      runtime.deriveMasterKeys(
        await runtime.decryptSeed(
          runtime.parseBackup(file),
          "v2-local-e2e-password"
        )
      ),
      scope,
      finalEvents
    );
    check(
      privateBalance(recovered.notes) === parseEther("0.6"),
      "V2 restored change balance mismatch"
    );
    check(
      (await client.getBalance({ address: pool })) === parseEther("0.6") + otherParticipantValue,
      "V2 pool liabilities mismatch"
    );
    if (nativeETH) {
      const change = recovered.notes.find(note => !note.spent && note.value > 0n)!;
      check(change, "Native change note was not recovered");
      const tree = buildStateTree(finalEvents);
      const membership = await buildAssociationProof({ events: finalEvents, label: change.label,
        currentRoot: await client.readContract({ address: pool, abi: runtime.abi, functionName: "currentASPRoot" }),
        isKnownRoot: root => client.readContract({ address: pool, abi: runtime.abi, functionName: "isKnownASPRoot", args: [root] }),
      });
      const leaf = tree.proof(change.leafIndex), secrets = runtime.nextSecrets(keys, scope, change);
      const request = { recipient: wallet(6).account.address, relayer: zeroAddress, fee: 0n, deadline: (await client.getBlock()).timestamp + 600n };
      const before = await client.getBalance({ address: request.recipient });
      const selfProof = await proveWithdraw({ withdrawnValue: change.value, stateRoot: tree.root, ASPRoot: membership.root,
        context: computeContext(scope, request), label: change.label, existingValue: change.value,
        existingNullifier: change.nullifier, existingSecret: change.secret, newNullifier: secrets.nullifier, newSecret: secrets.secret,
        stateSiblings: leaf.siblings, stateIndex: leaf.index, ASPSiblings: membership.siblings, ASPIndex: membership.index,
      }, await loader.loadArtifacts("withdraw"));
      const paid = await wallet(7).writeContract({ address: pool, abi: runtime.abi, functionName: "withdraw",
        args: [request, selfProof.proof, selfProof.publicSignals as [bigint, bigint, bigint, bigint, bigint, bigint]],
      });
      check((await client.waitForTransactionReceipt({ hash: paid })).status === "success", "Native self-paid withdrawal failed");
      check(await client.getBalance({ address: request.recipient }) === before + change.value, "Native self-paid recipient amount mismatch");
      check(await client.getBalance({ address: pool }) === otherParticipantValue, "Native self-paid exit left an incorrect liability");
    }
    console.log(
      (factoryLocal ? "Factory LOCAL DEVELOPMENT E2E passed: unsigned ETH/ERC20 factory deployment and pool creation; " : nativeETH ? "Native ETH v2 LOCAL DEVELOPMENT E2E passed: " : "V2 local E2E passed: ") + " deploy, encrypted backup, duplicated deposits, publisher, real relayed proof, ragequit, restored change balance." + (nativeETH ? " Wallet-only ASP publication and self-paid withdrawal passed without a server publisher key." : "") + " No public chain was contacted."
    );
    if (privateFundLocal) console.log("Hylsia Private Fund acceptance passed: Circom/Groth16 real proof; own notes excluded from cover; no-cover and source-wallet reuse rejected before broadcast; exact bridge-fixture net amount; backup and change-note recovery. Independent audit and live Polymarket credit remain unvalidated.");
  } finally {
    if (previousLocalRecord) DEPLOYMENTS[31337] = previousLocalRecord;
    else delete DEPLOYMENTS[31337];
    child.kill("SIGTERM");
    if (fs.existsSync(recordPath)) fs.unlinkSync(recordPath);
  }
}
main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(
      error instanceof Error ? error.message : "V2 local E2E failed"
    );
    process.exit(1);
  });
