import type { Address } from "viem";
import {
  aspWorkerStatusSchema,
  workerIsFresh,
  workerIsHealthy,
  type ASPAutomation,
} from "../../shared/privacy/aspAutomation";
import { publisherServices, type Funding } from "./funding";
import { keyAddress } from "./config";
import { getPublicClient } from "./chain";
import { requireDedicatedASPSigner } from "./aspSignerPolicy";
import { isMainnetChainId } from "../../shared/privacy/mainnetTargets";
import policy from "../../config/asp-worker.json";
import type { PrivacyChainConfig } from "./config";

/** Operator-configured read-only URL. No visitor input, credential, redirect or on-demand publish request. */
async function fetchASPWorkerMonitor(
  cfg: Pick<PrivacyChainConfig, "chainId" | "pool" | "assetId">,
  postman: Address,
  options: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; now?: number } = {}
): Promise<ASPAutomation | undefined> {
  const env = options.env ?? process.env;
  const urlText = env.PRIVACY_ASP_WORKER_STATUS_URL;
  if (
    !urlText ||
    cfg.chainId !== policy.chainId ||
    cfg.assetId !== policy.assetId ||
    cfg.pool?.toLowerCase() !== policy.pool.toLowerCase()
  )
    return undefined;
  try {
    const url = new URL(urlText);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" &&
        !(
          url.protocol === "http:" &&
          loopback &&
          env.NODE_ENV !== "production"
        ))
    )
      throw new Error();
    const response = await (options.fetch ?? fetch)(url, {
      signal: AbortSignal.timeout(2500),
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
    });
    if (!response.ok || !response.body) throw new Error();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) throw new Error();
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const worker = aspWorkerStatusSchema.parse(
      JSON.parse(Buffer.concat(chunks).toString("utf8"))
    );
    if (
      worker.pool.toLowerCase() !== cfg.pool.toLowerCase() ||
      worker.publisher.toLowerCase() !== postman.toLowerCase() ||
      worker.publisher.toLowerCase() !== policy.publisher.toLowerCase()
    )
      throw new Error();
    return workerIsFresh(worker, options.now)
      ? { state: "verified", worker }
      : { state: "stale" };
  } catch {
    return { state: "unavailable" };
  }
}

const memo = new Map<
  string,
  { until: number; promise: Promise<ASPAutomation | undefined> }
>();
export function readASPWorkerMonitor(
  cfg: Pick<PrivacyChainConfig, "chainId" | "pool" | "assetId">,
  postman: Address,
  options: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; now?: number } = {}
): Promise<ASPAutomation | undefined> {
  if (Object.keys(options).length)
    return fetchASPWorkerMonitor(cfg, postman, options);
  const key = `${process.env.PRIVACY_ASP_WORKER_STATUS_URL ?? ""}|${cfg.chainId}|${cfg.assetId}|${cfg.pool}|${postman}`;
  const prior = memo.get(key);
  if (prior && Date.now() < prior.until)
    return prior.promise.then(result =>
      result?.state === "verified" && !workerIsFresh(result.worker)
        ? { state: "stale" }
        : result
    );
  const promise = fetchASPWorkerMonitor(cfg, postman);
  memo.set(key, { until: Date.now() + 15_000, promise });
  if (memo.size > 16) memo.delete(memo.keys().next().value!);
  return promise;
}

/** Overall publication availability; the web API itself still has no signer or write proxy to the worker. */
export async function effectivePublisherServices(
  cfg: PrivacyChainConfig,
  postman: Address,
  funding: Funding | null
) {
  const automation = await readASPWorkerMonitor(cfg, postman);
  if (automation?.state === "verified" && workerIsHealthy(automation.worker))
    return { aspCanPublish: true, aspPublishBlock: null };
  const services = publisherServices(cfg, postman, funding);
  const signer = keyAddress(cfg.aspPostmanPrivateKey);
  if (services.aspCanPublish && signer && isMainnetChainId(cfg.chainId)) {
    try {
      await requireDedicatedASPSigner(
        cfg,
        getPublicClient(cfg.chainId),
        signer
      );
    } catch {
      return { aspCanPublish: false, aspPublishBlock: "not_postman" as const };
    }
  }
  return services;
}
