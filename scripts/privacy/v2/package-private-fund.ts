/** Package the built application for the existing Vercel project. No credentials, source checkout or signing. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import dotenv from "dotenv";
import { PRIVATE_FUND_ENABLED } from "../../../shared/privacy/features";
import originDeployment from "../../../contracts/deployments/erc20/1-usdc.json";

const root = path.resolve(import.meta.dirname, "../../..");
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function collect(directory: string, prefix = ""): string[] {
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap(entry => {
      if (entry.isSymbolicLink())
        throw new Error("Deployment input contains a symbolic link");
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory()
        ? collect(path.join(directory, entry.name), name)
        : entry.isFile()
          ? [name]
          : [];
    })
    .sort();
}

export function packageApplicationRelease(
  repository: string,
  destination: string,
  kind: "private-fund" | "funds-origin" = "private-fund"
) {
  const target = path.resolve(destination);
  if (fs.existsSync(target))
    throw new Error(
      "Release destination already exists; keep the previous release intact"
    );
  const sources = [
    "dist/public",
    "dist/serverless/index.mjs",
    "api/index.js",
    "package.json",
    "package-lock.json",
    "vercel.json",
  ];
  for (const name of sources) {
    const file = path.join(repository, name);
    const parts = name.split("/");
    if (
      !fs.existsSync(file) ||
      parts.some((_, i) =>
        fs
          .lstatSync(path.join(repository, ...parts.slice(0, i + 1)))
          .isSymbolicLink()
      )
    )
      throw new Error("Missing or unsafe deployment input: " + name);
  }
  if (!fs.existsSync(path.join(repository, "dist/public/index.html")))
    throw new Error("Build the client before packaging");
  collect(path.join(repository, "dist/public"));
  const secrets: Array<{ name: string; value: string }> = [];
  for (const file of [".env", ".env.local"]) {
    const envFile = path.join(repository, file);
    if (!fs.existsSync(envFile)) continue;
    for (const [name, value] of Object.entries(
      dotenv.parse(fs.readFileSync(envFile))
    )) {
      if (
        /(?:^|_)(?:PRIVATE_KEY|SECRET|PASSWORD|ACCESS_TOKEN|VERCEL_TOKEN|API_KEY)(?:_[A-Z0-9]+)*$/.test(
          name
        ) &&
        value.trim().length >= 16
      ) {
        secrets.push({ name, value: value.trim() });
      }
    }
  }
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true });
  const staging = fs.mkdtempSync(path.join(parent, ".private-fund-stage-"));
  try {
    for (const name of sources)
      fs.cpSync(path.join(repository, name), path.join(staging, name), {
        recursive: true,
      });
    const project = JSON.parse(
      fs.readFileSync(path.join(staging, "package.json"), "utf8")
    );
    project.scripts = { build: "node verify-build.mjs" };
    fs.writeFileSync(
      path.join(staging, "package.json"),
      JSON.stringify(project, null, 2) + "\n"
    );
    const hosting = JSON.parse(
      fs.readFileSync(path.join(staging, "vercel.json"), "utf8")
    );
    hosting.buildCommand = "node verify-build.mjs";
    fs.writeFileSync(
      path.join(staging, "vercel.json"),
      JSON.stringify(hosting, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.join(staging, ".vercelignore"),
      ".env\n.env.*\n.secrets/\n.aws/\n"
    );
    fs.writeFileSync(
      path.join(staging, "verify-build.mjs"),
      `import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const manifest = JSON.parse(fs.readFileSync('release-manifest.json','utf8'));
for (const file of manifest.files) {
  if (!file.path || file.path.startsWith('/') || file.path.split('/').some(part => part === '..' || part === '.')) throw new Error('Unsafe manifest path');
  const bytes = fs.readFileSync(path.resolve(file.path));
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error('Release integrity check failed: '+file.path);
}
console.log('Verified '+manifest.files.length+' prebuilt release files. No application rebuild or transaction was performed.');
`
    );
    const files = collect(staging).map(name => {
      const bytes = fs.readFileSync(path.join(staging, name));
      for (const secret of secrets) {
        const variants = [secret.value];
        if (/^(?:0x)?[\da-fA-F]{64}$/.test(secret.value))
          variants.push(
            secret.value.replace(/^0x/, "").toLowerCase(),
            secret.value.replace(/^0x/, "").toUpperCase()
          );
        if (variants.some(value => bytes.includes(Buffer.from(value))))
          throw new Error(
            "Deployment output contains a private environment value: " +
              secret.name
          );
      }
      return { path: name, sha256: sha256(bytes), bytes: bytes.length };
    });
    const profile =
      kind === "funds-origin"
        ? {
            format: "hylsia-funds-origin-release",
            version: 1,
            features: [
              "ethereum-usdc-funds-origin-certificate",
              "recipient-eip712-signature-and-fresh-verifier-challenge",
              "independent-read-only-rpc-historical-verification",
              "shared-dashboard-without-vault-or-api-provider",
              "local-json-and-print-export",
              "no-certificate-api-analytics-or-remote-font-loading",
              "existing-hylsia-flows-preserved",
            ],
            fundsOriginScope: {
              chainId: 1,
              pool: originDeployment.pool,
              asset: originDeployment.asset,
              recipient: "EOA",
              action: "direct-private-withdrawal",
              requiresNewContract: false,
              requiresOnchainTransaction: false,
              recipientSignsOffchainExplicitly: true,
            },
          }
        : {
            format: "hylsia-private-fund-release",
            version: 3,
            features: [
              "hylsia-circom-groth16-private-funding",
              "verified-backup-before-new-deposit",
              "relayer-only-funding-with-other-eligible-participants",
              "reviewed-polymarket-bridge-destination",
              "encrypted-funding-history",
              "local-privacy-facts-and-user-chosen-wait-conditions",
              "encrypted-waiting-plans-with-fresh-review",
              "cross-tab-funding-submission-reservations",
              "source-receipt-recovery-and-pusd-credit-verification",
              "destination-credit-separate-from-source-attribution",
              "existing-hylsia-flows-preserved",
            ],
            privateFundProtocol: "hylsia-privacy-pools",
            circuitLanguage: "circom",
            proofSystem: "groth16",
            privateFundFlowImplemented: true,
          };
    const manifest = {
      ...profile,
      createdAt: new Date().toISOString(),
      privateFundEnabled: PRIVATE_FUND_ENABLED,
      privateFundActivation: PRIVATE_FUND_ENABLED
        ? "live-pool-eligibility-and-relayer-checks"
        : "disabled-by-feature-config",
      independentAudit: false,
      deploymentPerformed: false,
      transactionsSigned: 0,
      mainnetFundingValidated: false,
      requiredOperatorActions:
        kind === "funds-origin"
          ? [
              "Deploy this package to the existing Hylsia Vercel project",
              "Verify production certificate routes, static fonts, artifacts and API health",
              "Validate an eligible finalized Ethereum USDC withdrawal in the user's browser",
              "The recipient signs a fresh certificate challenge in their own wallet",
            ]
          : [
              "Deploy to the existing Hylsia hosting project",
              "Provision and fund dedicated Hylsia withdrawal relayers on the selected asset and chain",
              "Publish actual eligible ASP roots with the authorized publisher wallet",
              "Wait for other eligible participants; own deposits cannot provide privacy cover",
              "Validate live Polymarket credit with an explicitly authorized user and spending limit",
            ],
      files,
    };
    const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
    fs.writeFileSync(
      path.join(staging, "release-manifest.json"),
      manifestBytes
    );
    fs.renameSync(staging, target);
    return {
      directory: target,
      manifestSha256: sha256(manifestBytes),
      fileCount: files.length,
      bytes: files.reduce((sum, file) => sum + file.bytes, 0),
      deployed: false,
      signedTransactions: 0,
    };
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

/** Retain the existing operator command and callers; both release types share the same secret-safe packager. */
export function packagePrivateFundRelease(
  repository: string,
  destination: string
) {
  return packageApplicationRelease(repository, destination, "private-fund");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--out")
    throw new Error(
      "Usage: package-private-fund.ts --out <new-release-directory>"
    );
  console.log(
    JSON.stringify(
      packagePrivateFundRelease(root, path.resolve(root, args[1])),
      null,
      2
    )
  );
}
