/** Dedicated, single-writer Ethereum USDC publisher. No project .env, web app, relayer or owner signer. */
import { createServer } from "node:http";
import fs from "node:fs";
import {
  createPublicClient,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  type Hex,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { PRIVACY_POOL_ABI } from "../../shared/privacy/abi";
import { ethereumMainnet } from "../../shared/privacy/chains";
import {
  workerIsHealthy,
  type ASPWorkerStatus,
} from "../../shared/privacy/aspAutomation";
import record from "../../contracts/deployments/erc20/1-usdc.json";
import settings from "../../config/asp-worker.json";
import { withPoolAsset } from "./assetContext";
import {
  autoPublishTick,
  startAutoPublisher,
  type AutoPublishTick,
} from "./autoPublish";
import { privacyConfig, resetPrivacyConfig } from "./config";
import { PUBLISH_GAS, GAS_PRICE_MARGIN } from "./funding";

export const ASP_WORKER_POLICY = Object.freeze({
  ...settings,
  pool: getAddress(settings.pool),
  publisher: getAddress(settings.publisher),
});
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Read-only, block-consistent evidence; --prepare works before publisher rotation and without a key. */
export async function inspectASPWorker(client: PublicClient) {
  if ((await client.getChainId()) !== 1)
    throw new Error("ASP worker RPC must be Ethereum mainnet (chain 1).");
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const pool = ASP_WORKER_POLICY.pool;
  const [code, owner, publisher, balance, gasPrice, asset, scope] =
    await Promise.all([
      client.getCode({ address: pool, blockNumber }),
      client.readContract({
        address: pool,
        abi: PRIVACY_POOL_ABI,
        functionName: "owner",
        blockNumber,
      }),
      client.readContract({
        address: pool,
        abi: PRIVACY_POOL_ABI,
        functionName: "aspPostman",
        blockNumber,
      }),
      client.getBalance({ address: ASP_WORKER_POLICY.publisher, blockNumber }),
      client.getGasPrice(),
      client.readContract({
        address: pool,
        abi: PRIVACY_POOL_ABI,
        functionName: "ASSET",
        blockNumber,
      }),
      client.readContract({
        address: pool,
        abi: PRIVACY_POOL_ABI,
        functionName: "SCOPE",
        blockNumber,
      }),
    ]);
  if (
    !code ||
    keccak256(code) !== record.runtimeCodeHash ||
    !same(asset, record.asset) ||
    scope !== BigInt(record.scope)
  )
    throw new Error(
      "ASP worker pool identity does not match the pinned Ethereum USDC deployment."
    );
  if (
    [owner, record.owner, record.deployer].some(address =>
      same(address, ASP_WORKER_POLICY.publisher)
    )
  )
    throw new Error(
      "The dedicated ASP publisher must be separate from current owner and recorded owner/deployer."
    );
  const required = gasPrice * PUBLISH_GAS * GAS_PRICE_MARGIN;
  return {
    chainId: 1,
    pool,
    blockNumber: String(blockNumber),
    owner,
    publisher,
    expectedPublisher: ASP_WORKER_POLICY.publisher,
    roleReady: same(publisher, ASP_WORKER_POLICY.publisher),
    balanceWei: String(balance),
    requiredGasWei: String(required),
    funded: balance >= required,
  };
}

export async function prepareASPRotation(client: PublicClient) {
  const inspection = await inspectASPWorker(client);
  if (inspection.roleReady)
    return { inspection, unsigned: null, simulation: "already_configured" };
  const args = [ASP_WORKER_POLICY.publisher] as const;
  await client.simulateContract({
    address: ASP_WORKER_POLICY.pool,
    abi: PRIVACY_POOL_ABI,
    functionName: "setASPPostman",
    args,
    account: inspection.owner,
  });
  return {
    inspection,
    unsigned: {
      chainId: 1,
      from: inspection.owner,
      to: ASP_WORKER_POLICY.pool,
      value: "0",
      data: encodeFunctionData({
        abi: PRIVACY_POOL_ABI,
        functionName: "setASPPostman",
        args,
      }),
    },
    simulation: "passed_eth_call_only",
  };
}

export function workerPublicClient(
  env: NodeJS.ProcessEnv = process.env
): PublicClient {
  const url = new URL(env.ASP_WORKER_RPC_URL || "https://rpc.mevblocker.io");
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("Configure an HTTPS ASP_WORKER_RPC_URL.");
  return createPublicClient({
    chain: ethereumMainnet,
    transport: http(url.href, { timeout: 8000, retryCount: 1 }),
  }) as PublicClient;
}

/** Intentionally does not accept inline keys and is never called by --check/--prepare. */
export function loadDedicatedASPKey(env: NodeJS.ProcessEnv = process.env): Hex {
  const path = env.ASP_WORKER_KEY_FILE;
  if (!path)
    throw new Error(
      "ASP_WORKER_KEY_FILE must name the dedicated publisher secret file."
    );
  const stat = fs.lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error("ASP worker secret must be a private regular file (0600).");
  const key = fs.readFileSync(path, "utf8").trim();
  if (
    !/^0x[\da-fA-F]{64}$/.test(key) ||
    !same(privateKeyToAccount(key as Hex).address, ASP_WORKER_POLICY.publisher)
  )
    throw new Error(
      "ASP worker secret does not match the dedicated publisher."
    );
  return key as Hex;
}

export function requireWorkerOptIn(env: NodeJS.ProcessEnv): void {
  if (env.ASP_WORKER_ENABLE_MAINNET !== "true")
    throw new Error(
      "--run requires ASP_WORKER_ENABLE_MAINNET=true; check/prepare never sign."
    );
  if (env.VERCEL)
    throw new Error(
      "Run the ASP worker on a persistent host, outside Vercel functions."
    );
  if (
    Object.entries(env).some(
      ([name, value]) =>
        value &&
        /^(?:DEPLOY_PRIVATE_KEY|PRIVACY_(?:DEPLOYER|OWNER|RELAYER|ASP_POSTMAN)_PRIVATE_KEY)/.test(
          name
        )
    )
  )
    throw new Error(
      "Remove inherited deployment, owner, relayer and legacy publisher secrets from the ASP worker environment."
    );
}

export function createWorkerStatusHandler(read: () => ASPWorkerStatus) {
  return (
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
  ) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (
      req.method !== "GET" ||
      !["/health/live", "/health/ready", "/status"].includes(req.url ?? "")
    ) {
      res.statusCode = 404;
      res.end('{"error":"not_found"}');
      return;
    }
    const worker = read();
    const healthy = workerIsHealthy(worker);
    if (req.url === "/health/ready") res.statusCode = healthy ? 200 : 503;
    res.end(
      JSON.stringify(
        req.url === "/status"
          ? worker
          : { ok: req.url === "/health/live" || healthy }
      )
    );
  };
}

export function createASPWorkerTick(
  client: PublicClient,
  publish: () => Promise<AutoPublishTick> = () =>
    withPoolAsset("usdc", () => autoPublishTick(1))
) {
  return async (): Promise<AutoPublishTick> => {
    const checked = await inspectASPWorker(client); // fresh role, code and balance on every tick
    if (!checked.roleReady) throw new Error("Publisher role changed.");
    if (!checked.funded)
      return {
        outcome: "unfunded",
        detail: "dedicated ASP publisher needs ETH for gas",
      };
    return publish();
  };
}

export async function runASPWorker(env: NodeJS.ProcessEnv = process.env) {
  requireWorkerOptIn(env); // before RPC or secret loading
  const client = workerPublicClient(env);
  const initial = await inspectASPWorker(client);
  if (!initial.roleReady)
    throw new Error(
      "Owner must first confirm setASPPostman for the dedicated publisher; nothing was signed."
    );
  const key = loadDedicatedASPKey(env);
  const port = Number(env.ASP_WORKER_PORT ?? 4318);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid ASP_WORKER_PORT.");
  const lockPath =
    env.ASP_WORKER_LOCK_FILE || "/tmp/hylsia-ethereum-usdc-asp.lock";
  const lock = fs.openSync(lockPath, "wx", 0o600);
  fs.writeFileSync(lock, String(process.pid));
  let status: ASPWorkerStatus = {
    version: 1,
    chainId: 1,
    pool: ASP_WORKER_POLICY.pool,
    publisher: ASP_WORKER_POLICY.publisher,
    intervalSeconds: ASP_WORKER_POLICY.intervalSeconds,
    checkedAt: 0,
    outcome: "starting",
    lastSubmittedAt: null,
    txHash: null,
  };
  let stopped = false;
  const cleanup = () => {
    if (!stopped) {
      stopped = true;
      fs.closeSync(lock);
      fs.unlinkSync(lockPath);
    }
  };
  // No loadEnv import. Only one asset-specific service key enters the publisher runtime.
  Object.assign(process.env, {
    NODE_ENV: "production",
    PRIVACY_ENABLE_MAINNET_APP: "true",
    PRIVACY_CHAIN_IDS: "1",
    PRIVACY_ASSET: "usdc",
    PRIVACY_RPC_URL_1: env.ASP_WORKER_RPC_URL || "https://rpc.mevblocker.io",
    PRIVACY_ASP_POSTMAN_PRIVATE_KEY_1_USDC: key,
    PRIVACY_ASP_AUTO_PUBLISH_SECONDS: String(ASP_WORKER_POLICY.intervalSeconds),
    PRIVACY_ASP_WORKER_STATUS_URL: "",
  });
  resetPrivacyConfig();
  const server = createServer(createWorkerStatusHandler(() => status));
  let scheduler: ReturnType<typeof startAutoPublisher> = null;
  let inFlight: Promise<AutoPublishTick> | null = null;
  let stopping = false;
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, env.ASP_WORKER_BIND || "127.0.0.1", resolve);
    });
    scheduler = withPoolAsset("usdc", () => {
      const chains = privacyConfig().chains;
      if (
        chains.length !== 1 ||
        chains[0].chainId !== 1 ||
        !same(chains[0].pool ?? "", ASP_WORKER_POLICY.pool)
      )
        throw new Error(
          "Worker profile must contain only the pinned Ethereum USDC pool."
        );
      const tick = createASPWorkerTick(client);
      return startAutoPublisher({
        firstTickSeconds: 1,
        tick: () => {
          if (stopping)
            return Promise.resolve({
              outcome: "waiting",
              detail: "worker is stopping",
            });
          inFlight = tick().finally(() => {
            inFlight = null;
          });
          return inFlight;
        },
        onTick: (_chain, tick) => {
          const at = Date.now();
          status = {
            ...status,
            checkedAt: at,
            outcome: ["no_pool", "no_key"].includes(tick.outcome)
              ? "failed"
              : (tick.outcome as ASPWorkerStatus["outcome"]),
            lastSubmittedAt:
              tick.outcome === "posted" ? at : status.lastSubmittedAt,
            txHash: tick.txHash ?? status.txHash,
          };
        },
      });
    });
    if (!scheduler) throw new Error("Publisher schedule did not start.");
  } catch (error) {
    scheduler?.stop();
    server.close();
    cleanup();
    throw error;
  }
  const stop = async () => {
    stopping = true;
    scheduler?.stop();
    await inFlight?.catch(() => {});
    status = { ...status, outcome: "stopped" };
    server.close();
    cleanup();
  };
  console.log(
    JSON.stringify({
      mode: "dedicated-asp-worker",
      chainId: 1,
      pool: ASP_WORKER_POLICY.pool,
      publisher: ASP_WORKER_POLICY.publisher,
      intervalSeconds: status.intervalSeconds,
    })
  );
  return { stop, status: () => status };
}
