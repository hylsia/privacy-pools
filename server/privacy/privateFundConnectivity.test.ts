import { describe, expect, it, vi } from "vitest";
import { loadRuntimeSecrets } from "../_core/runtimeSecrets";
import { loadPrivacyConfig } from "./config";
import { applicationProfileReader, resolveApplicationNetworks } from "../../shared/privacy/applicationProfiles";

const serviceKey = `0x${"01".repeat(32)}`;
const mainnetEnv = (): NodeJS.ProcessEnv => ({
  PRIVACY_ENABLE_MAINNET_APP: "true",
  PRIVACY_CHAIN_IDS: "1",
  PRIVACY_ASSET: "usdc",
});

describe("Private Fund startup connectivity", () => {
  it("uses the same keyless historical-log RPC for the USDC browser and server defaults", () => {
    const env = mainnetEnv();
    const read = (name: string) => env[name];
    const server = loadPrivacyConfig(read).byChainId.get(1)!;
    const browser = resolveApplicationNetworks(applicationProfileReader(read, "ethereum-mainnet", "usdc")).networks[0];
    expect(server.rpcUrl).toBe("https://rpc.mevblocker.io");
    expect(browser.rpcUrl).toBe(server.rpcUrl);
    expect(server.problems).toEqual([]);
    expect(browser.problems).toEqual([]);
    expect(server.pool?.toLowerCase()).toBe("0x02845158aef237047b741af64178494fe2757ffa");
  });

  it("activates the provisioned USDC service signer at startup without authorizing other pools", () => {
    const env: NodeJS.ProcessEnv = {
      ...mainnetEnv(),
      PRIVACY_RELAYER_PRIVATE_KEY_1_USDC_FILE: "/service/usdc.key",
      PRIVACY_RELAYER_MIN_FEE_WEI_1_USDC: "1000000",
      PRIVACY_ASP_AUTO_PUBLISH_SECONDS: "0",
    };
    const readSecret = vi.fn(() => serviceKey + "\n");
    loadRuntimeSecrets(env, readSecret);
    const config = loadPrivacyConfig(name => env[name]);
    const usdc = config.byChainId.get(1)!;
    expect(readSecret).toHaveBeenCalledOnce();
    expect(readSecret).toHaveBeenCalledWith("/service/usdc.key");
    expect(usdc.relayerPrivateKey).toBe(serviceKey);
    expect(usdc.relayerMinFeeWei).toBe(1_000_000n);
    expect(usdc.aspPostmanPrivateKey).toBeNull();
    expect(config.autoPublishSeconds).toBe(0);
    const native = loadPrivacyConfig(name => name === "PRIVACY_ASSET" ? "eth" : env[name]);
    expect(native.chains.every(chain => chain.relayerPrivateKey === null)).toBe(true);
    const usdt = loadPrivacyConfig(name => name === "PRIVACY_ASSET" ? "usdt" : env[name]);
    expect(usdt.chains).toEqual([]);
  });

  it("preserves explicit private server RPC settings without putting them in the wallet chain", () => {
    const env: NodeJS.ProcessEnv = { ...mainnetEnv(), PRIVACY_RPC_URL_1: "https://private-rpc.example/secret-path" };
    const chain = loadPrivacyConfig(name => env[name]).byChainId.get(1)!;
    expect(chain.rpcUrl).toBe(env.PRIVACY_RPC_URL_1);
    expect(chain.network.chain.rpcUrls.default.http).toEqual(["https://rpc.mevblocker.io"]);
  });
});
