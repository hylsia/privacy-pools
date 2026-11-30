import { afterEach, describe, expect, it, vi } from "vitest";
import { zeroAddress, type Address } from "viem";
import {
  assertFundingPlan,
  createFundingPlan,
  fundingFingerprint,
  getFundingActivity,
  getFundingAssets,
  matchingFundingActivity,
  POLYMARKET_BRIDGE,
  POLYMARKET_COLLATERAL,
  refreshFundingSupport,
  supportedFundingAsset,
  type BridgeActivity,
  type FundingIntent,
  type FundingPlan,
  type FundingSubmission,
} from "../../client/src/privacy/privateFund";
import { submitReviewedWithdrawal } from "../../client/src/privacy/submissionGuard";

// Retain coverage of the implemented flow while the shipped feature is off.
vi.mock("../../config/features.json", () => ({ default: { privateFund: true } }));

const pool = "0x1111111111111111111111111111111111111111" as Address;
const wallet = "0x2222222222222222222222222222222222222222" as Address;
const recipient = "0x3333333333333333333333333333333333333333" as Address;
const usdc = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as Address;
const source = {
  chainId: "1",
  chainName: "Ethereum",
  token: { address: usdc, decimals: 6, symbol: "USDC" },
  minCheckoutUsd: 3,
};
const target = {
  chainId: "137",
  chainName: "Polygon",
  token: { address: POLYMARKET_COLLATERAL, decimals: 6, symbol: "pUSD" },
  minCheckoutUsd: 2,
};
const assets = [source, target];
const intent: FundingIntent = {
  chainId: 1,
  pool,
  poolKey: `1:${pool}`,
  token: usdc,
  decimals: 6,
  noteKey: "88888888888888888888",
  amountWei: 10_000_000n,
  feeWei: 1_000_000n,
  via: "relayer",
  wallet,
};
const quote = {
  quoteId: "review-1",
  estInputUsd: 9,
  estOutputUsd: 8.9,
  estToTokenBaseUnit: "8900000",
  estCheckoutTimeMs: 45000,
  estFeeBreakdown: { totalImpactUsd: 0.1 },
};
const plan = (): FundingPlan => ({
  intent: { ...intent },
  fingerprint: fundingFingerprint(intent),
  recipient,
  quote,
  createdAt: 1000,
  expiresAt: 301000,
});
const context = (): FundingSubmission => ({
  chainId: intent.chainId,
  pool,
  recipient,
  amountWei: intent.amountWei,
  feeWei: intent.feeWei,
  via: intent.via,
});
const mockResponses = (...bodies: unknown[]) => {
  const fetch = vi.fn();
  for (const body of bodies)
    fetch.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status: 200 })
    );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("recovering older bridge history", () => {
  it("follows opaque cursors through empty or short pages, without creating bridge addresses", async () => {
    const fetch = mockResponses(
      { transactions: [], nextCursor: "opaque+/=" },
      { transactions: [], nextCursor: "second" },
      { transactions: [], nextCursor: null }
    );
    expect(await getFundingActivity(recipient, undefined, 1000)).toEqual([]);
    expect(fetch.mock.calls.map(call => call[0])).toEqual([
      `${POLYMARKET_BRIDGE}/status/${recipient}?limit=50`,
      `${POLYMARKET_BRIDGE}/status/${recipient}?limit=50&cursor=opaque%2B%2F%3D`,
      `${POLYMARKET_BRIDGE}/status/${recipient}?limit=50&cursor=second`,
    ]);
    expect(fetch.mock.calls.every(call => call[1].method === "GET")).toBe(true);
  });
  it("fails visibly on repeated cursors instead of reporting an empty successful history", async () => {
    mockResponses(
      { transactions: [], nextCursor: "repeat" },
      { transactions: [], nextCursor: "repeat" }
    );
    await expect(
      getFundingActivity(recipient, undefined, 1000)
    ).rejects.toThrow(/repeated history cursor/);
  });
  it("invalidates review when waiting conditions change, without leaking these preferences to the bridge", () => {
    const original = plan();
    expect(() =>
      assertFundingPlan(
        original,
        fundingFingerprint({ ...intent, minCover: 5 }),
        context(),
        2000
      )
    ).toThrow(/changed/);
    expect(() =>
      assertFundingPlan(
        original,
        fundingFingerprint({ ...intent, notBefore: 50000 }),
        context(),
        2000
      )
    ).toThrow(/changed/);
  });
});

describe("Polymarket funding route", () => {
  it("rejects self-paid funding before sending wallet or amount to the bridge", async () => {
    const fetch = mockResponses();
    await expect(createFundingPlan({ ...intent, via: "self" })).rejects.toThrow(
      /requires a relayer/
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("quotes the exact net base units and sends only public bridge inputs, without cookies or referrer", async () => {
    const fetch = mockResponses({ supportedAssets: assets }, quote, {
      address: { evm: recipient },
    });
    const result = await createFundingPlan(intent);
    expect(result.recipient).toBe(recipient);
    expect(result.fingerprint).toBe(fundingFingerprint(intent));
    expect(fetch.mock.calls.map(call => call[0])).toEqual([
      `${POLYMARKET_BRIDGE}/supported-assets`,
      `${POLYMARKET_BRIDGE}/quote`,
      `${POLYMARKET_BRIDGE}/deposit`,
    ]);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      fromAmountBaseUnit: "9000000",
      fromChainId: "1",
      fromTokenAddress: usdc,
      recipientAddress: wallet,
      toChainId: "137",
      toTokenAddress: POLYMARKET_COLLATERAL,
    });
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
      address: wallet,
    });
    for (const [, init] of fetch.mock.calls) {
      expect(init).toMatchObject({
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
      });
      expect(init.body ?? "").not.toContain(intent.noteKey);
      expect(init.body ?? "").not.toContain(pool);
      expect(init.body ?? "").not.toMatch(/proof|secret|seed|commitment/i);
    }
  });

  it("accepts exact native ETH and USDG contracts on supported mainnets", () => {
    for (const [chainId, token, decimals] of [
      [1, "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", 18],
      [4663, "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", 6],
    ] as const) {
      const asset = {
        ...source,
        chainId: String(chainId),
        token: { address: token, decimals, symbol: "unused" },
      };
      expect(
        supportedFundingAsset([asset, target], { chainId, token, decimals })
      ).toBe(asset);
    }
  });

  it("never substitutes another contract, decimals or chain with the same symbol", () => {
    expect(() =>
      supportedFundingAsset(assets, { ...intent, token: recipient })
    ).toThrow(/not supported/);
    expect(() =>
      supportedFundingAsset(assets, { ...intent, decimals: 18 })
    ).toThrow(/not supported/);
    expect(() =>
      supportedFundingAsset(assets, { ...intent, chainId: 4663 })
    ).toThrow(/not supported/);
    expect(() =>
      supportedFundingAsset(assets, { ...intent, chainId: 46630 })
    ).toThrow(/mainnet/);
    expect(() => supportedFundingAsset([source], intent)).toThrow(
      /not supported/
    );
  });

  it("handles unrelated non-EVM assets without weakening the exact EVM match", async () => {
    mockResponses({
      supportedAssets: [
        ...assets,
        {
          chainId: "1151111081099710",
          chainName: "Solana",
          token: {
            address: "So11111111111111111111111111111111111111112",
            decimals: 9,
            symbol: "SOL",
          },
          minCheckoutUsd: 2,
        },
      ],
    });
    expect(
      supportedFundingAsset(await getFundingAssets(), intent)
    ).toMatchObject(source);
  });

  it("refuses under-minimum quotes before requesting a deposit address", async () => {
    const fetch = mockResponses(
      { supportedAssets: assets },
      { ...quote, estInputUsd: 2.99 }
    );
    await expect(createFundingPlan(intent)).rejects.toThrow(/minimum/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([zeroAddress, pool, wallet, "not-an-address"])(
    "refuses an unsafe bridge recipient: %s",
    async evm => {
      mockResponses({ supportedAssets: assets }, quote, { address: { evm } });
      await expect(createFundingPlan(intent)).rejects.toThrow(
        /invalid deposit address/
      );
    }
  );

  it("refuses zero net amount and invalid destination before any request", async () => {
    const fetch = mockResponses();
    await expect(
      createFundingPlan({ ...intent, amountWei: intent.feeWei })
    ).rejects.toThrow(/exceed/);
    await expect(
      createFundingPlan({ ...intent, wallet: zeroAddress })
    ).rejects.toThrow(/wallet/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { estToTokenBaseUnit: "0" },
    { estInputUsd: -1 },
    { estOutputUsd: "9" },
    { quoteId: "" },
  ])("rejects malformed quotes %j", async change => {
    const fetch = mockResponses(
      { supportedAssets: assets },
      { ...quote, ...change }
    );
    await expect(createFundingPlan(intent)).rejects.toThrow(/invalid quote/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("fails closed on upstream HTTP failures without echoing response data", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("sensitive provider response", { status: 503 })
        )
    );
    await expect(createFundingPlan(intent)).rejects.toThrow(
      "Polymarket bridge is unavailable"
    );
  });
});

describe("funding review at the withdrawal submission boundary", () => {
  it("refreshes the source valuation before submission without creating another deposit route", async () => {
    const fetch = mockResponses({ supportedAssets: assets }, quote);
    await refreshFundingSupport(plan());
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][0]).toBe(`${POLYMARKET_BRIDGE}/quote`);
    expect(JSON.parse(fetch.mock.calls[1][1].body).fromAmountBaseUnit).toBe(
      "9000000"
    );
  });

  it("refuses a source amount that falls below the bridge minimum while proving", async () => {
    mockResponses({ supportedAssets: assets }, { ...quote, estInputUsd: 2.99 });
    await expect(refreshFundingSupport(plan())).rejects.toThrow(/minimum/);
  });

  it("rechecks live support and rejects raised minimums before submission", async () => {
    mockResponses({
      supportedAssets: [{ ...source, minCheckoutUsd: 10 }, target],
    });
    await expect(refreshFundingSupport(plan())).rejects.toThrow(
      /minimum changed/
    );
    mockResponses({ supportedAssets: [target] });
    await expect(refreshFundingSupport(plan())).rejects.toThrow(
      /not supported/
    );
  });

  it("accepts only the exact reviewed context before expiry", () => {
    expect(() =>
      assertFundingPlan(plan(), fundingFingerprint(intent), context(), 300999)
    ).not.toThrow();
    expect(() =>
      assertFundingPlan(plan(), fundingFingerprint(intent), context(), 301000)
    ).toThrow(/expired/);
  });

  it("rejects changed inputs, cancelled review and changed actual fees", () => {
    for (const change of [
      { chainId: 4663 },
      { pool: wallet },
      { recipient: wallet },
      { amountWei: 9n },
      { feeWei: 0n },
      { feeWei: 2_000_000n },
      { via: "self" as const },
    ]) {
      expect(() =>
        assertFundingPlan(
          plan(),
          fundingFingerprint(intent),
          { ...context(), ...change },
          2000
        )
      ).toThrow(/changed|requires a relayer/);
    }
    for (const change of [
      { noteKey: "different" },
      { wallet: recipient },
      { poolKey: "another pool" },
      { via: "self" as const },
    ]) {
      expect(() =>
        assertFundingPlan(
          plan(),
          fundingFingerprint({ ...intent, ...change }),
          context(),
          2000
        )
      ).toThrow(/changed/);
    }
    expect(() => assertFundingPlan(plan(), null, context(), 2000)).toThrow(
      /changed/
    );
  });

  it.each(["relayer", "self"] as const)(
    "never sends via %s when the final review rejects",
    async via => {
      const send = vi.fn();
      await expect(
        submitReviewedWithdrawal({
          context: { ...context(), via },
          beforeSubmit: async () => {
            throw new Error("review expired");
          },
          assertSession: vi.fn(),
          send,
        })
      ).rejects.toThrow(/expired/);
      expect(send).not.toHaveBeenCalled();
    }
  );

  it("checks the proof session again after awaiting the destination check", async () => {
    const send = vi.fn();
    let validSession = true;
    await expect(
      submitReviewedWithdrawal({
        context: context(),
        beforeSubmit: async () => {
          await Promise.resolve();
          validSession = false;
        },
        assertSession: () => {
          if (!validSession) throw new Error("session changed");
        },
        send,
      })
    ).rejects.toThrow(/session changed/);
    expect(send).not.toHaveBeenCalled();
  });

  it("preserves ordinary withdrawals without a destination callback", async () => {
    const calls: string[] = [];
    const result = await submitReviewedWithdrawal({
      context: context(),
      assertSession: () => {
        calls.push("session");
      },
      send: async () => {
        calls.push("send");
        return "hash";
      },
    });
    expect(result).toBe("hash");
    expect(calls).toEqual(["session", "send"]);
  });
});

describe("bridge activity attribution", () => {
  const row: BridgeActivity = {
    fromChainId: "1",
    fromTokenAddress: usdc,
    fromAmountBaseUnit: "9000000",
    toChainId: "137",
    toTokenAddress: POLYMARKET_COLLATERAL,
    status: "COMPLETED",
    createdTimeMs: 3000,
    txHash: `0x${"ab".repeat(32)}`,
  };
  it("excludes historical, unknown-time, wrong-amount and wrong-chain transfers", () => {
    const rows = [
      row,
      { ...row, createdTimeMs: 1999 },
      { ...row, createdTimeMs: undefined },
      { ...row, fromAmountBaseUnit: "10000000" },
      { ...row, fromChainId: "4663" },
      { ...row, toTokenAddress: usdc },
    ];
    expect(matchingFundingActivity(rows, plan(), 2000)).toEqual([row]);
  });
  it("keeps multiple candidates ambiguous rather than assigning one destination hash to the origin", () => {
    expect(
      matchingFundingActivity(
        [row, { ...row, createdTimeMs: 4000 }],
        plan(),
        2000
      )
    ).toHaveLength(2);
  });
  it("queries only the generated bridge address with an explicit bounded result size", async () => {
    const fetch = mockResponses({ transactions: [row], nextCursor: null });
    expect(await getFundingActivity(recipient)).toEqual([row]);
    expect(fetch.mock.calls[0][0]).toBe(
      `${POLYMARKET_BRIDGE}/status/${recipient}?limit=50`
    );
  });
});
