/** Prepare unsigned wallet transactions. Never loads an environment, signer, seed, or note. */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  createPublicClient,
  encodeDeployData,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  numberToHex,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import {
  POOL_FACTORY_ABI,
  POOL_FACTORY_VERSION,
} from "../../../shared/privacy/poolFactory";
import {
  factoryRequestSchema,
  factoryRequestPolicy,
  factoryContractName,
  factoryBuildId,
  linkFactoryBytecode,
  type FactoryArtifact,
} from "./factory-policy";

const root = path.resolve(import.meta.dirname, "../../..");

export async function prepareFactoryTransaction(
  raw: unknown,
  rpc: string,
  localDev = false
) {
  const request = factoryRequestSchema.parse(raw);
  const review = factoryRequestPolicy(request, rpc, localDev);
  const client = createPublicClient({
    transport: http(rpc, { retryCount: 0, timeout: 15000 }),
  });
  if ((await client.getChainId()) !== request.chainId)
    throw new Error("RPC chain ID differs from the request");
  if (localDev) await client.request({ method: "anvil_nodeInfo" as any });
  // Bind all reads and simulations to one block. The wallet must re-simulate before signing later.
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  async function checkCode(address: Address, expected?: Hex) {
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === "0x")
      throw new Error("Contract code missing at " + address);
    const codeHash = keccak256(code);
    if (expected && codeHash !== expected)
      throw new Error("Reviewed contract code hash mismatch at " + address);
    return codeHash;
  }
  let data: Hex;
  let expected: Record<string, unknown>;
  if (request.operation === "deploy") {
    const name = factoryContractName(request.kind);
    const artifact: FactoryArtifact = JSON.parse(
      fs.readFileSync(
        path.join(root, `contracts/out/${name}.sol/${name}.json`),
        "utf8"
      )
    );
    const buildId = factoryBuildId(artifact);
    if (review && buildId !== review.factoryBuildId)
      throw new Error("Factory build differs from the independent review");
    const pins = await Promise.all([
      checkCode(request.withdrawVerifier, review?.withdrawVerifier.codeHash),
      checkCode(
        request.commitmentVerifier,
        review?.commitmentVerifier.codeHash
      ),
      checkCode(request.poseidonT3, review?.poseidonT3.codeHash),
      checkCode(request.poseidonT4, review?.poseidonT4.codeHash),
    ]);
    data = encodeDeployData({
      abi: artifact.abi as Abi,
      bytecode: linkFactoryBytecode(artifact, {
        PoseidonT3: request.poseidonT3,
        PoseidonT4: request.poseidonT4,
      }),
      args: [
        request.withdrawVerifier,
        request.commitmentVerifier,
        request.releaseId,
        request.artifactManifestSha256,
      ],
    });
    expected = {
      factoryBuildId: buildId,
      releaseId: request.releaseId,
      artifactManifestSha256: request.artifactManifestSha256,
      withdrawVerifier: request.withdrawVerifier,
      commitmentVerifier: request.commitmentVerifier,
      poseidonT3: request.poseidonT3,
      poseidonT4: request.poseidonT4,
      codeHashes: {
        withdrawVerifier: pins[0],
        commitmentVerifier: pins[1],
        poseidonT3: pins[2],
        poseidonT4: pins[3],
      },
    };
  } else {
    const factoryPin = review?.factories.find(
      pin => getAddress(pin.address) === request.factory
    );
    await checkCode(request.factory, factoryPin?.codeHash);
    const read = (
      functionName:
        | "FACTORY_VERSION"
        | "RELEASE_ID"
        | "ARTIFACT_MANIFEST_SHA256"
        | "WITHDRAW_VERIFIER"
        | "COMMITMENT_VERIFIER"
        | "WITHDRAW_VERIFIER_CODE_HASH"
        | "COMMITMENT_VERIFIER_CODE_HASH"
    ) =>
      client.readContract({
        address: request.factory,
        abi: POOL_FACTORY_ABI,
        functionName,
        blockNumber,
      });
    const [
      version,
      releaseId,
      manifest,
      withdraw,
      commitment,
      withdrawHash,
      commitmentHash,
    ] = await Promise.all([
      read("FACTORY_VERSION"),
      read("RELEASE_ID"),
      read("ARTIFACT_MANIFEST_SHA256"),
      read("WITHDRAW_VERIFIER"),
      read("COMMITMENT_VERIFIER"),
      read("WITHDRAW_VERIFIER_CODE_HASH"),
      read("COMMITMENT_VERIFIER_CODE_HASH"),
    ]);
    if (
      version !== POOL_FACTORY_VERSION ||
      BigInt(releaseId) === 0n ||
      BigInt(manifest) === 0n
    )
      throw new Error("Unsupported or unidentified pool factory");
    if (
      review &&
      (releaseId !== review.releaseId ||
        manifest !== review.artifactManifestSha256 ||
        getAddress(withdraw) !== getAddress(review.withdrawVerifier.address) ||
        getAddress(commitment) !==
          getAddress(review.commitmentVerifier.address) ||
        withdrawHash !== review.withdrawVerifier.codeHash ||
        commitmentHash !== review.commitmentVerifier.codeHash)
    )
      throw new Error(
        "Factory configuration differs from the reviewed release"
      );
    await Promise.all([
      checkCode(getAddress(withdraw), withdrawHash as Hex),
      checkCode(getAddress(commitment), commitmentHash as Hex),
      ...(review
        ? [
            checkCode(review.poseidonT3.address, review.poseidonT3.codeHash),
            checkCode(review.poseidonT4.address, review.poseidonT4.codeHash),
          ]
        : []),
    ]);
    if (request.asset) await checkCode(request.asset);
    data =
      request.kind === "eth"
        ? encodeFunctionData({
            abi: POOL_FACTORY_ABI,
            functionName: "createPool",
            args: [request.publisher, BigInt(request.minimumDeposit)],
          })
        : encodeFunctionData({
            abi: POOL_FACTORY_ABI,
            functionName: "createPool",
            args: [
              request.asset!,
              request.publisher,
              BigInt(request.minimumDeposit),
            ],
          });
    expected = {
      owner: request.from,
      publisher: request.publisher,
      asset: request.asset ?? "native-ETH",
      minimumDeposit: request.minimumDeposit,
      releaseId,
      artifactManifestSha256: manifest,
      withdrawVerifier: withdraw,
      commitmentVerifier: commitment,
    };
  }
  const to = request.operation === "create" ? request.factory : undefined;
  const gas = await client.estimateGas({
    account: request.from,
    to,
    data,
    value: 0n,
    blockNumber,
  });
  return {
    schemaVersion: 1,
    kind: request.kind,
    operation: request.operation,
    localDevelopmentOnly: localDev,
    independentlyReviewed: !!review,
    broadcast: false,
    simulatedAtBlock: blockNumber.toString(),
    estimatedGas: gas.toString(),
    transaction: {
      chainId: numberToHex(request.chainId),
      from: request.from,
      ...(to ? { to } : {}),
      data,
      value: "0x0",
    },
    expected,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const usage =
    "npm run zk:v2:factory:prepare -- --request <public-request.json> --rpc-url <url> --out <new-transaction.json> [--local-dev]";
  if (args.length === 1 && args[0] === "--help") return console.log(usage);
  if (
    (args.length !== 6 && args.length !== 7) ||
    args[0] !== "--request" ||
    args[2] !== "--rpc-url" ||
    args[4] !== "--out" ||
    (args[6] && args[6] !== "--local-dev")
  )
    throw new Error(usage);
  const output = path.resolve(args[5]);
  if (fs.existsSync(output))
    throw new Error("Output exists; choose a new transaction file");
  const prepared = await prepareFactoryTransaction(
    JSON.parse(fs.readFileSync(path.resolve(args[1]), "utf8")),
    args[3],
    args[6] === "--local-dev"
  );
  fs.writeFileSync(output, JSON.stringify(prepared, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(
    JSON.stringify({
      prepared: true,
      broadcast: false,
      independentlyReviewed: prepared.independentlyReviewed,
      output,
    })
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  main().catch(error => {
    console.error(
      error instanceof Error ? error.message : "Factory preparation failed"
    );
    process.exitCode = 1;
  });
