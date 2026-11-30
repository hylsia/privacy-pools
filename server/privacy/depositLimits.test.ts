import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BETA_CAPACITY_FULL, BETA_DEPOSIT_POLICY, assertBetaDepositAmount, assertBetaDepositCapacity,
  betaDepositCapacity, checkedBetaCapacity, readBetaDepositCapacity, usesBetaDepositLimits,
} from "../../shared/privacy/depositLimits";
import { BETA_CAPACITY_SCHEDULE, checkDepositLimits } from "../../client/src/privacy/depositLimits";
import { createTRPCClient, httpLink, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../routers";
import { requestPoolAsset, withPoolAsset } from "./assetContext";
import { readFileSync } from "node:fs";
import { parseAssetAmount } from "../../shared/privacy/assets";

const service = vi.hoisted(() => ({
  cfg: {} as any,
  balance: 0n,
  assetsRead: [] as string[],
  ensure: vi.fn(async () => ({})),
  client: { getChainId: vi.fn(async () => 1), getBlockNumber: vi.fn(async () => 42n), readContract: vi.fn() },
  relay: vi.fn(async () => ({ chainId: 1, txHash: `0x${"ab".repeat(32)}` })),
}));
vi.mock("./config", () => ({ chainConfig: () => { service.assetsRead.push(requestPoolAsset()); return service.cfg; } }));
vi.mock("./chain", () => ({ getPublicClient: () => service.client }));
vi.mock("./asp", () => ({
  ensurePoolContract: service.ensure, withPoolDeadline: (_cfg: unknown, work: Promise<unknown>) => work, describeError: () => "RPC unavailable",
  getASPStatuses: vi.fn(), getPublicAssociationSets: vi.fn(), publishBehindRoots: vi.fn(),
}));
vi.mock("./pools", () => ({
  POOL_INTERVALS: { "24h": 1 }, getNetworks: vi.fn(), getPoolActivity: vi.fn(), getPoolDetail: vi.fn(), listPools: vi.fn(),
}));
vi.mock("./relayer", () => ({ getQuotes: vi.fn(), getRelayStatus: vi.fn(), relayWithdrawal: service.relay }));
import { privacyRouter } from "./router";

const usdc = (amount: number) => BigInt(amount) * 10n ** 6n;
const target = { chainId: BETA_DEPOSIT_POLICY.chainId, pool: BETA_DEPOSIT_POLICY.pool };
const caller = () => privacyRouter.createCaller({ req: {} as any, res: {} as any });

beforeEach(() => {
  vi.clearAllMocks();
  service.balance = 0n;
  service.assetsRead = [];
  service.client.getChainId.mockResolvedValue(1);
  service.client.getBlockNumber.mockResolvedValue(42n);
  service.client.readContract.mockImplementation(async () => service.balance);
  service.ensure.mockResolvedValue({});
  service.cfg = { ...target, assetId: "usdc", asset: BETA_DEPOSIT_POLICY.asset, protocol: "hylsia-pp-v2-erc20" };
});

describe("flagship beta deposit policy", () => {
  it("loads maximums, custom-amount policy and quick choices from shared configuration", () => {
    expect(BETA_DEPOSIT_POLICY.maxDeposit).toBe(usdc(100));
    expect(BETA_DEPOSIT_POLICY.maxPoolBalance).toBe(usdc(1000));
    expect(BETA_DEPOSIT_POLICY.depositAmounts).toEqual([usdc(50), usdc(100)]);
    expect(BETA_DEPOSIT_POLICY.allowCustomAmounts).toBe(true);
  });
  it("at balance 950 allows any amount up to 50 without rounding", () => {
    const capacity = betaDepositCapacity(usdc(950), 42n);
    expect(capacity.remainingBaseUnits).toBe(String(usdc(50)));
    expect(capacity.maxAllowedDepositBaseUnits).toBe(String(usdc(50)));
    expect(capacity.availableAmountsBaseUnits).toEqual([String(usdc(50))]);
    expect(() => assertBetaDepositCapacity(usdc(50), capacity)).not.toThrow();
    expect(() => assertBetaDepositCapacity(10_119_762n, capacity)).not.toThrow();
    expect(() => assertBetaDepositCapacity(usdc(100), capacity)).toThrow("Remaining beta capacity");
  });
  it.each([1000, 1001])("blocks deposits at pool balance %s with the requested full message", balance => {
    const capacity = betaDepositCapacity(usdc(balance), 42n);
    expect(capacity.full).toBe(true);
    expect(capacity.remainingBaseUnits).toBe("0");
    expect(capacity.availableAmountsBaseUnits).toEqual([]);
    expect(() => assertBetaDepositCapacity(usdc(50), capacity)).toThrow(BETA_CAPACITY_FULL);
  });
  it("accepts custom amounts even when no quick choice fits the remaining capacity", () => {
    expect(betaDepositCapacity(usdc(951), 42n)).toMatchObject({
      full: false, remainingBaseUnits: String(usdc(49)), maxAllowedDepositBaseUnits: String(usdc(49)), availableAmountsBaseUnits: [],
    });
    expect(() => assertBetaDepositCapacity(usdc(49), betaDepositCapacity(usdc(951), 42n))).not.toThrow();
    expect(() => assertBetaDepositCapacity(usdc(50), betaDepositCapacity(usdc(951), 42n))).toThrow("Remaining beta capacity");
    expect(betaDepositCapacity(usdc(925), 42n)).toMatchObject({
      remainingBaseUnits: String(usdc(75)), maxAllowedDepositBaseUnits: String(usdc(75)),
    });
  });
  it("preserves six-decimal amounts and enforces the exact one-micro-USDC boundary", () => {
    expect(parseAssetAmount("10.119762", "usdc")).toBe(10_119_762n);
    for (const input of ["10.1197621", "1e2", "-1", "100,00"]) expect(parseAssetAmount(input, "usdc")).toBeNull();
    const capacity = betaDepositCapacity(usdc(1000) - 1n, 42n);
    expect(capacity.maxAllowedDepositBaseUnits).toBe("1");
    expect(() => assertBetaDepositCapacity(1n, capacity)).not.toThrow();
    expect(() => assertBetaDepositCapacity(2n, capacity)).toThrow("Remaining beta capacity");
    for (const amount of [0n, -1n, usdc(100) + 1n]) expect(() => assertBetaDepositAmount(amount)).toThrow();
    expect(() => assertBetaDepositAmount(usdc(100))).not.toThrow();
  });
  it("binds beta policies to the exact chain, pool and supplied token", () => {
    expect(usesBetaDepositLimits(target)).toBe(true);
    expect(usesBetaDepositLimits({ ...target, chainId: 4663, assetId: "usdc" })).toBe(false);
    expect(usesBetaDepositLimits({ ...target, pool: "0x1111111111111111111111111111111111111111" })).toBe(false);
  });
  it("rejects inflated/foreign/stale-config server answers instead of trusting their derived capacity", () => {
    const capacity = betaDepositCapacity(usdc(950), 42n);
    for (const patch of [{ remainingBaseUnits: String(usdc(500)) }, { full: true },
      { chainId: 4663 }, { maxDepositBaseUnits: String(usdc(200)) }, { availableAmountsBaseUnits: [String(usdc(100))] }]) {
      expect(() => checkedBetaCapacity({ ...capacity, ...patch })).toThrow("could not be verified");
    }
  });
  it("reads the canonical token's actual pool balance at a fresh block", async () => {
    service.balance = usdc(950);
    const result = await readBetaDepositCapacity(service.client as any);
    expect(result.balanceBaseUnits).toBe(String(usdc(950)));
    expect(service.client.getBlockNumber).toHaveBeenCalledWith({ cacheTime: 0 });
    expect(service.client.readContract).toHaveBeenCalledWith(expect.objectContaining({
      address: BETA_DEPOSIT_POLICY.asset, functionName: "balanceOf", args: [target.pool], blockNumber: 42n,
    }));
    service.client.getChainId.mockResolvedValue(4663);
    await expect(readBetaDepositCapacity(service.client as any)).rejects.toThrow("wrong network");
  });
});

describe("input-less public capacity API", () => {
  it("returns the fixed public balance, limits and block without nominal input", async () => {
    service.balance = usdc(950);
    await expect(caller().deposit.capacity()).resolves.toMatchObject({
      balanceBaseUnits: String(usdc(950)), maxDepositBaseUnits: String(usdc(100)),
      maxPoolBalanceBaseUnits: String(usdc(1000)), blockNumber: "42",
    });
    expect(Object.keys(privacyRouter._def.procedures)).not.toContain("deposit.preflight");
  });
  it("returns the same pool scope regardless of visitor asset headers", async () => {
    const answers = await Promise.all(["eth", "usdc", "usdg"].map(asset =>
      withPoolAsset(asset as any, () => caller().deposit.capacity())));
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[1]).toEqual(answers[2]);
    expect(service.assetsRead).toEqual(["usdc", "usdc", "usdc"]);
  });
  it("rejects every supplied input, including nominal, wallet, chain and pool", async () => {
    for (const input of [{}, { amount: usdc(50) }, { amount: usdc(100) }, target, { wallet: target.pool }, null])
      await expect(caller().deposit.capacity(input as any)).rejects.toThrow();
    expect(service.client.readContract).not.toHaveBeenCalled();
  });
  it("keeps the new all-beta capacity endpoint input-less and returns a fixed scope", async () => {
    for (const input of [{}, { amount: 1n }, target, { asset: "usdg" }, null])
      await expect(caller().deposit.capacities(input as any)).rejects.toThrow();
    expect(service.client.readContract).not.toHaveBeenCalled();
    const answer = await caller().deposit.capacities();
    expect(answer.capacities.map(row => row.chainId)).toEqual([1]);
    expect(answer.unavailable.map(row => row.chainId)).toEqual([4663]);
  });
  it("reports a full pool as public data; amount compatibility is decided only locally", async () => {
    service.balance = usdc(1000);
    const capacity = await caller().deposit.capacity();
    expect(capacity.full).toBe(true);
    expect(() => assertBetaDepositCapacity(usdc(50), capacity)).toThrow(BETA_CAPACITY_FULL);
    service.balance = usdc(950);
    const next = await caller().deposit.capacity();
    expect(() => assertBetaDepositCapacity(usdc(50), next)).not.toThrow();
    expect(() => assertBetaDepositCapacity(usdc(100), next)).toThrow("Remaining beta capacity");
  });
  it("counts a direct token transfer toward capacity without needing a deposit event", async () => {
    service.balance = usdc(950);
    const comparison = { data: await caller().deposit.capacity(), failed: false, fetchedAt: Date.now() };
    // A direct transfer updates balanceOf but creates no privacy-pool deposit event.
    service.balance += usdc(100);
    expect((await caller().deposit.capacity()).full).toBe(true);
    await expect(checkDepositLimits({ ref: target as any, amount: usdc(50), client: service.client as any, comparison })).rejects.toThrow(BETA_CAPACITY_FULL);
    expect(service.client.readContract.mock.calls.every(([request]) => request.functionName === "balanceOf")).toBe(true);
  });
  it("fails closed on unavailable/wrong-network RPC and invalid server configuration", async () => {
    service.client.readContract.mockRejectedValueOnce(new Error("RPC unavailable"));
    await expect(caller().deposit.capacity()).rejects.toThrow("Beta capacity is unavailable");
    service.client.getChainId.mockResolvedValueOnce(4663);
    await expect(caller().deposit.capacity()).rejects.toThrow("Beta capacity is unavailable");
    service.cfg.assetId = "usdg";
    await expect(caller().deposit.capacity()).rejects.toThrow("matching Ethereum USDC profile");
  });
  it("still dispatches withdrawal above the deposit cap when capacity is full", async () => {
    service.balance = usdc(1000);
    expect((await caller().deposit.capacity()).full).toBe(true);
    service.client.readContract.mockClear();
    const withdrawal = { recipient: target.pool, relayer: BETA_DEPOSIT_POLICY.asset, fee: 0n, deadline: 1_900_000_000n };
    const input = { chainId: 1, withdrawal, proof: { pA: [0n, 0n], pB: [[0n, 0n], [0n, 0n]], pC: [0n, 0n] }, pubSignals: [0n, 1n, usdc(200), 1n, 1n, 1n] } as any;
    await expect(caller().relayer.submit(input)).resolves.toMatchObject({ chainId: 1 });
    expect(service.relay).toHaveBeenCalledWith(input);
    expect(service.client.readContract).not.toHaveBeenCalled();
  });
  it.each(["single", "batch"])("serializes %s capacity requests with no amount or other visitor input on the wire", async mode => {
    const requests: { url: string; body: unknown }[] = [];
    const api = createTRPCClient<AppRouter>({ links: [(mode === "batch" ? httpBatchLink : httpLink)({
      url: "https://hylsia.invalid/api/trpc", transformer: superjson,
      fetch: async (input, init) => {
        requests.push({ url: String(input), body: init?.body });
        const response = { result: { data: superjson.serialize(betaDepositCapacity(0n, 42n)) } };
        return new Response(JSON.stringify(mode === "batch" ? [response] : response), {
          headers: { "content-type": "application/json" },
        });
      },
    })] });
    const amounts = [1n, 10_119_762n, usdc(49), usdc(50), usdc(100)];
    for (const amount of amounts) {
      const data = await api.privacy.deposit.capacity.query();
      expect(() => assertBetaDepositCapacity(amount, data)).not.toThrow();
    }
    expect(requests).toHaveLength(amounts.length);
    expect(requests.every(request => JSON.stringify(request) === JSON.stringify(requests[0]))).toBe(true);
    for (const request of requests) {
      const input = new URL(request.url).searchParams.get("input");
      const serialized = input === null ? null : JSON.parse(input);
      expect(serialized === null ? undefined : superjson.deserialize(mode === "batch" ? serialized[0] : serialized)).toBeUndefined();
      expect(request.body).toBeUndefined();
      expect(request.url).not.toMatch(/amount|wallet|note|chainId|pool=/);
    }
  });
});

describe("local-primary deposit guards and API privacy", () => {
  const ref = target as any;
  const now = 1_900_000_000_000;
  const snapshot = (balance = 0n) => ({ data: betaDepositCapacity(balance, 42n), failed: false, fetchedAt: now });
  it("rejects >100 locally before any RPC read", async () => {
    await expect(checkDepositLimits({ ref, amount: usdc(101), client: service.client as any, comparison: snapshot(), now })).rejects.toThrow("Maximum beta deposit");
    expect(service.client.readContract).not.toHaveBeenCalled();
  });
  it("makes the local RPC primary; missing API data cannot mask a local capacity failure", async () => {
    service.balance = usdc(950);
    await expect(checkDepositLimits({ ref, amount: usdc(100), client: service.client as any, comparison: { failed: true, fetchedAt: 0 }, now })).rejects.toThrow("Remaining beta capacity");
    service.client.readContract.mockRejectedValueOnce(new Error("Local RPC failed"));
    await expect(checkDepositLimits({ ref, amount: usdc(50), client: service.client as any, comparison: snapshot(), now })).rejects.toThrow("Local RPC failed");
  });
  it("requires a recent scheduled API comparison without requesting one during deposit", async () => {
    for (const comparison of [
      { failed: false, fetchedAt: 0 },
      { ...snapshot(), failed: true },
      { ...snapshot(), fetchedAt: now - BETA_DEPOSIT_POLICY.comparisonMaxAgeMs - 1 },
      { ...snapshot(), fetchedAt: now + 1 },
    ]) {
      await expect(checkDepositLimits({ ref, amount: usdc(50), client: service.client as any, comparison, now })).rejects.toThrow("unavailable or stale");
    }
    await expect(checkDepositLimits({ ref, amount: usdc(50), client: service.client as any, comparison: snapshot(usdc(1000)), now })).rejects.toThrow(BETA_CAPACITY_FULL);
    expect(service.ensure).not.toHaveBeenCalled();
  });
  it("rechecks only local RPC on repeated action checks, including after approval", async () => {
    const options = { ref, amount: usdc(100), client: service.client as any, comparison: snapshot(), now };
    await expect(checkDepositLimits(options)).resolves.toBeUndefined();
    service.balance = usdc(950);
    await expect(checkDepositLimits(options)).rejects.toThrow("Remaining beta capacity");
    expect(service.ensure).not.toHaveBeenCalled();
    expect(service.client.readContract).toHaveBeenCalledTimes(2);
  });
  it("uses a visitor-wide, amount-independent API observer and no action-triggered API fetch", () => {
    const source = readFileSync("client/src/privacy/PrivacyProvider.tsx", "utf8");
    expect(source).toContain("capacities.useQuery(undefined");
    const deposit = source.slice(source.indexOf("  const deposit = useCallback("), source.indexOf("  const withdraw = useCallback("));
    expect(deposit).not.toMatch(/privacy\.deposit|serverPreflight|\.(?:refetch|fetch|query)\s*\(/);
    expect(deposit).toContain("comparison: capacityComparisonFor(ref, capacityRef.current)");
    expect(BETA_CAPACITY_SCHEDULE.refetchInterval).toBe(BETA_DEPOSIT_POLICY.refreshIntervalMs);
    expect(BETA_CAPACITY_SCHEDULE.retry).toBe(false);
    expect(BETA_CAPACITY_SCHEDULE.refetchOnWindowFocus).toBe(false);
  });
  it("does not add capacity reads or limits to other pools", async () => {
    await expect(checkDepositLimits({ ref: { ...ref, chainId: 4663, assetId: "usdc" }, amount: usdc(500), client: service.client as any, comparison: { failed: true, fetchedAt: 0 }, now })).resolves.toBeUndefined();
    expect(service.client.readContract).not.toHaveBeenCalled();
  });
});
