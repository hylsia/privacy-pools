import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assetAddress,
  parseAssetAmount,
  selectedPoolAsset,
} from "../../shared/privacy/assets";
import { applicationDeploymentsForAsset } from "../../shared/privacy/applicationProfiles";
import { isAuthorizedERC20Deployment } from "../../shared/privacy/erc20Deployments";
import { loadPrivacyConfig } from "./config";
import {
  privateFundAssetOption,
  selectPrivateFundAsset,
} from "../../client/src/privacy/privateFundAssets";

const view = vi.hoisted(() => ({ busy: false, lock: vi.fn(() => true) }));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({
    activePool: { chainId: 1 },
    busy: view.busy,
    lock: view.lock,
  }),
}));
vi.mock("../../client/src/privacy/applicationProfile", () => ({
  APPLICATION_ASSET: "usdc",
  APPLICATION_PROFILE: "ethereum-mainnet",
  MAINNET_APPLICATION_ENABLED: true,
}));
import PrivateFundAssetPicker from "../../client/src/components/privacy/PrivateFundAssetPicker";

beforeEach(() => {
  vi.clearAllMocks();
  view.busy = false;
});

describe("Private Fund USDC and USDT choices", () => {
  it("keeps the actual USDC deployment separate from pending USDT", () => {
    const usdc = privateFundAssetOption("usdc");
    const usdt = privateFundAssetOption("usdt");
    expect(usdc).toMatchObject({
      deployed: true,
      pool: applicationDeploymentsForAsset("usdc")[1].pool,
    });
    expect(usdt).toMatchObject({ deployed: false, pool: null });
    expect(usdt.href).toBe(
      "/pools/private-fund?environment=ethereum-mainnet&asset=usdt"
    );
    const env: Record<string, string> = {
      PRIVACY_ENABLE_MAINNET_APP: "true",
      PRIVACY_CHAIN_IDS: "1",
      PRIVACY_ASSET: "usdt",
    };
    const config = loadPrivacyConfig(name => env[name]);
    expect(config.chains).toHaveLength(0);
    expect(
      isAuthorizedERC20Deployment({
        ...applicationDeploymentsForAsset("usdc")[1],
        assetId: "usdt",
        asset: assetAddress("usdt", 1)!,
      })
    ).toBe(false);
  });

  it("recognizes only the issuer's Ethereum USDT and its exact six-decimal units", () => {
    expect(assetAddress("usdt", 1)).toBe(
      "0xdAC17F958D2ee523a2206206994597C13D831ec7"
    );
    expect(assetAddress("usdt", 4663)).toBeNull();
    expect(selectedPoolAsset("?asset=usdt")).toBe("usdt");
    expect(parseAssetAmount("3.123456", "usdt")).toBe(3_123_456n);
    expect(parseAssetAmount("3.1234567", "usdt")).toBeNull();
  });

  it("locks before a full reload to the selected token, without silently falling back to USDC", () => {
    const lock = vi.fn(() => true);
    const navigate = vi.fn();
    expect(
      selectPrivateFundAsset({
        asset: "usdt",
        current: false,
        busy: false,
        mainnetEnabled: true,
        lock,
        navigate,
      })
    ).toBe(true);
    expect(navigate).toHaveBeenCalledWith(privateFundAssetOption("usdt").href);
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0]
    );
  });

  it.each([
    { current: true, busy: false, mainnetEnabled: true },
    { current: false, busy: true, mainnetEnabled: true },
    { current: false, busy: false, mainnetEnabled: false },
  ])("does not change the token when selection is blocked: %j", conditions => {
    const lock = vi.fn(() => true);
    const navigate = vi.fn();
    expect(
      selectPrivateFundAsset({ asset: "usdc", ...conditions, lock, navigate })
    ).toBe(false);
    expect(lock).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not navigate while vault locking is deferred by an operation", () => {
    const navigate = vi.fn();
    expect(
      selectPrivateFundAsset({
        asset: "usdc",
        current: false,
        busy: false,
        mainnetEnabled: true,
        lock: () => false,
        navigate,
      })
    ).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("shows both choices and their actual readiness without locking on render", () => {
    const html = renderToStaticMarkup(createElement(PrivateFundAssetPicker));
    expect(html).toContain("Choose your deposit token");
    expect(html).toContain("USDC");
    expect(html).toContain("USDT");
    expect(html).toContain("Pool not available yet. Deposits are disabled");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Selected");
    expect(view.lock).not.toHaveBeenCalled();
    view.busy = true;
    expect(
      renderToStaticMarkup(createElement(PrivateFundAssetPicker)).match(
        /disabled=""/g
      )
    ).toHaveLength(2);
  });
});
