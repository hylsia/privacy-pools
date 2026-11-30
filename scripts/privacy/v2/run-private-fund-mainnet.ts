/** Self-host the verified Private Fund build on loopback; no Vercel, deployment key or automatic ASP publication. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import net from "node:net";
import express from "express";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { securityHeaders } from "../../../server/_core/securityHeaders";
import { requirePrivateFundEnabled } from "../../../shared/privacy/features";

// Older packaged releases do not read today's switch. Refuse before loading a release or any signer.
requirePrivateFundEnabled();

const root = path.resolve(import.meta.dirname, "../../..");
// Match the normal server's connection window without loading its project .env.
net.setDefaultAutoSelectFamilyAttemptTimeout(1000);
const args = process.argv.slice(2);
if (args.length > 2 || (args.length && args[0] !== "--port"))
  throw new Error(
    "Usage: node --import tsx scripts/privacy/v2/run-private-fund-mainnet.ts [--port 4317]"
  );
const port = Number(args[1] ?? 4317);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid loopback port");
const release = path.join(root, "output/private-fund-release-v15");
const manifest = JSON.parse(
  fs.readFileSync(path.join(release, "release-manifest.json"), "utf8")
);
if (manifest.privateFundProtocol !== "hylsia-privacy-pools")
  throw new Error("Incorrect Private Fund release");
for (const file of manifest.files) {
  if (
    typeof file.path !== "string" ||
    path.isAbsolute(file.path) ||
    file.path.split("/").some((p: string) => p === ".." || p === ".")
  )
    throw new Error("Unsafe release path");
  const target = path.join(release, file.path);
  if (!fs.realpathSync(target).startsWith(release + path.sep))
    throw new Error("Release path escaped its directory");
  if (
    createHash("sha256").update(fs.readFileSync(target)).digest("hex") !==
    file.sha256
  )
    throw new Error("Release file changed; verify the package before running");
}
const signerPath = path.join(
  root,
  ".secrets/private-fund/ethereum-usdc-relayer.key"
);
const stat = fs.lstatSync(signerPath);
if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
  throw new Error(
    "The dedicated relayer key must be a private regular file (0600)"
  );
const key = fs.readFileSync(signerPath, "utf8").trim();
if (!/^0x[\da-fA-F]{64}$/.test(key))
  throw new Error("Invalid dedicated relayer key");
const address = privateKeyToAccount(key as Hex).address;
const metadata = JSON.parse(
  fs.readFileSync(
    path.join(root, ".secrets/private-fund/ethereum-usdc-relayer.public.json"),
    "utf8"
  )
);
if (
  address !== metadata.address ||
  metadata.chainId !== 1 ||
  metadata.asset !== "USDC" ||
  address.toLowerCase() === "0x5636835544d9d49f43dfda695a51dcb398dde6cf"
)
  throw new Error("The signer does not match the dedicated USDC relayer");
// Do not load .env: owner/deployer and unrelated service signers stay outside this runtime.
for (const name of Object.keys(process.env)) {
  if (
    /^(?:DEPLOY_PRIVATE_KEY|PRIVACY_(?:DEPLOYER|RELAYER|ASP_POSTMAN)_PRIVATE_KEY)/.test(
      name
    )
  )
    delete process.env[name];
}
Object.assign(process.env, {
  NODE_ENV: "production",
  PRIVACY_ENABLE_MAINNET_APP: "true",
  PRIVACY_CHAIN_IDS: "46630",
  PRIVACY_RPC_URL_1:
    process.env.PRIVACY_RPC_URL_1 || "https://rpc.mevblocker.io",
  PRIVACY_ASP_AUTO_PUBLISH_SECONDS: "0",
  PRIVACY_RELAYER_PRIVATE_KEY_1_USDC: key,
  PRIVACY_RELAYER_FEE_BPS_1_USDC: "50",
  // The minimum is in 6-decimal USDC units, not native ETH. Avoid subsidizing unbounded zero-fee tiny withdrawals.
  PRIVACY_RELAYER_MIN_FEE_WEI_1_USDC: "1000000",
});
const { default: handler } = await import(
  pathToFileURL(path.join(release, "dist/serverless/index.mjs")).href
);
const app = express();
app.disable("x-powered-by");
app.use(securityHeaders(true));
app.get("/health/live", (_req, res) =>
  res.json({
    ok: true,
    mode: "mainnet-loopback",
    release: path.basename(release),
    relayer: address,
    asset: "USDC",
    chainId: 1,
    automaticPublisher: false,
  })
);
app.use("/api", (req, res, next) => {
  req.url = "/api" + req.url;
  Promise.resolve(handler(req, res)).catch(next);
});
app.use(express.static(path.join(release, "dist/public"), { redirect: false }));
app.get("*", (_req, res) =>
  res.sendFile(path.join(release, "dist/public/index.html"))
);
app.use(
  (
    _err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => res.status(500).json({ error: "mainnet_runtime_error" })
);
const server = app.listen(port, "127.0.0.1", () => {
  console.log(
    JSON.stringify({
      url: `http://127.0.0.1:${port}/pools/private-fund?environment=ethereum-mainnet&asset=usdc`,
      chainId: 1,
      relayer: address,
      initialGasFundingRecorded: metadata.funded === true,
      eligibilityAndCoverRequired: true,
      publicDeployment: false,
    })
  );
});
server.on("error", () => {
  console.error("Mainnet loopback service could not bind its port");
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => server.close(() => process.exit(0)));
