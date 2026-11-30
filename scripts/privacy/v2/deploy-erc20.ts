/** One immutable token pool per exact final-key package. Simulation is keyless; reconciliation never signs. */
import "../loadDeploymentEnv";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createPublicClient, encodeDeployData, erc20Abi, getAddress, getContractAddress, http, keccak256, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { selectMainnetTarget } from "../mainnet-target";
import { mainnetDeploymentConfig } from "../../../shared/privacy/mainnetConfig";
import { assetAddress, POOL_ASSETS } from "../../../shared/privacy/assets";
import { computeScope } from "../../../shared/privacy/context";
import { ZERO_VALUE } from "../../../shared/privacy/constants";
import { V2_ERC20_PROTOCOL } from "../../../shared/privacy/protocols";
import type { PoolDeployment } from "../../../shared/privacy/deploymentTypes";
import { isLoopbackHostname } from "../deploymentRecords";
import { verifyReleaseDirectory } from "./release-files";
import { hashFile } from "./ceremony-policy";
import { safeFile } from "./release-policy";
import { assertPoolRuntime } from "./runtime-bytecode";
import { readEnvDeployer } from "../env-deployer";

class DeploymentError extends Error {}
// Library addresses in compiler settings change CBOR metadata on unrelated contracts.
// Compare executable bytes as well as the already pinned full onchain verifier hash.
function executable(code: string) {
  const hex = code.replace(/^0x/, "").toLowerCase();
  const bytes = parseInt(hex.slice(-4), 16);
  const split = hex.length - (bytes + 2) * 2;
  const metadata = hex.slice(split, -4);
  if (!/^[0-9a-f]+$/.test(hex) || bytes !== 51 || split < 2 || !/^a2646970667358221220[0-9a-f]{64}64736f6c6343[0-9a-f]{6}$/.test(metadata)) throw new DeploymentError("Unexpected Solidity metadata encoding");
  return hex.slice(0, split);
}
const root = path.resolve(import.meta.dirname, "../../..");
const json = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const save = (file: string, value: unknown, exclusive = false) => fs.writeFileSync(file, JSON.stringify(value, (_, v) => typeof v === "bigint" ? v.toString() : v, 2) + "\n", exclusive ? { flag: "wx" } : undefined);
async function main() {
  const { args, target } = selectMainnetTarget(process.argv.slice(2));
  if (args[0] !== "--release" || !args[1] || args.length > 3 || (args[2] && !["--broadcast", "--reconcile"].includes(args[2])))
    throw new DeploymentError("Usage: deploy-erc20.ts --release <exact-package> --network ethereum-mainnet|robinhood-mainnet [--broadcast|--reconcile]");
  const broadcast = args[2] === "--broadcast", reconcile = args[2] === "--reconcile";
  const dir = fs.realpathSync(path.resolve(root, args[1]));
  const release = await verifyReleaseDirectory(dir);
  const asset = release.identity.asset;
  if (release.protocol !== V2_ERC20_PROTOCOL || typeof asset !== "object" || asset.kind !== "erc20" || release.identity.targetChainId !== target.chainId)
    throw new DeploymentError("Exact token-bound release and selected chain required");
  const { chainId, chain } = target;
  const token = assetAddress(asset.id, chainId);
  if (!token || token.toLowerCase() !== asset.token.toLowerCase() || asset.decimals !== 6) throw new DeploymentError("Unsupported issuer token");
  const config = mainnetDeploymentConfig(name => process.env[name], chainId);
  if (!config.configured) throw new DeploymentError("Deployment configuration incomplete: " + config.issues.join("; "));
  const deployer = config.roles.deployer!;
  const minimum = "0";
  const approvalFile = path.join(root, "config/erc20-operator-deployments.json");
  const approval = fs.existsSync(approvalFile) ? json(approvalFile).find((item: any) => item.chainId === chainId && item.assetId === asset.id && item.releaseId === release.releaseId && item.artifactManifestSha256 === release.artifactManifestSha256 && item.deployer === deployer) : null;
  let authorization: any = null;
  if (approval) {
    const file = safeFile(root, approval.evidencePath);
    if (await hashFile(file) !== approval.evidenceSha256) throw new DeploymentError("Authorization evidence changed");
    authorization = json(file);
    if (authorization.operatorAuthorized !== true || authorization.independentReview !== false || authorization.trustModel !== "single-operator" || authorization.protocol !== release.protocol || authorization.releaseId !== release.releaseId || authorization.artifactManifestSha256 !== release.artifactManifestSha256 || authorization.chainId !== chainId || authorization.assetId !== asset.id || authorization.token?.toLowerCase() !== token.toLowerCase() || authorization.deployer !== deployer || authorization.owner !== config.roles.owner || authorization.publisher !== config.roles.publisher || authorization.minDepositUnits !== minimum)
      throw new DeploymentError("Authorization does not match exact token, release and constructor");
    const acceptancePath = safeFile(root, authorization.acceptance.path);
    if (await hashFile(acceptancePath) !== authorization.acceptance.sha256) throw new DeploymentError("Acceptance evidence changed");
    const acceptance = json(acceptancePath);
    if (acceptance.result !== "passed" || acceptance.releaseId !== release.releaseId || acceptance.artifactManifestSha256 !== release.artifactManifestSha256 || acceptance.finalKeyProofs !== 9 || acceptance.publicInputMutationsRejected !== 46 || acceptance.accountingTestsPassed < 19 || acceptance.finalKeyContractTestsPassed < 6 || acceptance.canonicalTokenForkPassed !== true || acceptance.contractSourceSha256 !== release.identity.files["solidity/src/v2/PrivacyPoolV2ERC20.sol"].sha256)
      throw new DeploymentError("Token/proof acceptance incomplete");
  }
  if ((broadcast || reconcile) && !authorization) throw new DeploymentError("Exact owner authorization and token/final-key acceptance required before signing");
  const project = path.join(dir, "solidity");
  execFileSync("forge", ["build", "--force", "--root", project], { cwd: project, env: { PATH: process.env.PATH, HOME: process.env.HOME }, stdio: "pipe", maxBuffer: 1 << 26 });
  const artifact = (name: string) => json(path.join(project, `out/${name}.sol/${name}.json`));
  const poolArtifact = artifact("PrivacyPoolV2ERC20");
  const native: PoolDeployment = json(path.join(root, `contracts/deployments/${chainId}.json`));
  const rpc = process.env[`PRIVACY_DEPLOY_RPC_URL_${chainId}`]?.trim() || process.env[`PRIVACY_RPC_URL_${chainId}`]?.trim() || chain.rpcUrls.default.http[0];
  const url = new URL(rpc);
  if (url.protocol !== "https:" || isLoopbackHostname(url.hostname)) throw new DeploymentError("Production HTTPS RPC required");
  const client = createPublicClient({ chain, transport: http(rpc, { retryCount: 0, timeout: 30000 }) });
  if (await client.getChainId() !== chainId) throw new DeploymentError("RPC chain mismatch");
  const [decimals, symbol, tokenCode] = await Promise.all([
    client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }), client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }), client.getCode({ address: token }),
  ]);
  if (!tokenCode || decimals !== asset.decimals || symbol !== POOL_ASSETS[asset.id].symbol) throw new DeploymentError("Issuer token metadata/code mismatch");
  for (const [kind, name, address] of [["withdraw", "WithdrawVerifierV2ETH", native.withdrawVerifier], ["commitment", "CommitmentVerifierV2ETH", native.commitmentVerifier]] as const) {
    const code = await client.getCode({ address });
    if (!code || executable(code) !== executable(artifact(name).deployedBytecode.object) || keccak256(code) !== native.verifierCodeHash?.[kind] || native.vkeySha256?.[kind] !== release.identity.files[`artifacts/${kind}.vkey.json`].sha256) throw new DeploymentError("Existing final verifier differs from package");
  }
  for (const library of native.libraries ?? []) {
    const code = await client.getCode({ address: library.address });
    let expected = artifact(library.name).deployedBytecode.object.toLowerCase();
    // Solidity libraries replace only the leading PUSH20 zero self-address during creation.
    if (expected.startsWith("0x73" + "0".repeat(40))) expected = "0x73" + library.address.slice(2).toLowerCase() + expected.slice(44);
    if (!code || executable(code) !== executable(expected)) throw new DeploymentError("Existing Poseidon library differs from package");
  }
  if (native.libraries?.length !== 2) throw new DeploymentError("Missing exact Poseidon libraries");
  const recordPath = path.join(root, `contracts/deployments/erc20/${chainId}-${asset.id}.json`);
  const attemptPath = path.join(dir, "broadcast-attempt.json");
  const planPath = path.join(dir, "deployment-plan.json");
  const data = encodeDeployData({ abi: poolArtifact.abi, bytecode: poolArtifact.bytecode.object, args: [token, config.roles.owner, config.roles.publisher, native.withdrawVerifier, native.commitmentVerifier, BigInt(minimum)] });
  let plan: any;
  if (reconcile) {
    plan = json(planPath);
    if (plan.chainId !== chainId || plan.releaseId !== release.releaseId || plan.artifactManifestSha256 !== release.artifactManifestSha256 || plan.deployer !== deployer || plan.dataHash !== keccak256(data)) throw new DeploymentError("Original plan does not match release");
  } else {
    if (fs.existsSync(attemptPath) || fs.existsSync(recordPath)) throw new DeploymentError("Deployment/attempt exists; reconcile without resending");
    const [nonce, pending, balance, fees] = await Promise.all([client.getTransactionCount({ address: deployer }), client.getTransactionCount({ address: deployer, blockTag: "pending" }), client.getBalance({ address: deployer }), client.estimateFeesPerGas()]);
    if (nonce !== pending) throw new DeploymentError("Pending deployment transactions must be reconciled first");
    const gas = (await client.estimateGas({ account: deployer, data, value: 0n })) * 130n / 100n;
    const maximum = gas * fees.maxFeePerGas;
    const blockers = [...(!authorization ? ["Exact operator authorization pending"] : []), ...(maximum > balance ? ["Insufficient ETH for deployment"] : []), ...(config.gasBudgetWei && maximum > BigInt(config.gasBudgetWei) ? ["Configured gas budget exceeded"] : [])];
    plan = { chainId, protocol: release.protocol, assetId: asset.id, token, decimals, releaseId: release.releaseId, artifactManifestSha256: release.artifactManifestSha256, deployer, owner: config.roles.owner, publisher: config.roles.publisher, minDepositUnits: minimum, nonce, predictedPool: getContractAddress({ from: deployer, nonce: BigInt(nonce) }), dataHash: keccak256(data), tokenCodeHash: keccak256(tokenCode), gas: gas.toString(), maxFeePerGas: fees.maxFeePerGas.toString(), maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString(), estimatedMaximumWei: maximum.toString(), balanceWei: balance.toString(), budgetWei: config.gasBudgetWei, readyForBroadcast: blockers.length === 0, blockers };
    save(planPath, plan); console.log(JSON.stringify(plan, null, 2));
    if (!broadcast) return;
    if (blockers.length) throw new DeploymentError(blockers.join("; "));
    if (config.signer?.kind !== "env") throw new DeploymentError("This CLI requires the explicitly configured environment deployment signer");
    await verifyReleaseDirectory(dir);
    if (await client.getTransactionCount({ address: deployer, blockTag: "pending" }) !== nonce) throw new DeploymentError("Nonce changed after simulation");
    const account = privateKeyToAccount(readEnvDeployer(name => process.env[name], deployer).key);
    const serialized = await account.signTransaction({ chainId, type: "eip1559", nonce, data, value: 0n, gas, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas });
    const transactionHash = keccak256(serialized);
    // Persist the signed transaction HASH before sending. Raw bytes and keys are never written or printed.
    save(attemptPath, { status: "started", chainId, releaseId: release.releaseId, artifactManifestSha256: release.artifactManifestSha256, deployer, nonce, predictedPool: plan.predictedPool, transactionHash, startedAt: new Date().toISOString() }, true);
    await client.sendRawTransaction({ serializedTransaction: serialized });
  }
  const attempt = json(attemptPath);
  if (attempt.chainId !== chainId || attempt.releaseId !== release.releaseId || attempt.artifactManifestSha256 !== release.artifactManifestSha256 || attempt.nonce !== plan.nonce || attempt.deployer !== deployer || attempt.predictedPool !== plan.predictedPool) throw new DeploymentError("Broadcast attempt differs from original plan");
  const hash = attempt.transactionHash as Hex;
  const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180000 });
  const tx = await client.getTransaction({ hash });
  const pool = getAddress(plan.predictedPool);
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (receipt.status !== "success" || getAddress(receipt.from) !== deployer || receipt.contractAddress?.toLowerCase() !== pool.toLowerCase() || receipt.blockHash !== block.hash || getAddress(tx.from) !== deployer || tx.nonce !== plan.nonce || tx.to !== null || tx.value !== 0n || keccak256(tx.input) !== plan.dataHash || tx.chainId !== chainId) throw new DeploymentError("Canonical receipt/transaction differs from exact simulation");
  const read = (functionName: string) => client.readContract({ address: pool, abi: poolArtifact.abi, functionName });
  const scope = computeScope(pool, chainId, token);
  const [protocol, observedScope, observedAsset, owner, publisher, w, c, min, code] = await Promise.all([read("PROTOCOL_VERSION"), read("SCOPE"), read("ASSET"), read("owner"), read("aspPostman"), read("WITHDRAW_VERIFIER"), read("COMMITMENT_VERIFIER"), read("minDeposit"), client.getCode({ address: pool })]);
  if (protocol !== release.protocol || observedScope !== scope || observedAsset !== token || owner !== config.roles.owner || publisher !== config.roles.publisher || w !== native.withdrawVerifier || c !== native.commitmentVerifier || min !== BigInt(minimum) || !code) throw new DeploymentError("Deployed pool getters differ from exact constructor");
  assertPoolRuntime(poolArtifact, code, native.libraries, [ZERO_VALUE, scope, BigInt(token), BigInt(native.withdrawVerifier), BigInt(native.commitmentVerifier)]);
  const record: PoolDeployment = { chainId, protocol: release.protocol, pool, asset: token, assetId: asset.id, assetDecimals: asset.decimals, withdrawVerifier: native.withdrawVerifier, commitmentVerifier: native.commitmentVerifier, owner: config.roles.owner!, aspPostman: config.roles.publisher!, deployer, scope: scope.toString(), minDepositWei: minimum, deployBlock: receipt.blockNumber.toString(), poolReceiptBlock: receipt.blockNumber.toString(), releaseId: release.releaseId, artifactManifestSha256: release.artifactManifestSha256, vkeySha256: native.vkeySha256, verifierCodeHash: native.verifierCodeHash, libraries: native.libraries, txHashes: { PrivacyPoolV2ERC20: hash } };
  Object.assign(record, { trustModel: "single-operator", independentReview: false, operatorAuthorizationEvidence: approval.evidencePath, operatorAuthorizationSha256: approval.evidenceSha256, runtimeCodeHash: keccak256(code), tokenCodeHash: plan.tokenCodeHash, deploymentGasUsed: receipt.gasUsed.toString(), deploymentCostWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString() });
  fs.mkdirSync(path.dirname(recordPath), { recursive: true });
  if (fs.existsSync(recordPath)) { if (JSON.stringify(json(recordPath)) !== JSON.stringify(record)) throw new DeploymentError("Existing deployment record differs; refusing replacement"); }
  else save(recordPath, record, true);
  save(attemptPath, { ...attempt, status: "confirmed", confirmedAt: new Date().toISOString(), pool, poolReceiptBlock: record.deployBlock });
  console.log(JSON.stringify({ confirmed: true, chainId, asset: asset.id, pool, transactionHash: hash, deployBlock: record.deployBlock, runtimeVerified: true, sourcePublished: false, independentReview: false }, null, 2));
}
main().catch(error => { console.error(error instanceof DeploymentError ? error.message : "ERC-20 deployment did not complete. Inspect the keyless plan/configuration and reconcile any existing attempt. No automatic resend was performed."); process.exitCode = 1; });
