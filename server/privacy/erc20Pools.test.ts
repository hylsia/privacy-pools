import { describe, expect, it, vi, afterEach } from "vitest";
import { assetAddress, parseAssetAmount, formatAssetAmount, selectedPoolAsset, standardAmountsForAsset } from "../../shared/privacy/assets";
import { protocolRuntime } from "../../shared/privacy/runtime";
import { loadPrivacyConfig } from "./config";
import { V2_ERC20_PROTOCOL, V2_ETH_PROTOCOL } from "../../shared/privacy/protocols";
import { applicationProfileHref, applicationProfileReader } from "../../shared/privacy/applicationProfiles";
import { approvePoolToken } from "../../client/src/privacy/token";
import { poolAssetMiddleware, requestPoolAsset, withPoolAsset } from "./assetContext";
import { privacyConfig, resetPrivacyConfig } from "./config";
import { ERC20_DEPLOYMENTS, isAuthorizedERC20Deployment } from "../../shared/privacy/erc20Deployments";
import { getNetworks, resetPoolCaches } from "./pools";

const pool = "0xAC84cFAC0a7C55760197b0681576CD27837cCfea";
const owner = "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF";
function approvalFixture() {
  let allowance = 0n;
  const wallet = { account: { address: owner }, getChainId: vi.fn(async () => 4663), writeContract: vi.fn(async () => "0x1234") };
  const client = { getChainId: vi.fn(async () => 4663), readContract: vi.fn(async () => allowance), waitForTransactionReceipt: vi.fn(async () => { allowance = 12_345_678n; return { status: "success" }; }) };
  const progress = vi.fn();
  const ref = { protocol: V2_ERC20_PROTOCOL, chainId: 4663, pool, assetId: "usdg", asset: assetAddress("usdg", 4663), network: { chain: { id: 4663 } } };
  return { ref, client, wallet, progress, amount: 12_345_678n } as any;
}
afterEach(() => { resetPrivacyConfig(); resetPoolCaches(); vi.unstubAllEnvs(); });
describe("token-bound pools", () => {
  it.each(["usdc", "usdt"] as const)("keeps cached network status isolated when %s is read first", async firstAsset => {
    vi.stubEnv("PRIVACY_CHAIN_IDS", "1");
    const read = (asset: "usdc" | "usdt") => {
      // USDT has no deployed profile. Disable the USDC deployment here to keep this cache regression entirely keyless and offline.
      vi.stubEnv("PRIVACY_ENABLE_MAINNET_APP", asset === "usdt" ? "true" : "false");
      return withPoolAsset(asset, getNetworks);
    };
    const first = await read(firstAsset);
    const secondAsset = firstAsset === "usdc" ? "usdt" : "usdc";
    const second = await read(secondAsset);
    const usdc = firstAsset === "usdc" ? first : second;
    const usdt = firstAsset === "usdt" ? first : second;
    expect(usdc.networks.map(network => network.chainId)).toEqual([1]);
    expect(usdt.networks).toEqual([]);
    expect(await withPoolAsset(firstAsset, getNetworks)).toBe(first);
  });
  it("keeps native and stablecoin master keys and authenticated backups in distinct domains", async () => {
    const seed = new Uint8Array(32).fill(7), stable = protocolRuntime(V2_ERC20_PROTOCOL), native = protocolRuntime(V2_ETH_PROTOCOL);
    expect(stable.deriveMasterKeys(seed)).not.toEqual(native.deriveMasterKeys(seed));
    const backup = await stable.encryptSeed(seed, "asset-domain-test-password");
    expect(await stable.decryptSeed(stable.parseBackup(JSON.stringify(backup)), "asset-domain-test-password")).toEqual(seed);
    expect(() => native.parseBackup(JSON.stringify(backup))).toThrow();
    await expect(native.decryptSeed({ ...backup, protocol: V2_ETH_PROTOCOL, fingerprint: native.seedFingerprint(seed) } as any, "asset-domain-test-password")).rejects.toThrow();
  });
  it("resolves only the selected token's exact pools and scopes", () => {
    for (const asset of ["usdg", "usdc"] as const) {
      const env: Record<string, string> = { PRIVACY_ENABLE_MAINNET_APP: "true", PRIVACY_ASSET: asset, PRIVACY_CHAIN_IDS: "4663", PRIVACY_PROTOCOL: V2_ERC20_PROTOCOL };
      const config = loadPrivacyConfig(name => env[name]);
      for (const chain of config.chains) {
        expect(chain.assetId).toBe(asset); expect(chain.asset).toBe(assetAddress(asset, chain.chainId));
        expect(chain.aspPostmanPrivateKey).toBeNull(); expect(chain.relayerPrivateKey).toBeNull();
        expect(chain.protocol).toBe(V2_ERC20_PROTOCOL); expect(chain.problems).toEqual([]);
      }
      if (asset === "usdc") expect(config.chains.some(c => c.chainId === 4663)).toBe(false);
    }
  });
  it("uses issuer-confirmed addresses and never invents native USDC Robinhood", () => {
    expect(assetAddress("usdg", 4663)).toBe("0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168");
    expect(assetAddress("usdc", 4663)).toBeNull(); expect(assetAddress("usdc", 46630)).toBeNull();
    expect(assetAddress("usdc", 1)).toBe("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  });
  it("preserves six decimal units and refuses silent token rounding", () => {
    expect(parseAssetAmount("12.345678", "usdg")).toBe(12_345_678n);
    expect(parseAssetAmount("12.3456789", "usdc")).toBeNull();
    expect(formatAssetAmount(12_345_678n, "usdc")).toBe("12.345678");
    expect(standardAmountsForAsset("usdg")).toContain(100_000_000n);
    for (const value of ["-1", "1e6", "NaN", ".", "1,000"]) expect(parseAssetAmount(value, "usdc")).toBeNull();
  });
  it("rejects ambiguous asset selection and removes a stale asset when returning to ETH", () => {
    expect(selectedPoolAsset("?asset=usdg")).toBe("usdg");
    expect(() => selectedPoolAsset("?asset=usdg&asset=usdc")).toThrow();
    expect(() => selectedPoolAsset("?asset=USDG")).toThrow();
    expect(applicationProfileHref("/pools?asset=usdc", "robinhood-mainnet", "eth")).not.toContain("asset=");
  });
  it("approves exactly the deposit amount for the selected pool with no native value", async () => {
    const f = approvalFixture(); await approvePoolToken(f);
    expect(f.wallet.writeContract).toHaveBeenCalledOnce();
    const call = f.wallet.writeContract.mock.calls[0][0];
    expect(call.address).toBe(assetAddress("usdg", 4663)); expect(call.args).toEqual([pool, 12_345_678n]);
    expect(call.functionName).toBe("approve"); expect(call).not.toHaveProperty("value");
    expect(f.progress.mock.calls.map((x: any[]) => x[0])).toEqual(["awaiting_approval", "approval_pending"]);
  });
  it("does not request another approval when the exact allowance is sufficient", async () => {
    const f = approvalFixture(); f.client.readContract.mockResolvedValue(f.amount); await approvePoolToken(f); expect(f.wallet.writeContract).not.toHaveBeenCalled();
  });
  it("stops before approval on a wrong network or issuer token", async () => {
    const f = approvalFixture(); f.wallet.getChainId.mockResolvedValue(1);
    await expect(approvePoolToken(f)).rejects.toThrow("network"); expect(f.wallet.writeContract).not.toHaveBeenCalled();
    f.wallet.getChainId.mockResolvedValue(4663); f.ref.asset = owner;
    await expect(approvePoolToken(f)).rejects.toThrow("Token does not match"); expect(f.wallet.writeContract).not.toHaveBeenCalled();
  });
  it("does not continue when the approval fails or leaves insufficient allowance", async () => {
    const f = approvalFixture(); f.client.waitForTransactionReceipt.mockResolvedValue({ status: "reverted" });
    await expect(approvePoolToken(f)).rejects.toThrow("no pool deposit");
    f.client.waitForTransactionReceipt.mockResolvedValue({ status: "success" });
    await expect(approvePoolToken(f)).rejects.toThrow("no pool deposit");
  });
  it("never lends a native service signer to an ERC20 pool implicitly", () => {
    const env: Record<string, string> = { PRIVACY_ASP_POSTMAN_PRIVATE_KEY_4663: "native-key", PRIVACY_ASP_POSTMAN_PRIVATE_KEY_4663_USDG: "usdg-key" };
    const read = applicationProfileReader(name => env[name], "robinhood-mainnet", "usdg");
    expect(read("PRIVACY_ASP_POSTMAN_PRIVATE_KEY_4663")).toBe("usdg-key"); expect(read("PRIVACY_RELAYER_PRIVATE_KEY_4663")).toBeUndefined();
    expect(read("PRIVACY_PROTOCOL")).toBe(V2_ERC20_PROTOCOL);
  });
  it("keeps concurrent asynchronous requests, nested selections and cached configurations isolated", async () => {
    vi.stubEnv("PRIVACY_ENABLE_MAINNET_APP", "false");
    let release!: () => void; const barrier = new Promise<void>(resolve => release = resolve);
    const first = withPoolAsset("usdg", async () => { await barrier; expect(requestPoolAsset()).toBe("usdg"); expect(privacyConfig().protocol).toBe(V2_ERC20_PROTOCOL); });
    await withPoolAsset("usdc", async () => { await Promise.resolve(); expect(requestPoolAsset()).toBe("usdc"); expect(privacyConfig().chains.every(c => c.assetId === "usdc")).toBe(true); release(); await first; expect(requestPoolAsset()).toBe("usdc"); });
    expect(requestPoolAsset()).toBe("eth");
    expect(privacyConfig().protocol).not.toBe(V2_ERC20_PROTOCOL);
  });
  it("rejects malformed headers before routing and varies valid public API responses", () => {
    const next = vi.fn(); const res: any = { vary: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    poolAssetMiddleware({ headers: { "x-hylsia-asset": "../../etc" } } as any, res, next);
    expect(res.status).toHaveBeenCalledWith(400); expect(next).not.toHaveBeenCalled();
    poolAssetMiddleware({ headers: { "x-hylsia-asset": ["usdc", "usdg"] } } as any, res, next); expect(next).not.toHaveBeenCalled();
    poolAssetMiddleware({ headers: { "x-hylsia-asset": "usdg" } } as any, res, (() => expect(requestPoolAsset()).toBe("usdg")) as any);
    expect(res.vary).toHaveBeenCalledWith("x-hylsia-asset"); expect(requestPoolAsset()).toBe("eth");
  });
  it("activates only exact deployed asset releases and rejects changes to token, chain or keys", () => {
    for (const record of ERC20_DEPLOYMENTS) {
      expect(isAuthorizedERC20Deployment(record)).toBe(true);
      for (const mutation of [{ asset: owner }, { chainId: 46630 }, { releaseId: "0".repeat(64) }, { protocol: V2_ETH_PROTOCOL }, { vkeySha256: undefined }]) expect(isAuthorizedERC20Deployment({ ...record, ...mutation } as any)).toBe(false);
    }
  });
});
