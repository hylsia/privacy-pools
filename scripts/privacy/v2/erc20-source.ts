/** Reproduce and publish only the five Solidity sources for the three recorded stablecoin pools. No signer. */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import {
  encodeAbiParameters,
  getAddress,
  keccak256,
  parseAbiParameters,
  toHex,
} from "viem";
import { verifyReleaseDirectory } from "./release-files";
import { safeFile } from "./release-policy";
import type { PoolDeployment } from "../../../shared/privacy/deploymentTypes";

export const ERC20_SOURCE_FILES = [
  "lib/poseidon-solidity/PoseidonT3.sol",
  "lib/poseidon-solidity/PoseidonT4.sol",
  "src/MerkleTreeWithHistory.sol",
  "src/interfaces/IVerifiers.sol",
  "src/v2/PrivacyPoolV2ERC20.sol",
] as const;
export const SOURCE_TARGETS = [
  { chainId: 1, asset: "usdc", release: "ethereum-mainnet-usdc-v2-2026-11-23" },
  { chainId: 1, asset: "usdg", release: "ethereum-mainnet-usdg-v2-2026-11-23" },
  {
    chainId: 4663,
    asset: "usdg",
    release: "robinhood-mainnet-usdg-v2-2026-11-23",
  },
] as const;
const ROOT = path.resolve(import.meta.dirname, "../../..");
const API = "https://sourcify.dev/server";
const USER_AGENT =
  "hylsia-source-verification/1.0 (+https://hylsiapools.tech/)";
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

export function acceptSourcifyResponse(
  status: number,
  json: any,
  contractLookup = false
) {
  if (
    (status >= 200 && status < 300) ||
    (status === 404 &&
      contractLookup &&
      json?.match === null &&
      json.runtimeMatch === null &&
      /^\d+$/.test(json.chainId ?? "") &&
      /^0x[0-9a-fA-F]{40}$/.test(json.address ?? ""))
  )
    return json;
  throw new Error(`Sourcify returned HTTP ${status}: ${JSON.stringify(json)}`);
}

export function standardLibraries(
  flat: Record<string, string>,
  record: PoolDeployment
) {
  const result: Record<string, Record<string, string>> = {};
  for (const [key, address] of Object.entries(flat)) {
    const split = key.lastIndexOf(":");
    const source = key.slice(0, split),
      name = key.slice(split + 1);
    const pin = record.libraries?.find(library => library.name === name);
    if (
      !pin ||
      source !== `lib/poseidon-solidity/${name}.sol` ||
      getAddress(address) !== getAddress(pin.address)
    )
      throw new Error("Compiler library differs from the recorded deployment");
    (result[source] ??= {})[name] = getAddress(address);
  }
  if (Object.keys(result).length !== 2)
    throw new Error("Both deployed Poseidon libraries are required");
  return result;
}

export function selectPublicationSources(
  metadata: any,
  read: (file: string) => string
) {
  if (
    JSON.stringify(Object.keys(metadata.sources).sort()) !==
    JSON.stringify([...ERC20_SOURCE_FILES].sort())
  )
    throw new Error(
      "Publication must contain exactly the five expected Solidity sources"
    );
  return Object.fromEntries(
    ERC20_SOURCE_FILES.map(file => {
      const content = read(file);
      if (keccak256(toHex(content)) !== metadata.sources[file].keccak256)
        throw new Error("Compiler metadata source hash mismatch: " + file);
      return [file, { content }];
    })
  );
}

function writeExact(file: string, contents: string) {
  if (fs.existsSync(file)) {
    if (
      fs.lstatSync(file).isSymbolicLink() ||
      fs.readFileSync(file, "utf8") !== contents
    )
      throw new Error("Existing publication file differs: " + file);
  } else fs.writeFileSync(file, contents, { flag: "wx" });
}

export async function prepareERC20Sources(root = ROOT) {
  const directory = path.join(root, "contracts/verification/erc20");
  fs.mkdirSync(directory, { recursive: true });
  const prepared = [];
  for (const target of SOURCE_TARGETS) {
    const record: PoolDeployment = JSON.parse(
      fs.readFileSync(
        path.join(
          root,
          `contracts/deployments/erc20/${target.chainId}-${target.asset}.json`
        ),
        "utf8"
      )
    );
    const releaseDir = path.join(root, "releases", target.release);
    const release = await verifyReleaseDirectory(releaseDir);
    if (
      release.releaseId !== record.releaseId ||
      release.artifactManifestSha256 !== record.artifactManifestSha256 ||
      release.identity.targetChainId !== target.chainId ||
      record.assetId !== target.asset
    )
      throw new Error(
        "Release does not match the stablecoin deployment record"
      );
    const artifact = JSON.parse(
      fs.readFileSync(
        safeFile(
          releaseDir,
          "solidity/out/PrivacyPoolV2ERC20.sol/PrivacyPoolV2ERC20.json"
        ),
        "utf8"
      )
    );
    const metadata = artifact.metadata ?? JSON.parse(artifact.rawMetadata);
    if (
      metadata.compiler.version !== "0.8.28+commit.7893614a" ||
      JSON.stringify(metadata.settings.compilationTarget) !==
        JSON.stringify({
          "src/v2/PrivacyPoolV2ERC20.sol": "PrivacyPoolV2ERC20",
        })
    )
      throw new Error("Unexpected deployed contract or compiler");
    const sources = selectPublicationSources(metadata, file => {
      const content = fs.readFileSync(
        safeFile(releaseDir, "solidity/" + file),
        "utf8"
      );
      if (release.identity.files["solidity/" + file]?.sha256 !== sha(content))
        throw new Error("Source is not bound to the release");
      return content;
    });
    const { compilationTarget: _target, ...settings } = metadata.settings;
    settings.libraries = standardLibraries(settings.libraries, record);
    const payload = {
      stdJsonInput: { language: "Solidity", sources, settings },
      compilerVersion: metadata.compiler.version,
      contractIdentifier: "src/v2/PrivacyPoolV2ERC20.sol:PrivacyPoolV2ERC20",
      creationTransactionHash: record.txHashes?.PrivacyPoolV2ERC20,
    };
    if (!/^0x[0-9a-f]{64}$/.test(payload.creationTransactionHash ?? ""))
      throw new Error("Creation receipt hash is required");
    const filename = `${target.chainId}-${target.asset}.json`,
      bytes = JSON.stringify(payload, null, 2) + "\n";
    writeExact(path.join(directory, filename), bytes);
    prepared.push({
      chainId: target.chainId,
      asset: target.asset,
      address: record.pool,
      releaseId: record.releaseId,
      artifactManifestSha256: record.artifactManifestSha256,
      payload: filename,
      payloadSha256: sha(bytes),
      creationTransactionHash: payload.creationTransactionHash,
      compilerVersion: payload.compilerVersion,
      constructorArguments: encodeAbiParameters(
        parseAbiParameters("address,address,address,address,address,uint256"),
        [
          record.asset!,
          record.owner,
          record.aspPostman,
          record.withdrawVerifier,
          record.commitmentVerifier,
          BigInt(record.minDepositWei),
        ]
      ),
      sources: Object.entries(sources).map(([file, source]) => ({
        path: file,
        sha256: sha(source.content),
      })),
      publicUrl: `https://repo.sourcify.dev/${target.chainId}/${record.pool}`,
    });
  }
  writeExact(
    path.join(directory, "manifest.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        destination: API,
        trustModel: "single-operator",
        independentAudit: false,
        containsSecrets: false,
        deployments: prepared,
      },
      null,
      2
    ) + "\n"
  );
  return { directory, prepared };
}

export async function publishERC20Sources(
  mode: "publish" | "status",
  root = ROOT
) {
  const { directory, prepared } = await prepareERC20Sources(root);
  const reportPath = path.join(
    root,
    "docs/security/erc20-public-source-verification.json"
  );
  const report = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, "utf8"))
    : {
        schemaVersion: 1,
        destination: API,
        independentAudit: false,
        trustModel: "single-operator",
        deployments: [],
      };
  const save = () =>
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  const request = async (url: string, body?: string) => {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        "User-Agent": USER_AGENT,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(25000),
    });
    const json = await response.json();
    return acceptSourcifyResponse(
      response.status,
      json,
      !body && /\/v2\/contract\/\d+\/0x[0-9a-fA-F]{40}$/.test(url)
    );
  };
  for (const item of prepared) {
    let entry = report.deployments.find(
      (old: any) => old.chainId === item.chainId && old.address === item.address
    );
    if (!entry) {
      entry = { ...item, status: "prepared" };
      report.deployments.push(entry);
    }
    if (entry.payloadSha256 !== item.payloadSha256)
      throw new Error("Previously submitted source payload changed");
    const lookup = `${API}/v2/contract/${item.chainId}/${item.address}`;
    const observed = await request(lookup);
    entry.checkedAt = new Date().toISOString();
    entry.lookup = observed;
    if (observed.runtimeMatch === "exact_match") {
      if (entry.verificationId && entry.job?.isJobCompleted === false)
        entry.job = await request(
          `${API}/v2/verify/${encodeURIComponent(entry.verificationId)}`
        );
      entry.status = "verified";
      save();
      continue;
    }
    if (mode === "publish" && !entry.verificationId) {
      // Persist intent before upload. An ambiguous send is reconciled by status, never silently retried.
      if (entry.status === "submission-started")
        throw new Error(
          "Ambiguous source upload; reconcile its Sourcify status before resubmitting"
        );
      entry.status = "submission-started";
      save();
      const submitted = await request(
        `${API}/v2/verify/${item.chainId}/${item.address}`,
        fs.readFileSync(path.join(directory, item.payload), "utf8")
      );
      entry.submission = submitted;
      entry.verificationId = submitted.verificationId;
      entry.status = entry.verificationId ? "submitted" : "submission-response";
      save();
    }
    if (entry.verificationId) {
      entry.job = await request(
        `${API}/v2/verify/${encodeURIComponent(entry.verificationId)}`
      );
      entry.lookup = await request(lookup);
      entry.status =
        entry.lookup.runtimeMatch === "exact_match"
          ? "verified"
          : "pending-or-failed";
    }
    save();
  }
  return report;
}

async function main() {
  const mode = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !["--prepare", "--publish", "--status"].includes(mode)
  )
    throw new Error(
      "Usage: npm run zk:v2:source:erc20 -- --prepare|--publish|--status"
    );
  if (mode === "--prepare") {
    const result = await prepareERC20Sources();
    console.log(
      JSON.stringify({
        prepared: result.prepared.length,
        sourceFilesPerContract: 5,
        directory: result.directory,
        uploaded: false,
      })
    );
  } else {
    const report = await publishERC20Sources(
      mode === "--publish" ? "publish" : "status"
    );
    console.log(
      JSON.stringify(
        report.deployments.map((entry: any) => ({
          chainId: entry.chainId,
          asset: entry.asset,
          status: entry.status,
          verificationId: entry.verificationId,
          publicUrl: entry.publicUrl,
        })),
        null,
        2
      )
    );
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  main().catch(error => {
    console.error(
      error instanceof Error ? error.message : "Source verification failed"
    );
    process.exitCode = 1;
  });
