import { describe, expect, it, vi } from "vitest";
import { AZTEC_NETWORKS, isAztecAccount } from "../../client/src/aztec/config";
import {
  AztecWalletSession,
  type AztecSdk,
  type AztecWalletProvider,
  type ConnectedAztecWallet,
} from "../../client/src/aztec/walletSession";

const address = "0x" + "01".repeat(32);
const other = "0x" + "02".repeat(32);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  const wallet: ConnectedAztecWallet = {
    getChainInfo: vi.fn(async () => ({
      chainId: 1n,
      version: BigInt(AZTEC_NETWORKS.mainnet.rollupVersion),
    })),
    requestAccounts: vi.fn(async () => [{ address, alias: "Private account" }]),
  };
  let disconnected: (() => void) | undefined;
  const pending = {
    emojis: "😀😃😄😁😆😅😂🙂🙃",
    confirm: vi.fn(async () => wallet),
    cancel: vi.fn(),
  };
  const provider: AztecWalletProvider = {
    id: "wallet-one",
    name: "Aztec wallet",
    establishSecureChannel: vi.fn(async () => pending),
    disconnect: vi.fn(async () => {}),
    onDisconnect: vi.fn(callback => {
      disconnected = callback;
      return vi.fn();
    }),
  };
  const sdk: AztecSdk = {
    discover: vi.fn((_network, found) => {
      found(provider);
      found(provider);
      return { cancel: vi.fn(), done: Promise.resolve() };
    }),
  };
  const load = vi.fn(async () => sdk);
  const session = new AztecWalletSession(load, "https://www.hylsiapools.tech");
  return {
    session,
    load,
    sdk,
    provider,
    pending,
    wallet,
    unexpectedDisconnect: () => disconnected?.(),
  };
}

describe("Private Fund Aztec wallet session", () => {
  it("does nothing until requested, and deduplicates user-approved wallet discovery", async () => {
    const f = fixture();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.session.getSnapshot().status).toBe("idle");
    await f.session.discover();
    expect(f.session.getSnapshot().providers).toEqual([
      { id: "wallet-one", name: "Aztec wallet" },
    ]);
    expect(f.provider.establishSecureChannel).not.toHaveBeenCalled();
    expect(f.wallet.requestAccounts).not.toHaveBeenCalled();
  });
  it("requires an explicit emoji confirmation before requesting only the approved account", async () => {
    const f = fixture();
    await f.session.discover();
    await f.session.connect(f.provider.id);
    expect(f.session.getSnapshot().status).toBe("verifying");
    expect(f.pending.confirm).not.toHaveBeenCalled();
    expect(f.wallet.requestAccounts).not.toHaveBeenCalled();
    await f.session.confirm();
    expect(f.wallet.requestAccounts).toHaveBeenCalledWith(
      "https://www.hylsiapools.tech"
    );
    expect(f.session.getSnapshot()).toMatchObject({
      status: "connected",
      account: address,
      emojis: null,
    });
    f.session.disconnect();
    expect(f.session.getSnapshot()).toMatchObject({
      status: "idle",
      account: null,
      accounts: [],
      providers: [],
    });
  });
  it("refuses a wallet on the wrong rollup before asking about its accounts", async () => {
    const f = fixture();
    vi.mocked(f.wallet.getChainInfo).mockResolvedValue({
      chainId: 1n,
      version: 1n,
    });
    await f.session.discover();
    await f.session.connect(f.provider.id);
    await f.session.confirm();
    expect(f.wallet.requestAccounts).not.toHaveBeenCalled();
    expect(f.session.getSnapshot()).toMatchObject({
      status: "error",
      account: null,
    });
    expect(f.session.getSnapshot().error).toContain("rollup version");
  });
  it.each([
    "0x" + "11".repeat(20),
    "0x" + "00".repeat(32),
    "0x" + "ff".repeat(32),
  ])("rejects an EVM, zero or out-of-field account: %s", async invalid => {
    const f = fixture();
    vi.mocked(f.wallet.requestAccounts).mockResolvedValue([
      { address: invalid, alias: "invalid" },
    ]);
    await f.session.discover();
    await f.session.connect(f.provider.id);
    await f.session.confirm();
    expect(isAztecAccount(invalid)).toBe(false);
    expect(f.session.getSnapshot()).toMatchObject({
      status: "error",
      account: null,
    });
  });
  it("cannot select an account that the wallet did not grant", async () => {
    const f = fixture();
    await f.session.discover();
    await f.session.connect(f.provider.id);
    await f.session.confirm();
    f.session.selectAccount(other);
    expect(f.session.getSnapshot().account).toBe(address);
  });
  it("ignores an SDK load that finishes after navigation or cancellation", async () => {
    const f = fixture();
    const loading = deferred<AztecSdk>();
    f.load.mockReturnValue(loading.promise);
    const work = f.session.discover();
    f.session.disconnect();
    loading.resolve(f.sdk);
    await work;
    expect(f.sdk.discover).not.toHaveBeenCalled();
    expect(f.session.getSnapshot().status).toBe("idle");
  });
  it("cancels a secure channel that arrives after a network change", async () => {
    const f = fixture();
    const pending = deferred<typeof f.pending>();
    vi.mocked(f.provider.establishSecureChannel).mockReturnValue(
      pending.promise
    );
    await f.session.discover();
    const work = f.session.connect(f.provider.id);
    f.session.setNetwork("testnet");
    pending.resolve(f.pending);
    await work;
    expect(f.pending.cancel).toHaveBeenCalled();
    expect(f.session.getSnapshot()).toMatchObject({
      status: "idle",
      network: "testnet",
      account: null,
    });
  });
  it("does not restore accounts from an old permission request after network switching", async () => {
    const f = fixture();
    const accounts = deferred<Array<{ address: string; alias: string }>>();
    vi.mocked(f.wallet.requestAccounts).mockReturnValue(accounts.promise);
    await f.session.discover();
    await f.session.connect(f.provider.id);
    const work = f.session.confirm();
    await vi.waitFor(() => expect(f.wallet.requestAccounts).toHaveBeenCalled());
    f.session.setNetwork("testnet");
    accounts.resolve([{ address, alias: "old account" }]);
    await work;
    expect(f.session.getSnapshot()).toMatchObject({
      status: "idle",
      network: "testnet",
      account: null,
      accounts: [],
    });
  });
  it("clears local accounts on unexpected wallet disconnect", async () => {
    const f = fixture();
    await f.session.discover();
    await f.session.connect(f.provider.id);
    await f.session.confirm();
    f.unexpectedDisconnect();
    expect(f.session.getSnapshot()).toMatchObject({
      status: "idle",
      account: null,
      accounts: [],
    });
  });
  it("cleans up even when an extension's cancellation handler throws", async () => {
    const f = fixture();
    await f.session.discover();
    await f.session.connect(f.provider.id);
    f.pending.cancel.mockImplementation(() => {
      throw new Error("port closed");
    });
    expect(() => f.session.disconnect()).not.toThrow();
    expect(f.session.getSnapshot()).toMatchObject({
      status: "idle",
      emojis: null,
      account: null,
    });
  });
  it("redacts arbitrary extension error details", async () => {
    const f = fixture();
    vi.mocked(f.wallet.requestAccounts).mockRejectedValue(
      new Error("unexpected-private-extension-data")
    );
    await f.session.discover();
    await f.session.connect(f.provider.id);
    await f.session.confirm();
    expect(f.session.getSnapshot().error).not.toContain(
      "unexpected-private-extension-data"
    );
  });
});
