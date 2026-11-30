import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, chmodSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { decodeFunctionData, keccak256 } from "viem";
import { PRIVACY_POOL_ABI } from "../../shared/privacy/abi";
import { ASP_WORKER_POLICY, inspectASPWorker, prepareASPRotation, requireWorkerOptIn, loadDedicatedASPKey, createWorkerStatusHandler, createASPWorkerTick } from "./aspWorker";
import { readASPWorkerMonitor, effectivePublisherServices } from "./aspWorkerMonitor";
import { requireDedicatedASPSigner } from "./aspSignerPolicy";
import { workerIsHealthy, type ASPWorkerStatus } from "../../shared/privacy/aspAutomation";
import { assessHealth } from "./health";
import { eligibilityProgress } from "../../client/src/privacy/eligibilityProgress";
import record from "../../contracts/deployments/erc20/1-usdc.json";

vi.mock("../../contracts/deployments/erc20/1-usdc.json", async original => {
  const actual = await original<any>();
  const { keccak256 } = await import("viem");
  return { default: { ...actual.default, runtimeCodeHash: keccak256("0x6000") } };
});
const now = 1_900_000_000_000;
const monitor = (): ASPWorkerStatus => ({ version: 1, chainId: 1, pool: ASP_WORKER_POLICY.pool, publisher: ASP_WORKER_POLICY.publisher,
  intervalSeconds: 60, checkedAt: now, outcome: "idle", lastSubmittedAt: null, txHash: null });
function rpc() {
  return {
    getChainId: vi.fn(async () => 1), getBlockNumber: vi.fn(async () => 100n), getCode: vi.fn(async () => "0x6000"),
    getBalance: vi.fn(async () => 10n ** 18n), getGasPrice: vi.fn(async () => 10n ** 9n),
    readContract: vi.fn(async ({ functionName }: any) => ({ owner: record.owner, aspPostman: record.aspPostman, ASSET: record.asset, SCOPE: BigInt(record.scope) }[functionName as string])),
    simulateContract: vi.fn(async () => ({})),
  };
}
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("dedicated ASP worker authorization and unsigned preparation", () => {
  it("pins chain/code/token/scope at one block, and reports missing rotation without a signer", async () => {
    const client = rpc();
    const result = await inspectASPWorker(client as any);
    expect(result).toMatchObject({ roleReady: false, funded: true, owner: record.owner, expectedPublisher: ASP_WORKER_POLICY.publisher });
    expect(client.readContract.mock.calls.every(([request]) => request.blockNumber === 100n && request.address === ASP_WORKER_POLICY.pool)).toBe(true);
    expect(client.simulateContract).not.toHaveBeenCalled();
  });
  it("encodes only the owner's unsigned setASPPostman transaction and simulates with eth_call", async () => {
    const client = rpc();
    const report = await prepareASPRotation(client as any);
    expect(report.simulation).toBe("passed_eth_call_only");
    expect(report.unsigned).toMatchObject({ chainId: 1, from: record.owner, to: ASP_WORKER_POLICY.pool, value: "0" });
    expect(decodeFunctionData({ abi: PRIVACY_POOL_ABI, data: report.unsigned!.data })).toMatchObject({ functionName: "setASPPostman", args: [ASP_WORKER_POLICY.publisher] });
    expect(client.simulateContract).toHaveBeenCalledTimes(1);
    expect(Object.keys(client)).not.toContain("writeContract");
  });
  it.each(["chain", "code", "asset", "scope", "owner"])("rejects an unsafe %s before preparing a transaction", async problem => {
    const client = rpc();
    if (problem === "chain") client.getChainId.mockResolvedValue(4663);
    if (problem === "code") client.getCode.mockResolvedValue("0x6001");
    const read = client.readContract.getMockImplementation()!;
    if (["asset", "scope", "owner"].includes(problem)) client.readContract.mockImplementation(async request => {
      if (request.functionName === ({ asset: "ASSET", scope: "SCOPE", owner: "owner" } as any)[problem])
        return problem === "scope" ? 0n : ASP_WORKER_POLICY.publisher;
      return read(request);
    });
    await expect(prepareASPRotation(client as any)).rejects.toThrow();
    expect(client.simulateContract).not.toHaveBeenCalled();
  });
  it("does not create a new rotation when the new publisher is already appointed", async () => {
    const client = rpc(); const read = client.readContract.getMockImplementation()!;
    client.readContract.mockImplementation(async request => request.functionName === "aspPostman" ? ASP_WORKER_POLICY.publisher : read(request));
    expect((await prepareASPRotation(client as any)).unsigned).toBeNull();
    expect(client.simulateContract).not.toHaveBeenCalled();
  });
  it("pauses for low gas, resumes, and refuses the next tick if the owner/publisher role changes", async () => {
    const client = rpc(); const read = client.readContract.getMockImplementation()!;
    client.readContract.mockImplementation(async request => request.functionName === "aspPostman" ? ASP_WORKER_POLICY.publisher : read(request));
    client.getBalance.mockResolvedValue(0n);
    const publish = vi.fn(async () => ({ outcome: "idle", detail: "current" } as const));
    const tick = createASPWorkerTick(client as any, publish);
    expect((await tick()).outcome).toBe("unfunded");
    expect(publish).not.toHaveBeenCalled();
    client.getBalance.mockResolvedValue(10n ** 18n);
    expect((await tick()).outcome).toBe("idle");
    expect(publish).toHaveBeenCalledTimes(1);
    client.readContract.mockImplementation(async request => ["owner", "aspPostman"].includes(request.functionName) ? ASP_WORKER_POLICY.publisher : read(request));
    await expect(tick()).rejects.toThrow("separate");
    expect(publish).toHaveBeenCalledTimes(1);
  });
  it("refuses run without explicit opt-in and rejects inherited owner/relayer keys or Vercel", () => {
    expect(() => requireWorkerOptIn({})).toThrow("requires");
    expect(() => requireWorkerOptIn({ ASP_WORKER_ENABLE_MAINNET: "true", VERCEL: "1" })).toThrow("persistent host");
    for (const name of ["DEPLOY_PRIVATE_KEY", "PRIVACY_OWNER_PRIVATE_KEY", "PRIVACY_RELAYER_PRIVATE_KEY_1_USDC", "PRIVACY_ASP_POSTMAN_PRIVATE_KEY_1_USDC"])
      expect(() => requireWorkerOptIn({ ASP_WORKER_ENABLE_MAINNET: "true", [name]: "never-print-this" })).toThrow("inherited");
    expect(() => requireWorkerOptIn({ ASP_WORKER_ENABLE_MAINNET: "true" })).not.toThrow();
  });
  it("the real CLI refuses opt-out run before trying an absent secret file or RPC", () => {
    try {
      execFileSync(process.execPath, ["--import", "tsx", "scripts/privacy/v2/asp-worker.ts", "--run"], {
        env: { PATH: process.env.PATH, HOME: process.env.HOME, ASP_WORKER_ENABLE_MAINNET: "false", ASP_WORKER_KEY_FILE: "/must-not-read/private", ASP_WORKER_RPC_URL: "https://secret.invalid/never-print" }, stdio: "pipe", timeout: 15000,
      });
      throw new Error("CLI unexpectedly ran");
    } catch (error: any) {
      expect(error.status).toBe(1);
      expect(String(error.stderr)).toContain("refused");
      expect(String(error.stderr)).not.toMatch(/must-not-read|secret.invalid|never-print/);
    }
  });
  it("rejects public, linked, malformed and wrong-account secret files", () => {
    const dir = mkdtempSync(join(tmpdir(), "asp-worker-")); dirs.push(dir);
    const file = join(dir, "test.key");
    writeFileSync(file, "0x" + "01".repeat(32), { mode: 0o644 });
    expect(() => loadDedicatedASPKey({ ASP_WORKER_KEY_FILE: file })).toThrow("0600");
    chmodSync(file, 0o600);
    expect(() => loadDedicatedASPKey({ ASP_WORKER_KEY_FILE: file })).toThrow("dedicated publisher");
    const link = join(dir, "link.key"); symlinkSync(file, link);
    expect(() => loadDedicatedASPKey({ ASP_WORKER_KEY_FILE: link })).toThrow("private regular");
    writeFileSync(file, "invalid");
    expect(() => loadDedicatedASPKey({ ASP_WORKER_KEY_FILE: file })).toThrow();
  });
  it("rechecks live owner/postman roles before every server signing attempt", async () => {
    const client = rpc(); const read = client.readContract.getMockImplementation()!;
    client.readContract.mockImplementation(async request => request.functionName === "aspPostman" ? ASP_WORKER_POLICY.publisher : read(request));
    const cfg = { chainId: 1, pool: ASP_WORKER_POLICY.pool, assetId: "usdc", relayerPrivateKey: null } as any;
    await expect(requireDedicatedASPSigner(cfg, client as any, ASP_WORKER_POLICY.publisher)).resolves.toBeUndefined();
    client.readContract.mockImplementation(async request => ["owner", "aspPostman"].includes(request.functionName) ? ASP_WORKER_POLICY.publisher : read(request));
    await expect(requireDedicatedASPSigner(cfg, client as any, ASP_WORKER_POLICY.publisher)).rejects.toThrow("dedicated publisher");
    client.readContract.mockImplementation(async request => read(request));
    await expect(requireDedicatedASPSigner(cfg, client as any, record.owner)).rejects.toThrow("dedicated publisher");
    expect(client.simulateContract).not.toHaveBeenCalled();
  });
});
describe("read-only worker monitoring", () => {
  const cfg = { chainId: 1, assetId: "usdc", pool: ASP_WORKER_POLICY.pool } as const;
  const options = (data: any = monitor()) => ({ now, env: { NODE_ENV: "production", PRIVACY_ASP_WORKER_STATUS_URL: "https://operator.invalid/status" },
    fetch: vi.fn(async () => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } })) as any });
  it("fetches a bounded input-less status scoped to the live publisher, without credentials or body", async () => {
    const option = options();
    expect(await readASPWorkerMonitor(cfg, ASP_WORKER_POLICY.publisher, option)).toMatchObject({ state: "verified" });
    expect(option.fetch).toHaveBeenCalledWith(new URL("https://operator.invalid/status"), expect.objectContaining({ credentials: "omit", redirect: "error", cache: "no-store" }));
    expect(option.fetch.mock.calls[0][1].body).toBeUndefined();
  });
  it("shares external health between API summaries without a signer, and stops trusting it after role rotation", async () => {
    const data = { ...monitor(), checkedAt: Date.now() };
    const fetch = vi.fn(async () => new Response(JSON.stringify(data)));
    vi.stubEnv("PRIVACY_ASP_WORKER_STATUS_URL", "https://operator-services.invalid/status");
    vi.stubGlobal("fetch", fetch);
    const service = { ...cfg, aspPostmanPrivateKey: null, relayerPrivateKey: null } as any;
    expect(await effectivePublisherServices(service, ASP_WORKER_POLICY.publisher, null)).toMatchObject({ aspCanPublish: true, aspPublishBlock: null });
    expect(await effectivePublisherServices(service, ASP_WORKER_POLICY.publisher, null)).toMatchObject({ aspCanPublish: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await effectivePublisherServices(service, record.owner as any, null)).toMatchObject({ aspCanPublish: false, aspPublishBlock: "no_key" });
  });
  it.each(["old", "future", "wrong_publisher", "wrong_pool", "oversized", "secret", "wrong_chain"])("rejects %s health instead of advertising automation", async problem => {
    const data: any = monitor();
    if (problem === "old") data.checkedAt = now - 180001;
    if (problem === "future") data.checkedAt = now + 1;
    if (problem === "wrong_publisher") data.publisher = record.owner;
    if (problem === "wrong_pool") data.pool = record.owner;
    if (problem === "wrong_chain") data.chainId = 4663;
    if (problem === "secret") data.privateKey = "NEVER_RETURN";
    const option = options(data);
    if (problem === "oversized") option.fetch.mockResolvedValue(new Response(" ".repeat(9000)));
    const result = await readASPWorkerMonitor(cfg, ASP_WORKER_POLICY.publisher, option);
    expect(result?.state).not.toBe("verified");
    expect(JSON.stringify(result)).not.toContain("NEVER_RETURN");
  });
  it("never fetches monitoring for another asset/pool or a credential-bearing/redirect URL", async () => {
    const option = options();
    await readASPWorkerMonitor({ ...cfg, assetId: "eth" }, ASP_WORKER_POLICY.publisher, option);
    expect(option.fetch).not.toHaveBeenCalled();
    for (const url of ["https://user:pass@operator.invalid/status", "https://operator.invalid/status?key=x", "http://operator.invalid/status"]) {
      option.env.PRIVACY_ASP_WORKER_STATUS_URL = url;
      expect((await readASPWorkerMonitor(cfg, ASP_WORKER_POLICY.publisher, option))?.state).toBe("unavailable");
    }
    expect(option.fetch).not.toHaveBeenCalled();
  });
  it("fails readiness on stale/paused/starting health without affecting the live process probe", () => {
    const status = monitor(); status.checkedAt = Date.now(); status.outcome = "unfunded";
    const handler = createWorkerStatusHandler(() => status);
    const res = () => ({ statusCode: 200, setHeader: vi.fn(), end: vi.fn() });
    const ready = res(); handler({ method: "GET", url: "/health/ready" } as any, ready as any);
    expect(ready.statusCode).toBe(503);
    const live = res(); handler({ method: "GET", url: "/health/live" } as any, live as any);
    expect(live.end).toHaveBeenCalledWith('{"ok":true}');
    const post = res(); handler({ method: "POST", url: "/status" } as any, post as any); expect(post.statusCode).toBe(404);
    expect(workerIsHealthy({ ...status, outcome: "idle", checkedAt: 0 })).toBe(false);
    expect(workerIsHealthy(undefined)).toBe(false);
  });
  it("the web host recognizes a healthy external worker without needing a publisher key", () => {
    const answer = { pools: [{ chainId: 1, pool: cfg.pool, canPublish: false, publishBlock: "no_key", screening: {
      rootDue: true, walletPublishable: true, publicationMode: "wallet", exclusions: "none", autoPublish: { running: false, seconds: 600 },
      automation: { state: "verified", worker: monitor() },
    } }], unavailable: [] } as any;
    expect(assessHealth(answer, now).ok).toBe(true);
    answer.pools[0].screening.automation = { state: "stale" };
    expect(assessHealth(answer, now).pools[0].problems).toContain("publisher_worker_unavailable");
  });
});
describe("local note progress", () => {
  it.each([
    [{ kind: "in_set" }, false, true, 0], [{ kind: "in_set" }, true, false, null],
    [{ kind: "waiting", why: "delay" }, true, true, 1], [{ kind: "waiting", why: "next_root" }, true, true, 2],
    [{ kind: "in_set" }, true, true, 3], [{ kind: "excluded" }, true, true, null],
    [{ kind: "removal_announced" }, true, true, null], [{ kind: "unverified" }, true, true, null],
  ])("uses verified note state %j with confirmations=%s and complete history=%s", (state, confirmed, synced, step) => {
    expect(eligibilityProgress({ state } as any, confirmed, synced).step).toBe(step);
  });
});
