/** Public mainnet reads only. Never loads an environment file, signer, vault, certificate or recipient key. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  decodeEventLog,
  keccak256,
  parseAbi,
  type Hex,
  type PublicClient,
} from "viem";
import deployment from "../../../contracts/deployments/erc20/1-usdc.json";
import { PRIVACY_POOL_V2_ERC20_ABI } from "../../../shared/privacy/v2/abi";
import {
  readOriginPayload,
  type OriginStep,
} from "../../../shared/privacy/originVerification";
import { ORIGIN_POOL } from "../../../shared/privacy/originCertificate";
import {
  originRpc,
  ORIGIN_DEFAULT_RPC,
} from "../../../client/src/privacy/originRpc";

const abi = [
  ...PRIVACY_POOL_V2_ERC20_ABI,
  ...parseAbi([
    "function WITHDRAW_VERIFIER() view returns (address)",
    "function COMMITMENT_VERIFIER() view returns (address)",
  ]),
] as const;

export async function originMainnetPreflight(client: PublicClient) {
  assert.equal(await client.getChainId(), 1, "RPC must be Ethereum mainnet");
  const finalized = await client.getBlock({ blockTag: "finalized" });
  assert(
    finalized.number !== null && finalized.hash,
    "Finalized block is unavailable"
  );
  assert(
    finalized.number >= BigInt(deployment.deployBlock),
    "RPC is behind this deployment"
  );
  const read = <
    T extends
      | "ASSET"
      | "SCOPE"
      | "PROTOCOL_VERSION"
      | "owner"
      | "aspPostman"
      | "WITHDRAW_VERIFIER"
      | "COMMITMENT_VERIFIER",
  >(
    functionName: T
  ) =>
    client.readContract({
      address: ORIGIN_POOL,
      abi,
      functionName,
      blockNumber: finalized.number!,
    });
  const code = await client.getCode({
    address: ORIGIN_POOL,
    blockNumber: finalized.number,
  });
  assert(
    code && keccak256(code) === deployment.runtimeCodeHash,
    "Pool runtime pin mismatch"
  );
  assert.equal(
    (await read("ASSET")).toLowerCase(),
    deployment.asset.toLowerCase(),
    "Asset mismatch"
  );
  assert.equal(await read("SCOPE"), BigInt(deployment.scope), "Scope mismatch");
  assert.equal(
    await read("PROTOCOL_VERSION"),
    deployment.protocol,
    "Protocol mismatch"
  );
  for (const kind of ["withdraw", "commitment"] as const) {
    const verifier = await read(
      kind === "withdraw" ? "WITHDRAW_VERIFIER" : "COMMITMENT_VERIFIER"
    );
    assert.equal(
      verifier.toLowerCase(),
      deployment[`${kind}Verifier`].toLowerCase(),
      "Verifier address mismatch"
    );
    const verifierCode = await client.getCode({
      address: verifier,
      blockNumber: finalized.number,
    });
    assert(
      verifierCode &&
        keccak256(verifierCode) === deployment.verifierCodeHash[kind],
      "Verifier runtime pin mismatch"
    );
  }
  // Check the archival capabilities that the browser needs, even when the pool has no eligible withdrawal yet.
  const historicalCode = await client.getCode({
    address: ORIGIN_POOL,
    blockNumber: BigInt(deployment.deployBlock),
  });
  assert(
    historicalCode && keccak256(historicalCode) === deployment.runtimeCodeHash,
    "Historical pool code is unavailable"
  );
  assert.equal(
    await client.readContract({
      address: ORIGIN_POOL,
      abi,
      functionName: "aspPostman",
      blockNumber: BigInt(deployment.deployBlock),
    }),
    deployment.aspPostman,
    "Historical publisher mismatch"
  );
  const eventCounts: Record<string, number> = {};
  let withdrawal: Hex | undefined;
  let size = 8_000n;
  for (let from = BigInt(deployment.deployBlock); from <= finalized.number; ) {
    const to =
      from + size - 1n < finalized.number ? from + size - 1n : finalized.number;
    let logs;
    try {
      logs = await client.getLogs({
        address: ORIGIN_POOL,
        fromBlock: from,
        toBlock: to,
      });
    } catch (error) {
      if (size <= 64n) throw error;
      size /= 2n;
      continue;
    }
    for (const log of logs) {
      try {
        const event = decodeEventLog({
          abi,
          data: log.data,
          topics: log.topics,
        });
        eventCounts[event.eventName] = (eventCounts[event.eventName] ?? 0) + 1;
        if (event.eventName === "Withdrawn" && log.transactionHash)
          withdrawal = log.transactionHash;
      } catch {
        /* Other pool logs do not qualify as withdrawals. */
      }
    }
    from = to + 1n;
  }
  const evidenceSteps: OriginStep[] = [];
  let withdrawalEvidence: "passed" | "not-available" | "incomplete" =
    "not-available";
  let evidenceFailure: string | null = null;
  if (withdrawal) {
    try {
      await readOriginPayload(client, withdrawal, step =>
        evidenceSteps.push(step)
      );
      withdrawalEvidence = "passed";
    } catch {
      withdrawalEvidence = "incomplete";
      evidenceFailure =
        "Latest finalized withdrawal is not fully supported by the selected RPC or certificate scope. No verified certificate was issued.";
    }
  }
  // Detect a reorg/inconsistent provider after the scan.
  assert.equal(
    (await client.getBlock({ blockNumber: finalized.number })).hash,
    finalized.hash,
    "Finalized block changed during preflight"
  );
  return {
    format: "hylsia-funds-origin-mainnet-preflight",
    checkedAt: new Date().toISOString(),
    chainId: 1,
    pool: ORIGIN_POOL,
    finalizedBlock: finalized.number.toString(),
    finalizedBlockHash: finalized.hash,
    runtimeAndVerifierPins: "passed",
    historicalCodeAndPublisher: "passed",
    owner: await read("owner"),
    publisher: await read("aspPostman"),
    eventCounts,
    withdrawalEvidence,
    evidenceFailure,
    evidenceSteps,
    recipientSignatureValidated: false,
    browserWalletValidated: false,
    deploymentPerformed: false,
    transactionsSigned: 0,
    transactionsBroadcast: 0,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  assert(
    args.length === 0 || (args.length === 2 && args[0] === "--out"),
    "Usage: origin-mainnet-preflight.ts [--out <new-report.json>]"
  );
  try {
    const report = await originMainnetPreflight(
      originRpc(process.env.HYLSIA_ORIGIN_RPC_URL ?? ORIGIN_DEFAULT_RPC)
    );
    const text = JSON.stringify(report, null, 2) + "\n";
    if (args[1]) {
      fs.mkdirSync(path.dirname(path.resolve(args[1])), { recursive: true });
      fs.writeFileSync(args[1], text, { flag: "wx" });
    }
    console.log(text);
    if (report.withdrawalEvidence === "incomplete") process.exitCode = 1;
  } catch {
    // Provider errors can contain private URL keys and request bodies; do not log them.
    console.error(
      "Mainnet preflight incomplete. Check RPC connectivity, archival support and the fixed deployment pins. No signing or transaction occurred."
    );
    process.exitCode = 1;
  }
}
