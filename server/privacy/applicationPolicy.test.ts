import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applicationDepositPolicy, requireApplicationDeposit, LEGACY_DEPOSIT_DISABLED } from "../../shared/privacy/applicationPolicy";
import { BETA_DEPOSIT_POLICY } from "../../shared/privacy/depositLimits";
import { APPLICATION_DEPLOYMENTS, applicationSelection, applicationProfileHref } from "../../shared/privacy/applicationProfiles";
import { V2_ERC20_PROTOCOL, V2_ETH_PROTOCOL } from "../../shared/privacy/protocols";
import ApplicationBetaNotice from "../../client/src/components/ApplicationBetaNotice";

const flagship = { ...BETA_DEPOSIT_POLICY, protocol: V2_ERC20_PROTOCOL };
const selection = (options: Partial<Parameters<typeof applicationSelection>[0]> = {}) =>
  applicationSelection({ mainnetEnabled: true, search: "", ...options });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("flagship beta navigation and original vault access", () => {
  it.each(["/", "/pools", "/pools/vault", "/pools/portfolio"])("defaults %s to Ethereum USDC", pathname => {
    expect(selection({ pathname })).toEqual({ profile: "ethereum-mainnet", asset: "usdc" });
  });
  it("retains explicit legacy and mainnet selections, regardless of a token build default", () => {
    expect(selection({ search: "?environment=robinhood-testnet", configuredAsset: "usdc" })).toEqual({ profile: "robinhood-testnet", asset: "eth" });
    expect(selection({ search: "?environment=robinhood-mainnet&asset=usdg" })).toEqual({ profile: "robinhood-mainnet", asset: "usdg" });
    expect(selection({ search: "?asset=eth" })).toEqual({ profile: "ethereum-mainnet", asset: "eth" });
    expect(selection({ configuredChainIds: "4663", configuredAsset: "usdg" })).toEqual({ profile: "robinhood-mainnet", asset: "usdg" });
    expect(applicationProfileHref("/pools/vault?action=withdraw#notes", "robinhood-testnet", "eth"))
      .toBe("/pools/vault?action=withdraw&environment=robinhood-testnet#notes");
  });
  it("preserves registered native and token address links instead of opening the new default vault", () => {
    const legacy = APPLICATION_DEPLOYMENTS[46630].pool;
    for (const pathname of [`/pools/robinhood-testnet/${legacy}`, `/pools/${legacy}`])
      expect(selection({ pathname })).toEqual({ profile: "robinhood-testnet", asset: "eth" });
    expect(selection({ pathname: `/pools/1/${APPLICATION_DEPLOYMENTS[1].pool}` })).toEqual({ profile: "ethereum-mainnet", asset: "eth" });
    expect(selection({ pathname: `/pools/1/${BETA_DEPOSIT_POLICY.pool}` })).toEqual({ profile: "ethereum-mainnet", asset: "usdc" });
  });
  it("does not enable mainnet or change isolated local/test-only builds", () => {
    expect(selection({ mainnetEnabled: false })).toEqual({ profile: null, asset: "eth" });
    expect(selection({ configuredChainIds: "31337,31338" })).toEqual({ profile: null, asset: "eth" });
  });
  it("initializes the exact USDC deployment, API header and ERC-20 vault without build asset overrides", async () => {
    vi.stubEnv("VITE_PRIVACY_ENABLE_MAINNET_APP", "true");
    vi.stubEnv("VITE_PRIVACY_ASSET", "");
    vi.stubEnv("VITE_PRIVACY_CHAIN_IDS", "");
    vi.stubGlobal("window", { location: { search: "", pathname: "/pools/vault" }, addEventListener: vi.fn() });
    const config = await import("../../client/src/privacy/config");
    const profile = await import("../../client/src/privacy/applicationProfile");
    expect(profile.ASSET_REQUEST_HEADERS).toEqual({ "x-hylsia-asset": "usdc" });
    expect(config.PRIVACY_POOLS).toHaveLength(1);
    expect(config.PRIVACY_POOLS[0]).toMatchObject({ chainId: 1, pool: BETA_DEPOSIT_POLICY.pool, assetId: "usdc", protocol: V2_ERC20_PROTOCOL });
    expect(config.DEVICE_STORAGE_PREFIX).toBe("hylsia.pp.protocol-v2-erc20.");
    expect(config.activeProtocolStorageKey("hylsia.pp.vault.v2")).toBe(false);
    expect(profile.profileHref("/pools/vault")).toBe("/pools/vault?environment=ethereum-mainnet&asset=usdc");
  });
  it("keeps v1 in maintenance when an old API omits policy or a stale API says deposits are allowed", async () => {
    const { poolStatus } = await import("../../client/src/components/privacy/ui");
    const legacy = { chainId: 46630, pool: APPLICATION_DEPLOYMENTS[46630].pool, dead: false, aspRootPublished: true };
    expect(poolStatus(legacy)).toBe("maintenance");
    expect(poolStatus({ ...legacy, appDeposits: { state: "beta", allowed: true, reason: null } })).toBe("maintenance");
    expect(poolStatus({ ...legacy, dead: true })).toBe("closed");
  });
});

describe("deposit-only beta policy", () => {
  it("permits only the exact flagship public pool and rejects substitutions", () => {
    expect(applicationDepositPolicy(flagship)).toMatchObject({ state: "beta", allowed: true });
    expect(() => requireApplicationDeposit(flagship)).not.toThrow();
    for (const patch of [{ chainId: 4663 }, { assetId: "usdg" as const }, { protocol: V2_ETH_PROTOCOL }, { pool: APPLICATION_DEPLOYMENTS[1].pool }]) {
      const other = { ...flagship, ...patch };
      expect(applicationDepositPolicy(other)).toMatchObject({ state: "maintenance", allowed: false });
      expect(() => requireApplicationDeposit(other)).toThrow("maintenance");
    }
  });
  it("blocks v1 even on a local chain, while preserving v2 development", () => {
    for (const chainId of [46630, 31337, 1]) {
      const ref = { chainId, pool: APPLICATION_DEPLOYMENTS[46630].pool, protocol: "hylsia-pp-v1" };
      expect(() => requireApplicationDeposit(ref)).toThrow(LEGACY_DEPOSIT_DISABLED);
    }
    expect(applicationDepositPolicy({ ...flagship, chainId: 31337 })).toMatchObject({ state: "development", allowed: true });
    expect(applicationDepositPolicy(null).allowed).toBe(false);
  });
  it("provides the beta disclosure for the security documentation without wallet/API dependencies", () => {
    const html = renderToStaticMarkup(createElement(ApplicationBetaNotice));
    for (const text of ["Beta notice", "Ethereum USDC beta", "Not independently audited", "Single-operator trusted setup", "100 USDC per deposit", "1000 USDC total pool balance", "soft limits", "maintenance"])
      expect(html).toContain(text);
    expect(html).not.toContain("<button");
  });
});
