import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  applicationDepositPolicy,
  requireApplicationDeposit,
} from "../../shared/privacy/applicationPolicy";
import {
  ROBINHOOD_BETA_DEPOSIT_POLICY as policy,
  BETA_DEPOSIT_POLICY as ethereum,
  betaDepositPolicyFor,
  betaDepositCapacity,
  checkedBetaCapacity,
  selectBetaCapacity,
  assertBetaDepositCapacity,
} from "../../shared/privacy/depositLimits";
import {
  checkDepositLimits,
  capacityComparisonFor,
} from "../../client/src/privacy/depositLimits";
import { requestPoolAsset, withPoolAsset } from "./assetContext";
import BetaDepositAmounts from "../../client/src/components/privacy/BetaDepositAmounts";
import WithdrawalAmountPrivacy from "../../client/src/components/privacy/WithdrawalAmountPrivacy";

const service = vi.hoisted(() => ({
  fail: new Set<number>(),
  foreign: false,
  reads: [] as object[],
}));
vi.mock("./config", async () => {
  const { BETA_DEPOSIT_POLICIES } =
    await import("../../shared/privacy/depositLimits");
  return {
    chainConfig: (chainId: number) => {
      const p = BETA_DEPOSIT_POLICIES.find(p => p.chainId === chainId)!;
      if (requestPoolAsset() !== p.assetId)
        throw new Error("Wrong asset context");
      return {
        ...p,
        pool: service.foreign ? ethereum.pool.replace(/.$/, "1") : p.pool,
        protocol: "hylsia-pp-v2-erc20",
      };
    },
  };
});
vi.mock("./chain", () => ({
  getPublicClient: (chainId: number) => ({
    getChainId: async () => chainId,
    getBlockNumber: async () => 77n,
    readContract: async (request: object) => {
      service.reads.push({ chainId, ...request });
      if (service.fail.has(chainId))
        throw new Error("Owned unavailable RPC fixture");
      return chainId === 4663 ? 950_000_000n : 0n;
    },
  }),
}));
vi.mock("./asp", () => ({
  ensurePoolContract: async () => ({}),
  withPoolDeadline: (_cfg: unknown, work: Promise<unknown>) => work,
}));
import { getDepositCapacities } from "./depositLimits";

const ref = { ...policy, protocol: "hylsia-pp-v2-erc20" };
beforeEach(() => {
  service.fail.clear();
  service.foreign = false;
  service.reads = [];
});
afterEach(() => vi.clearAllMocks());

describe("Robinhood USDG beta activation", () => {
  it("activates only the exact USDG pool, chain, token and V2 protocol", () => {
    expect(applicationDepositPolicy(ref)).toEqual({
      state: "beta",
      allowed: true,
      reason: null,
    });
    expect(() => requireApplicationDeposit(ref)).not.toThrow();
    for (const patch of [
      { chainId: 1 },
      { assetId: "usdc" },
      { pool: policy.asset },
      { asset: ethereum.asset },
      { protocol: "hylsia-pp-v1" },
    ]) {
      expect(betaDepositPolicyFor({ ...ref, ...patch })).toBeNull();
      expect(() => requireApplicationDeposit({ ...ref, ...patch })).toThrow();
    }
    expect(policy.maxDeposit).toBe(100_000_000n);
    expect(policy.maxPoolBalance).toBe(1_000_000_000n);
  });
  it("uses USDG units in amount, Max and withdrawal advice without displaying USDC", () => {
    const html = renderToStaticMarkup(
      createElement(BetaDepositAmounts, {
        policy,
        capacity: betaDepositCapacity(950_000_000n, 77n, policy),
        unavailable: false,
        value: 10_119_762n,
        text: "10.119762",
        onChange: vi.fn(),
        onPick: vi.fn(),
        disabled: false,
        minimum: 0n,
        balance: 100_000_000n,
      })
    );
    expect(html).toContain("Amount (USDG)");
    expect(html).toContain("50 USDG");
    expect(html).toContain("1000 USDG");
    expect(html).not.toContain("USDC");
    const withdrawal = renderToStaticMarkup(
      createElement(WithdrawalAmountPrivacy, {
        policy,
        noteValue: 60_000_000n,
        amount: 10_000_000n,
        onPick: vi.fn(),
        disabled: false,
      })
    );
    expect(withdrawal).toContain("10 USDG");
    expect(withdrawal).not.toContain("USDC");
  });
  it("rejects foreign capacity and enforces the final one-micro-USDG boundary", () => {
    const capacity = betaDepositCapacity(999_999_999n, 77n, policy);
    expect(() => assertBetaDepositCapacity(1n, capacity, policy)).not.toThrow();
    expect(() => assertBetaDepositCapacity(2n, capacity, policy)).toThrow(
      "Remaining beta capacity is 0.000001 USDG"
    );
    expect(() =>
      checkedBetaCapacity(betaDepositCapacity(0n, 77n, ethereum), policy)
    ).toThrow();
    expect(
      selectBetaCapacity(
        { capacities: [capacity, capacity], unavailable: [] },
        ref
      )
    ).toBeUndefined();
  });
});

describe("same public capacity list for every visitor", () => {
  it("reads both canonical pools independently of the asset header, with isolated request contexts", async () => {
    const answers = await Promise.all(
      ["eth", "usdc", "usdg"].map(asset =>
        withPoolAsset(asset as any, getDepositCapacities)
      )
    );
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[1]).toEqual(answers[2]);
    expect(answers[0].capacities.map(c => c.chainId)).toEqual([1, 4663]);
    expect(answers[0].unavailable).toEqual([]);
    const capacity = selectBetaCapacity(answers[0], ref)!;
    expect(capacity.maxAllowedDepositBaseUnits).toBe("50000000");
    expect(service.reads).toContainEqual(
      expect.objectContaining({
        chainId: 4663,
        address: policy.asset,
        args: [policy.pool],
        blockNumber: 77n,
      })
    );
  });
  it("keeps Robinhood available when Ethereum fails, but never substitutes a foreign row for Robinhood", async () => {
    service.fail.add(1);
    const answer = await getDepositCapacities();
    expect(answer.capacities.map(c => c.chainId)).toEqual([4663]);
    expect(answer.unavailable.map(c => c.chainId)).toEqual([1]);
    const comparison = capacityComparisonFor(ref as any, {
      data: answer,
      failed: false,
      fetchedAt: Date.now(),
    });
    expect(comparison.failed).toBe(false);
    expect(comparison.data?.chainId).toBe(4663);
    service.fail.add(4663);
    expect(
      capacityComparisonFor(ref as any, {
        data: await getDepositCapacities(),
        failed: false,
        fetchedAt: Date.now(),
      }).failed
    ).toBe(true);
  });
  it("refuses an API configuration that names another pool", async () => {
    service.foreign = true;
    const answer = await getDepositCapacities();
    expect(answer.capacities).toEqual([]);
    expect(service.reads).toEqual([]);
  });
  it("checks the selected USDG amount locally against fresh RPC and the scheduled comparison", async () => {
    const amount = 10_119_762n;
    const client = {
      getChainId: async () => 4663,
      getBlockNumber: async () => 77n,
      readContract: vi.fn(async () => 0n),
    };
    const comparison = {
      data: betaDepositCapacity(0n, 77n, policy),
      failed: false,
      fetchedAt: Date.now(),
    };
    await expect(
      checkDepositLimits({
        ref: ref as any,
        client: client as any,
        amount,
        comparison,
      })
    ).resolves.toBeUndefined();
    client.readContract.mockResolvedValue(1_000_000_000n);
    await expect(
      checkDepositLimits({
        ref: ref as any,
        client: client as any,
        amount,
        comparison,
      })
    ).rejects.toThrow("kapasitas beta penuh");
    expect(client.readContract.mock.calls[0][0]).toMatchObject({
      address: policy.asset,
      args: [policy.pool],
    });
  });
});
