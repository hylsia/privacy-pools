import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfig, createStorage, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { mainnet } from "viem/chains";
import { createWalletSession } from "../../client/src/privacy/walletSession";

const address = "0x" + "11".repeat(20),
  second = "0x" + "22".repeat(20);
function fixture() {
  vi.stubGlobal("window", {});
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  let account = address,
    authorized = false,
    chain = "0x1",
    permissionError: any,
    hold: Promise<void> | undefined;
  const emit = (event: string, value: any) => {
    for (const fn of listeners.get(event) ?? []) fn(value);
  };
  const request = vi.fn(async ({ method, params }: any): Promise<any> => {
    if (method === "wallet_requestPermissions")
      throw Object.assign(new Error(), { code: 4200 });
    if (method === "eth_requestAccounts") {
      if (hold) await hold;
      if (permissionError) throw permissionError;
      authorized = true;
      return [account];
    }
    if (method === "eth_accounts") return authorized ? [account] : [];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_switchEthereumChain") {
      chain = params[0].chainId;
      emit("chainChanged", chain);
      return null;
    }
    throw new Error("Unexpected wallet request: " + method);
  });
  const provider = {
    request,
    on(event: string, fn: (...args: any[]) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    removeListener(event: string, fn: (...args: any[]) => void) {
      listeners.get(event)?.delete(fn);
    },
  };
  const values = new Map<string, string>();
  const config = createConfig({
    multiInjectedProviderDiscovery: false,
    chains: [mainnet],
    connectors: [
      injected({
        target: {
          id: "metaMask",
          name: "MetaMask",
          provider: () => provider as any,
        },
      }),
    ],
    transports: { 1: http("https://never-request.invalid") },
    storage: createStorage({
      key: "owned-wallet-test",
      storage: {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => {
          values.set(key, value);
        },
        removeItem: key => {
          values.delete(key);
        },
      },
    }),
  });
  return {
    config,
    session: createWalletSession(config),
    provider,
    request,
    values,
    reject: (error: any) => {
      permissionError = error;
    },
    hold: (work: Promise<void>) => {
      hold = work;
    },
    changeAccount: (next: string) => {
      account = next;
      emit("accountsChanged", [next]);
    },
    revoke: () => {
      authorized = false;
      emit("accountsChanged", []);
    },
  };
}
afterEach(() => vi.unstubAllGlobals());
describe("shared EVM wallet session", () => {
  it("reuses one connection and provider across consumers without another permission request", async () => {
    const f = fixture();
    await f.session.connect("metaMask");
    const anotherPage = createWalletSession(f.config);
    await anotherPage.connect("metaMask");
    expect(anotherPage.snapshot().address?.toLowerCase()).toBe(address);
    expect(await anotherPage.provider()).toBe(f.provider);
    expect(
      f.request.mock.calls.filter(
        ([arg]) => arg.method === "eth_requestAccounts"
      )
    ).toHaveLength(1);
  });
  it("deduplicates pending connect clicks and recovers cleanly from rejection", async () => {
    const f = fixture();
    let release!: () => void;
    f.hold(
      new Promise(resolve => {
        release = resolve;
      })
    );
    const first = f.session.connect("metaMask"),
      duplicate = f.session.connect("metaMask");
    release();
    await Promise.all([first, duplicate]);
    expect(
      f.request.mock.calls.filter(
        ([arg]) => arg.method === "eth_requestAccounts"
      )
    ).toHaveLength(1);
    const rejected = fixture();
    rejected.reject(Object.assign(new Error("Rejected"), { code: 4001 }));
    await expect(rejected.session.connect("metaMask")).rejects.toThrow();
    expect(rejected.session.snapshot().status).toBe("disconnected");
    rejected.reject(undefined);
    await rejected.session.connect("metaMask");
    expect(rejected.session.snapshot().status).toBe("connected");
  });
  it("follows account and chain events and disconnects every consumer", async () => {
    const f = fixture();
    await f.session.connect("metaMask");
    f.changeAccount(second);
    expect(f.session.snapshot().address?.toLowerCase()).toBe(second);
    await f.session.switchNetwork(4663);
    expect(f.session.snapshot().chainId).toBe(4663);
    expect(f.session.snapshot().status).toBe("connected");
    await f.session.disconnect();
    expect(f.session.snapshot().status).toBe("disconnected");
    expect(await f.config.storage?.getItem("recentConnectorId")).toBeNull();
  });
  it("selects an account only after a click and synchronizes wallets that omit the account event", async () => {
    const f = fixture();
    await f.session.connect("metaMask");
    const original = f.request.getMockImplementation()!;
    let selected = false;
    f.request.mockImplementation(async arg => {
      if (arg.method === "wallet_requestPermissions") {
        selected = true;
        return [];
      }
      if (arg.method === "eth_accounts" && selected) return [second];
      return original(arg);
    });
    const result = await f.session.chooseAccount();
    expect(result.address?.toLowerCase()).toBe(second);
    expect(
      f.request.mock.calls.filter(
        ([arg]) => arg.method === "wallet_requestPermissions"
      )
    ).toHaveLength(2); // one unsupported initial connect attempt, then explicit selection
    expect(
      f.request.mock.calls.some(([arg]) =>
        /sign|send|wallet_switch|wallet_add/.test(arg.method)
      )
    ).toBe(false);
  });
  it("keeps the current account after a cancelled selection and does not update a disconnected session", async () => {
    const f = fixture();
    await f.session.connect("metaMask");
    await expect(f.session.chooseAccount()).rejects.toThrow();
    expect(f.session.snapshot().address?.toLowerCase()).toBe(address);
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async arg => {
      if (arg.method === "wallet_requestPermissions") {
        f.revoke();
        return [];
      }
      return original(arg);
    });
    await expect(f.session.chooseAccount()).rejects.toThrow("Connect");
    expect(f.session.snapshot().status).toBe("disconnected");
  });
  it("refuses a stale or revoked provider before signing or sending", async () => {
    const f = fixture();
    await f.session.connect("metaMask");
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async arg => {
      if (arg.method === "eth_accounts") f.changeAccount(second);
      return original(arg);
    });
    await expect(f.session.provider()).rejects.toThrow("changed");
    f.revoke();
    await vi.waitFor(() =>
      expect(f.session.snapshot().status).toBe("disconnected")
    );
    await expect(f.session.provider()).rejects.toThrow("Connect");
    expect(
      f.request.mock.calls.some(([arg]) => /sign|send/i.test(arg.method))
    ).toBe(false);
  });
});
