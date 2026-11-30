import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PRIVATE_FUND_ENABLED,
  PRIVATE_FUND_DISABLED_MESSAGE,
  requirePrivateFundEnabled,
} from "../../shared/privacy/features";
import {
  createFundingPlan,
  getFundingActivity,
  getFundingAssets,
  refreshFundingSupport,
  type FundingIntent,
  type FundingPlan,
} from "../../client/src/privacy/privateFund";

const views = vi.hoisted(() => ({ privacy: vi.fn(), checks: vi.fn() }));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({ usePrivacy: views.privacy }));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({ useVaultPoolActivity: views.checks }));
vi.mock("../../client/src/components/pools/PoolsShell", () => ({ default: ({ children }: any) => children }));
import PrivateFund from "../../client/src/pages/PrivateFund";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Private Fund temporary disable", () => {
  it("ships off and refuses activation", () => {
    expect(PRIVATE_FUND_ENABLED).toBe(false);
    expect(() => requirePrivateFundEnabled()).toThrow(PRIVATE_FUND_DISABLED_MESSAGE);
  });

  it.each(["/pools/private-fund", "/pools/private-fund?environment=ethereum-mainnet&asset=usdc"])(
    "shows a passive disabled page for %s without mounting the funding workspace",
    path => {
      const html = renderToStaticMarkup(createElement(Router, {
        ssrPath: path,
        children: createElement(PrivateFund),
      }));
      expect(html).toContain(PRIVATE_FUND_DISABLED_MESSAGE);
      expect(html).toContain('href="/pools/vault"');
      expect(html).not.toContain("<form");
      expect(views.privacy).not.toHaveBeenCalled();
      expect(views.checks).not.toHaveBeenCalled();
    }
  );

  it("rejects support, plan creation and refresh before bridge requests or intent inspection", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(getFundingAssets()).rejects.toThrow(PRIVATE_FUND_DISABLED_MESSAGE);
    await expect(createFundingPlan(null as unknown as FundingIntent)).rejects.toThrow(PRIVATE_FUND_DISABLED_MESSAGE);
    await expect(refreshFundingSupport(null as unknown as FundingPlan)).rejects.toThrow(PRIVATE_FUND_DISABLED_MESSAGE);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps explicit read-only recovery of a previously submitted bridge transfer available", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ transactions: [] }) });
    vi.stubGlobal("fetch", fetch);
    await expect(getFundingActivity("0x3333333333333333333333333333333333333333")).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toContain("/status/");
    expect(fetch.mock.calls[0][1].method).toBe("GET");
  });

  it("refuses the old mainnet runner before reading release files, keys or opening a port", () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/privacy/v2/run-private-fund-mainnet.ts"], {
      encoding: "utf8",
      timeout: 10_000,
    });
    expect(run.error).toBeUndefined();
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain(PRIVATE_FUND_DISABLED_MESSAGE);
    expect(run.stdout).toBe("");
    expect(run.stderr).not.toContain("ENOENT");
  });

  it("guards funding withdrawals before work and again at submission while ordinary exits stay separate", () => {
    const provider = readFileSync("client/src/privacy/PrivacyProvider.tsx", "utf8");
    const withdrawal = provider.slice(provider.indexOf("const withdraw = useCallback("), provider.indexOf("const ragequit = useCallback("));
    expect(withdrawal).toMatch(/if \(funding !== undefined\) requirePrivateFundEnabled\(\);\s+const ref = opPool/);
    expect(withdrawal).toMatch(/const assertSubmissionSession = \(\) => \{\s+if \(savedFunding\) requirePrivateFundEnabled\(\);/);
    const hook = readFileSync("client/src/privacy/usePrivateFund.ts", "utf8");
    expect(hook).toContain("options.enabled && PRIVATE_FUND_ENABLED");
    const shell = readFileSync("client/src/components/pools/PoolsShell.tsx", "utf8");
    expect(shell).toMatch(/PRIVATE_FUND_ENABLED \? \[\{ label: "Private Fund"/);
  });
});
