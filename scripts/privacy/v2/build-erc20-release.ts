/** Prepare one token/chain-bound package from an already verified final-key native ETH package. No signing. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { getAddress } from "viem";
import { assetAddress, POOL_ASSETS, type PoolAssetId } from "../../../shared/privacy/assets";
import { V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL } from "../../../shared/privacy/protocols";
import { mainnetTarget } from "../../../shared/privacy/mainnetTargets";
import { verifyReleaseDirectory, listFiles } from "./release-files";
import { contentId, reserveReleaseDirectory, safeFile, type ReleasePackage, type ReleaseFile } from "./release-policy";
import { hashFile } from "./ceremony-policy";

const root = path.resolve(import.meta.dirname, "../../..");
async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 8 || args[0] !== "--source-release" || args[2] !== "--asset" || args[4] !== "--network" || args[6] !== "--out")
    throw new Error("Usage: build-erc20-release.ts --source-release <verified-final-ETH-package> --asset usdg|usdc --network ethereum-mainnet|robinhood-mainnet --out releases/<new-package>");
  const assetId = args[3] as PoolAssetId;
  if (assetId !== "usdg" && assetId !== "usdc") throw new Error("Select a supported stablecoin");
  const target = mainnetTarget(args[5]);
  const token = assetAddress(assetId, target.chainId);
  if (!token) throw new Error("No issuer-confirmed token exists on this selected chain");
  const sourceDir = fs.realpathSync(path.resolve(root, args[1]));
  const source = await verifyReleaseDirectory(sourceDir);
  if (source.protocol !== V2_ETH_PROTOCOL || source.identity.ceremony.trustModel !== "single-operator")
    throw new Error("Requires an exact verified single-operator final-key source package");
  const nativeRecord = JSON.parse(fs.readFileSync(path.join(root, `contracts/deployments/${target.chainId}.json`), "utf8"));
  if (nativeRecord.protocol !== V2_ETH_PROTOCOL || !nativeRecord.libraries?.length || !nativeRecord.verifierCodeHash)
    throw new Error("The target chain must have a receipt-verified final-key native deployment");
  for (const name of ["withdraw", "commitment"] as const)
    if (nativeRecord.vkeySha256?.[name] !== source.identity.files[`artifacts/${name}.vkey.json`].sha256)
      throw new Error("Existing target-chain verifiers use different proving keys");

  const out = reserveReleaseDirectory(root, args[7]);
  // Copy only individually bound inputs; never copy an environment or unbound build output.
  for (const name of Object.keys(source.identity.files)) {
    if (!/^(artifacts|inputs|logs|solidity)\//.test(name)) continue;
    const destination = path.join(out, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(safeFile(sourceDir, name), destination, fs.constants.COPYFILE_EXCL);
  }
  for (const [from, to] of [
    ["contracts/src/v2/PrivacyPoolV2ERC20.sol", "solidity/src/v2/PrivacyPoolV2ERC20.sol"],
    ["scripts/privacy/v2/templates/DeployV2ERC20.s.sol", "solidity/script/DeployV2ERC20.s.sol"],
  ]) fs.copyFileSync(path.join(root, from), path.join(out, to), fs.constants.COPYFILE_EXCL);
  // Reuse the exact already-deployed Poseidon libraries instead of spending gas redeploying them.
  const links = nativeRecord.libraries.map((library: {name:string;address:string}) =>
    `lib/poseidon-solidity/${library.name}.sol:${library.name}:${getAddress(library.address)}`);
  fs.appendFileSync(path.join(out, "solidity/foundry.toml"), `\nlibraries=${JSON.stringify(links)}\n`);
  fs.mkdirSync(path.join(out, "logs"), { recursive: true });
  const log = fs.openSync(path.join(out, "logs/erc20-contracts-build.log"), "wx");
  try {
    execFileSync("forge", ["build", "--force", "--root", path.join(out, "solidity")], {
      cwd: path.join(out, "solidity"), env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" }, stdio: ["ignore", log, log],
    });
  } finally { fs.closeSync(log); }
  const files: Record<string, ReleaseFile> = { ...(await listFiles(out, "artifacts")), ...(await listFiles(out, "inputs")), ...(await listFiles(out, "logs")),
    ...(await listFiles(out, "solidity/src")), ...(await listFiles(out, "solidity/script")), ...(await listFiles(out, "solidity/lib")),
    "solidity/foundry.toml": { bytes: fs.statSync(path.join(out, "solidity/foundry.toml")).size, sha256: await hashFile(path.join(out, "solidity/foundry.toml")) },
  };
  const identity: ReleasePackage["identity"] = {
    protocol: V2_ERC20_PROTOCOL, targetChainId: target.chainId,
    asset: { kind: "erc20", id: assetId, token, decimals: POOL_ASSETS[assetId].decimals },
    files, ceremony: { ...source.identity.ceremony, reusedFinalKeysFromReleaseId: source.releaseId },
  };
  const releaseId = contentId(identity);
  const manifest = { protocol: V2_ERC20_PROTOCOL, releaseId, builtAt: new Date().toISOString(), status: "ceremony-verified", productionReady: false,
    trustModel: "single-operator", independentlyReviewed: false,
    circuits: Object.fromEntries((["withdraw", "commitment"] as const).map(name => [name, {
      nPublic: name === "withdraw" ? 6 : 4,
      ...Object.fromEntries(["wasm", "zkey", "vkey.json"].map(extension => [extension === "vkey.json" ? "vkey" : extension,
        { path: `${name}.${extension}`, ...files[`artifacts/${name}.${extension}`] }]))
    }])),
  };
  fs.writeFileSync(path.join(out, "artifacts/manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const release: ReleasePackage = { schemaVersion: 1, protocol: V2_ERC20_PROTOCOL, releaseId, status: "ceremony-verified", productionReady: false, reviewedRelease: false,
    identity, artifactManifestSha256: await hashFile(path.join(out, "artifacts/manifest.json")) };
  fs.writeFileSync(path.join(out, "release.json"), JSON.stringify(release, null, 2) + "\n");
  await verifyReleaseDirectory(out);
  console.log(JSON.stringify({ prepared: true, chainId: target.chainId, asset: assetId, token, releaseId, manifestSha256: release.artifactManifestSha256, reusedFinalKeys: source.releaseId, broadcast: false }, null, 2));
}
main().catch(error => { console.error(error instanceof Error ? error.message : "ERC-20 release preparation failed"); process.exitCode = 1; });
