/** Make a portable public challenge/review archive. Never contributes, contacts participants, or approves release. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import {
  assertPublicPhase1,
  hashFile,
  reserveCeremonyWorkspace,
} from "./ceremony-policy";
import { CIRCUITS, safeFile } from "./release-policy";
import { listFiles } from "./release-files";
import { assertPublicChallengePath } from "./ceremony-handoff-policy";

const root = path.resolve(import.meta.dirname, "../../..");
async function main() {
  const args = process.argv.slice(2);
  if (
    args.length !== 6 ||
    args[0] !== "--ceremony" ||
    args[2] !== "--manifest-sha256" ||
    args[4] !== "--out" ||
    !/^[0-9a-f]{64}$/.test(args[3])
  )
    throw new Error(
      "Usage: npm run zk:v2:ceremony:handoff -- --ceremony <initial-snapshot> --manifest-sha256 <authenticated-sha256> --out ceremonies/<new-handoff>"
    );
  const ceremony = fs.realpathSync(path.resolve(root, args[1]));
  const manifest = safeFile(ceremony, "manifest.json");
  if ((await hashFile(manifest)) !== args[3])
    throw new Error("Ceremony manifest digest mismatch");
  const setup = JSON.parse(fs.readFileSync(manifest, "utf8"));
  if (
    setup.schemaVersion !== 1 ||
    setup.phase2ContributionCount !== 0 ||
    setup.productionReady !== false ||
    setup.broadcastAllowed !== false
  )
    throw new Error(
      "Expected an unapproved initial challenge with zero contributions"
    );
  for (const name of CIRCUITS)
    if (setup.circuits?.[name]?.phase2ContributionCount !== 0)
      throw new Error("Initial keys only");
  const files = {
    ...setup.sources,
    ...Object.assign({}, ...CIRCUITS.map(name => setup.circuits[name].files)),
    [setup.phase1.path]: setup.phase1,
  };
  for (const [file, expected] of Object.entries(files) as [
    string,
    { sha256: string; bytes: number },
  ][]) {
    assertPublicChallengePath(file);
    const source = safeFile(ceremony, file);
    if (
      fs.statSync(source).size !== expected.bytes ||
      (await hashFile(source)) !== expected.sha256
    )
      throw new Error("Snapshot integrity mismatch: " + file);
  }
  assertPublicPhase1(
    await hashFile(safeFile(ceremony, setup.phase1.path), "blake2b512")
  );
  for (const file of [
    "circuits/v2/withdraw.circom",
    "circuits/v2/commitment.circom",
    "circuits/lib/merkleProof.circom",
  ])
    if (
      (await hashFile(path.join(root, file))) !==
      setup.sources["sources/" + file]?.sha256
    )
      throw new Error(
        "Current circuit differs from the selected initial challenge"
      );
  const out = reserveCeremonyWorkspace(root, args[5]);
  const archive = out + ".tar.gz";
  const evidencePath = path.join(
    root,
    "docs/security",
    path.basename(out) + "-handoff.json"
  );
  if (fs.existsSync(archive) || fs.existsSync(evidencePath))
    throw new Error("Handoff archive or evidence already exists");
  const copy = (source: string, relative: string) => {
    if (!fs.lstatSync(source).isFile() || fs.lstatSync(source).isSymbolicLink())
      throw new Error("Only ordinary files may enter the archive");
    const dest = path.join(out, relative);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
  };
  for (const file of ["manifest.json", ...Object.keys(files)])
    copy(safeFile(ceremony, file), "ceremonies/challenge/" + file);
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8")
  );
  packageJson.scripts = {
    "ceremony:participant": "node scripts/privacy/v2/ceremony-participant.mjs",
  };
  fs.writeFileSync(
    path.join(out, "package.json"),
    JSON.stringify(packageJson, null, 2) + "\n",
    { flag: "wx" }
  );
  copy(path.join(root, "package-lock.json"), "package-lock.json");
  copy(
    path.join(root, "scripts/privacy/v2/contribution-worker.ts"),
    "scripts/privacy/v2/contribution-worker.ts"
  );
  const bundled = await build({
    entryPoints: [
      path.join(root, "scripts/privacy/v2/ceremony-participant.ts"),
    ],
    outfile: path.join(out, "scripts/privacy/v2/ceremony-participant.mjs"),
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    packages: "external",
    metafile: true,
  });
  for (const file of [
    "contracts/src/v2/PrivacyPoolV2.sol",
    "contracts/src/v2/PrivacyPoolV2ETH.sol",
    "contracts/src/v2/PrivacyPoolV2ERC20.sol",
    "contracts/src/v2/factories/PrivacyPoolV2Factory.sol",
    "contracts/src/v2/factories/PrivacyPoolV2ETHFactory.sol",
    "contracts/src/v2/factories/PrivacyPoolV2ERC20Factory.sol",
    "contracts/src/MerkleTreeWithHistory.sol",
    "contracts/src/interfaces/IVerifiers.sol",
    "docs/privacy-pools/independent-ceremony.md",
    "docs/privacy-pools/permissionless-pools.md",
    "docs/privacy-pools/erc20-mainnet.md",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
  ])
    copy(path.join(root, file), "review-source/" + file);
  // Published successful verification is supporting evidence; a participant's default run verifies phase 1 afresh.
  copy(
    path.join(root, "docs/security/mainnet-phase1-verification.json"),
    "evidence/mainnet-phase1-verification.json"
  );
  fs.writeFileSync(
    path.join(out, "README.md"),
    `# Hylsia initial challenge and independent review handoff\n\n` +
      `Status: awaiting independent circuit review and contributions. Zero contributions in the included keys. No audit or production approval.\n\n` +
      `Authenticate the archive digest through a separate trusted channel before installing or executing anything. Inspect the source snapshot and tools.\n` +
      `The original ceremony manifest SHA-256 is \`${args[3]}\`. The entire archive inventory is in handoff.json.\n\n` +
      `Use Node.js 24 and npm 11.6.2. Run \`npm ci\`, then:\n\n` +
      "```sh\nnpm run ceremony:participant -- --action verify \\\n  --ceremony ceremonies/challenge \\\n  --manifest-sha256 " +
      args[3] +
      " \\\n  --withdraw-zkey ceremonies/challenge/withdraw/withdraw_0000.zkey \\\n  --withdraw-sha256 " +
      setup.circuits.withdraw.files["withdraw/withdraw_0000.zkey"].sha256 +
      " \\\n  --commitment-zkey ceremonies/challenge/commitment/commitment_0000.zkey \\\n  --commitment-sha256 " +
      setup.circuits.commitment.files["commitment/commitment_0000.zkey"]
        .sha256 +
      " \\\n  --out ceremonies/my-verification\n```\n\n" +
      `This defaults to fresh full phase-1 verification, which can take tens of minutes. Do not use the repository-only cached-evidence flag here.\n` +
      `After reviewing both circuits, change the action to contribute, choose a new output directory and add \`--name your-public-handle\`.\n` +
      `The coordinator must provide the current authenticated keys for each successive round: parallel responses to the initial keys cannot be combined by concatenation.\n` +
      `Return only the two response zkeys, response.json and public verification logs. Keep entropy private; the worker generates it internally.\n` +
      `Public names do not establish independent identities, and tooling cannot prove entropy erasure. The coordinator must verify each response against the exact preceding keys.\n` +
      `Do not use initial or response keys as live proving assets. Final beacon, exact-release review, final-key testing and new pool deployment remain outstanding.\n`,
    { flag: "wx" }
  );
  const inventory = await listFiles(out);
  const toolSources = Object.fromEntries(
    await Promise.all(
      Object.keys(bundled.metafile!.inputs).map(async input => [
        input,
        await hashFile(path.resolve(root, input)),
      ])
    )
  );
  const handoff = {
    schemaVersion: 1,
    purpose:
      "Initial challenges, independent circuit review and sequential contributions",
    createdAt: new Date().toISOString(),
    ceremonyManifestSha256: args[3],
    phase2ContributionCount: 0,
    independenceEstablished: false,
    independentReview: false,
    productionReady: false,
    broadcastAllowed: false,
    containsEnvironmentFiles: false,
    containsPrivateKeys: false,
    includesInstalledNodeModules: false,
    includesCircuitDependencySources: true,
    requiredNode: "24",
    toolSources,
    files: inventory,
  };
  fs.writeFileSync(
    path.join(out, "handoff.json"),
    JSON.stringify(handoff, null, 2) + "\n",
    { flag: "wx" }
  );
  execFileSync("tar", ["-czf", archive, "-C", out, "."], {
    env: { PATH: process.env.PATH ?? "" },
  });
  const digest = await hashFile(archive);
  fs.writeFileSync(
    archive + ".sha256",
    digest + "  " + path.basename(archive) + "\n",
    { flag: "wx" }
  );
  const evidence = {
    schemaVersion: 1,
    createdAt: handoff.createdAt,
    workspace: path.relative(root, out),
    archive: path.relative(root, archive),
    archiveSha256: digest,
    archiveBytes: fs.statSync(archive).size,
    manifestSha256: await hashFile(path.join(out, "handoff.json")),
    fileCount: Object.keys(inventory).length + 1,
    sourceReviewRequired: true,
    independentParticipantsEstablished: false,
    independentAudit: false,
    productionReady: false,
    broadcastAllowed: false,
    mainnetTransactionsSent: 0,
  };
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(JSON.stringify(evidence, null, 2));
}
main().catch(error => {
  console.error(
    error instanceof Error
      ? error.message
      : "Independent handoff preparation failed"
  );
  process.exitCode = 1;
});
