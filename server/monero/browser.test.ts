import fs from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserMoneroWallet } from "../../client/src/monero/wallet";
import {
  WorkerMoneroEngine,
  type MoneroEngine,
} from "../../client/src/monero/engine";
import type { MoneroBrowserStore } from "../../client/src/monero/store";
import { checkBrowserNode, moneroNodeUrl } from "../../client/src/monero/node";
import {
  newBrowserWalletSession,
  openBrowserWalletSession,
  sealBrowserWallet,
  visibleBrowserReview,
  type BrowserBackup,
  type BrowserWalletState,
} from "../../shared/moneroBrowser";

const address = "4" + "A".repeat(94),
  recipient = "8" + "B".repeat(94),
  hash = "ab".repeat(32),
  keyImage = "cd".repeat(32);
const password = "a long owned test password";
function state(): BrowserWalletState {
  return {
    address,
    network: "mainnet",
    createdAt: "2026-11-29T00:00:00.000Z",
    restoreHeight: 80,
    keys: "a2V5cw==",
    cache: "Y2FjaGU=",
    backupVerified: true,
    outbox: null,
  };
}
class MemoryStore implements MoneroBrowserStore {
  records = new Map<string, BrowserBackup>();
  fail = false;
  async list() {
    return [...this.records.values()].map(value => structuredClone(value));
  }
  async read(id: string) {
    return structuredClone(this.records.get(id) ?? null);
  }
  async save(value: BrowserBackup, revision: number | null) {
    if (this.fail) throw new Error("storage failed");
    if ((this.records.get(value.id)?.revision ?? null) !== revision)
      throw new Error("revision conflict");
    this.records.set(value.id, structuredClone(value));
  }
}
async function fixture() {
  const store = new MemoryStore(),
    initial = await newBrowserWalletSession(password, state());
  await store.save(initial.envelope, null);
  let time = 1_000_000;
  const transactions: any[] = [];
  const transaction = {
    hash,
    fee: "20000000",
    metadata: "cafe",
    inputs: [{ keyImage: { hex: keyImage } }],
    outgoingTransfer: {
      amount: "1000000000000",
      destinations: [{ address: recipient, amount: "1000000000000" }],
    },
  };
  const call = vi.fn(async (method: string, ...args: any[]): Promise<any> => {
    if (method === "getAddress") return address;
    if (method === "getBalance" || method === "getUnlockedBalance")
      return "9007199254740993";
    if (method === "getHeight") return 100;
    if (method === "getSubaddresses") return [{ address, index: 0 }];
    if (method === "getData")
      return [
        new TextEncoder().encode("keys"),
        new TextEncoder().encode("cache"),
      ];
    if (method === "createTxs") return { txs: [structuredClone(transaction)] };
    if (method === "relayTxs") return [hash];
    if (method === "getTxs")
      return { blocks: [{ height: 90, timestamp: 1, txs: transactions }] };
    return undefined;
  });
  const engine: MoneroEngine = { call, stop: vi.fn() },
    check = vi.fn(async () => ({ url: "https://owned.example", height: 100 })),
    release = vi.fn();
  const wallet = new BrowserMoneroWallet(
    store,
    () => engine,
    check,
    async () => release,
    () => time
  );
  await wallet.unlock(initial.envelope.id, password);
  const saved = async () =>
    (
      await openBrowserWalletSession(
        JSON.stringify(await store.read(initial.envelope.id)),
        password
      )
    ).state;
  return {
    wallet,
    store,
    initial,
    call,
    check,
    engine,
    release,
    transaction,
    transactions,
    saved,
    advance: (ms: number) => {
      time += ms;
    },
  };
}
afterEach(() => vi.unstubAllGlobals());
describe("encrypted browser Monero backup", () => {
  it("round-trips native files, uses a nonextractable key and authenticates its headers", async () => {
    const session = await newBrowserWalletSession(password, state());
    expect(session.key.extractable).toBe(false);
    expect(JSON.stringify(session.envelope)).not.toContain("a2V5cw==");
    expect(
      (
        await openBrowserWalletSession(
          JSON.stringify(session.envelope),
          password
        )
      ).state
    ).toEqual(state());
    const next = await sealBrowserWallet(session, state(), 1);
    expect(next.cipher.iv).not.toBe(session.envelope.cipher.iv);
    expect(
      (await openBrowserWalletSession(JSON.stringify(next), password)).envelope
        .revision
    ).toBe(1);
    for (const changed of [
      { network: "stagenet" },
      { revision: 2 },
      { createdAt: "2026-11-28T00:00:00.000Z" },
      {
        ciphertext: session.envelope.ciphertext.replace(
          /^./,
          session.envelope.ciphertext[0] === "A" ? "B" : "A"
        ),
      },
    ]) {
      await expect(
        openBrowserWalletSession(
          JSON.stringify({ ...session.envelope, ...changed }),
          password
        )
      ).rejects.toThrow();
    }
    await expect(
      openBrowserWalletSession(
        JSON.stringify(session.envelope),
        "wrong long password"
      )
    ).rejects.toThrow("Incorrect");
  });
  it("rejects a mismatched native wallet and preserves existing journals on import", async () => {
    const f = await fixture();
    f.wallet.lock();
    await expect(
      f.wallet.restore(JSON.stringify(f.initial.envelope), password)
    ).rejects.toThrow("already stored");
    const other = new MemoryStore();
    const bad = new BrowserMoneroWallet(
      other,
      () => ({ call: async () => recipient as any, stop() {} }),
      undefined,
      async () => () => undefined
    );
    await expect(
      bad.restore(JSON.stringify(f.initial.envelope), password)
    ).rejects.toThrow("native wallet");
    expect(await other.list()).toEqual([]);
  });
});
describe("browser XMR broadcast and recovery invariants", () => {
  it("orders equal-timestamp history by block height before limiting the result", async () => {
    const f = await fixture();
    f.call.mockResolvedValueOnce({
      blocks: [
        {
          height: 90,
          timestamp: 1,
          txs: [{ ...f.transaction, hash: "aa".repeat(32) }],
        },
        {
          height: 91,
          timestamp: 1,
          txs: [{ ...f.transaction, hash: "bb".repeat(32) }],
        },
      ],
    });
    expect((await f.wallet.history()).map(tx => tx.txHash)).toEqual([
      "bb".repeat(32),
      "aa".repeat(32),
    ]);
    f.wallet.lock();
  });
  it("prepares without relay and strips signed metadata from the rendered review", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    expect(review).toMatchObject({
      status: "review",
      amount: "1000000000000",
      fee: "20000000",
    });
    expect(review).not.toHaveProperty("metadata");
    expect(review).not.toHaveProperty("inputKeyImages");
    expect(
      f.call.mock.calls.filter(([method]) => method === "relayTxs")
    ).toEqual([]);
    expect((await f.saved()).outbox?.metadata).toBe("cafe");
    f.wallet.lock();
  });
  it("commits unknown before relay and preserves it across reload when a response is lost", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1"),
      normal = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (method, ...args) => {
      if (method === "relayTxs") {
        expect((await f.saved()).outbox?.status).toBe("unknown");
        throw new Error("lost response");
      }
      return normal(method, ...args);
    });
    await f.wallet.send("https://owned.example", review.id);
    expect(f.wallet.view?.outbox?.status).toBe("unknown");
    f.wallet.lock();
    await f.wallet.unlock(f.initial.envelope.id, password);
    await expect(
      f.wallet.prepare("https://owned.example", recipient, "1")
    ).rejects.toThrow("reconcile");
    f.call.mockImplementation(normal);
    await f.wallet.send("https://owned.example", review.id, true);
    expect(f.wallet.view?.outbox?.status).toBe("submitted");
    expect(
      f.call.mock.calls
        .filter(([method]) => method === "relayTxs")
        .map(([, metadata]) => metadata)
    ).toEqual([["cafe"], ["cafe"]]);
    f.wallet.lock();
  });
  it("never relays if durable storage fails", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    f.store.fail = true;
    await expect(
      f.wallet.send("https://owned.example", review.id)
    ).rejects.toThrow("storage failed");
    expect(f.call.mock.calls.some(([method]) => method === "relayTxs")).toBe(
      false
    );
    f.wallet.lock();
  });
  it("rechecks review expiry after asynchronous node checks", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    f.check.mockImplementation(async () => {
      f.advance(121_000);
      return { url: "https://owned.example", height: 100 };
    });
    await expect(
      f.wallet.send("https://owned.example", review.id)
    ).rejects.toThrow("expired");
    expect(f.call.mock.calls.some(([method]) => method === "relayTxs")).toBe(
      false
    );
    f.wallet.lock();
  });
  it("locking during a node request fences out the stale send", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    let finish!: () => void;
    const waiting = new Promise<void>(resolve => {
      finish = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>(resolve => {
      entered = resolve;
    });
    f.check.mockImplementation(async () => {
      entered();
      await waiting;
      return { url: "https://owned.example", height: 100 };
    });
    const sending = f.wallet.send("https://owned.example", review.id);
    await started;
    f.wallet.lock();
    finish();
    await expect(sending).rejects.toThrow("locked");
    expect(f.call.mock.calls.some(([method]) => method === "relayTxs")).toBe(
      false
    );
    expect(f.engine.stop).toHaveBeenCalled();
  });
  it("does not relay a review that expires while its journal is being saved", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    const save = f.store.save.bind(f.store);
    f.store.save = async (...args) => {
      await save(...args);
      f.advance(121_000);
    };
    await expect(
      f.wallet.send("https://owned.example", review.id)
    ).rejects.toThrow("expired");
    expect(f.call.mock.calls.some(([method]) => method === "relayTxs")).toBe(
      false
    );
    expect(f.wallet.view?.outbox?.status).toBe("review");
    f.wallet.lock();
  });
  it("requires ten matching confirmations or a proven confirmed input conflict", async () => {
    const f = await fixture(),
      review = await f.wallet.prepare("https://owned.example", recipient, "1");
    await f.wallet.send("https://owned.example", review.id);
    f.transactions.push({
      ...f.transaction,
      isConfirmed: true,
      numConfirmations: 9,
    });
    expect(
      (await f.wallet.reconcile("https://owned.example")).outbox?.status
    ).toBe("submitted");
    f.transactions[0].numConfirmations = 10;
    expect(
      (await f.wallet.reconcile("https://owned.example")).outbox?.status
    ).toBe("confirmed");
    f.transactions.length = 0;
    const next = await f.wallet.prepare(
      "https://owned.example",
      recipient,
      "1"
    );
    await f.wallet.send("https://owned.example", next.id);
    f.transactions.push({
      ...f.transaction,
      hash: "ef".repeat(32),
      isConfirmed: true,
      numConfirmations: 10,
    });
    expect(
      (await f.wallet.reconcile("https://owned.example")).outbox?.status
    ).toBe("invalidated");
    f.wallet.lock();
  });
  it("imports a previously signed review as unknown rather than authorizing a second payment", async () => {
    const f = await fixture();
    await f.wallet.prepare("https://owned.example", recipient, "1");
    const backup = f.wallet.exportBackup();
    f.wallet.lock();
    const target = new MemoryStore();
    const wallet = new BrowserMoneroWallet(
      target,
      () => f.engine,
      f.check,
      async () => () => undefined
    );
    await wallet.restore(backup, password);
    expect(wallet.view?.outbox?.status).toBe("unknown");
    expect(visibleBrowserReview((await f.saved()).outbox)).not.toHaveProperty(
      "metadata"
    );
    wallet.lock();
  });
});
describe("browser Monero node and runtime boundary", () => {
  it("rejects outstanding and subsequent work after a worker crash instead of hanging", async () => {
    let worker: any;
    vi.stubGlobal(
      "Worker",
      class {
        onerror?: () => void;
        terminate = vi.fn();
        postMessage = vi.fn();
        constructor() {
          worker = this;
        }
      }
    );
    const engine = new WorkerMoneroEngine(),
      pending = engine.call("getHeight");
    worker.onerror();
    await expect(pending).rejects.toThrow("stopped");
    await expect(engine.call("getHeight")).rejects.toThrow("reopen");
    expect(worker.terminate).toHaveBeenCalled();
  });
  it("checks network and readiness without credentials, cookies or redirects", async () => {
    const request = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            result: {
              nettype: "mainnet",
              height: 100,
              synchronized: true,
              offline: false,
            },
          })
        )
    );
    vi.stubGlobal("fetch", request);
    await checkBrowserNode("https://owned.example/json_rpc", "mainnet");
    expect(request.mock.calls[0]).toMatchObject([
      "https://owned.example/json_rpc",
      { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" },
    ]);
    await expect(
      checkBrowserNode("https://owned.example", "stagenet")
    ).rejects.toThrow("network");
    for (const url of [
      "http://owned.example",
      "https://user:pass@owned.example",
      "https://owned.example?token=secret",
      "https://owned.example#secret",
    ])
      expect(() => moneroNodeUrl(url)).toThrow();
  });
  it("ships the pinned SDK and constrains worker requests to the approved daemon", async () => {
    const sdk = fs.readFileSync("node_modules/monero-ts/dist/monero.worker.js");
    expect(createHash("sha256").update(sdk).digest("hex")).toBe(
      "a118abf560ecbba372fc41a0c41cef468feb4c5e3f732598d1316c4c06a78b84"
    );
    const source = fs.readFileSync(
        "client/src/monero/runtime.worker.js",
        "utf8"
      ),
      messages: any[] = [];
    const request = vi.fn(async () => new Response("{}"));
    const self: any = {
      location: { hostname: "hylsia.example" },
      fetch: request,
      HttpClient: {},
      postMessage: (value: any) => messages.push(value),
      onmessage: vi.fn(),
    };
    vm.runInNewContext(source, {
      self,
      importScripts() {},
      URL,
      AbortSignal,
      Uint8Array,
      TextDecoder,
      TextEncoder,
      Set,
    });
    await expect(
      self.HttpClient.request({ uri: "https://owned.example/json_rpc" })
    ).rejects.toThrow("Approve");
    await self.onmessage({
      data: ["id", "hylsiaNode", "callback", "https://owned.example"],
    });
    for (const uri of [
      "https://other.example/get_info",
      "https://owned.example/query_key",
      "https://owned.example/json_rpc?key=secret",
    ])
      await expect(self.HttpClient.request({ uri })).rejects.toThrow(
        "Unsupported"
      );
    await expect(
      self.HttpClient.request({
        uri: "https://owned.example/json_rpc",
        body: JSON.stringify({ method: "query_key" }),
      })
    ).rejects.toThrow("Unsupported");
    await self.HttpClient.request({
      uri: "https://owned.example/json_rpc",
      body: JSON.stringify({ method: "get_info" }),
    });
    expect(request.mock.calls[0][1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    await self.onmessage({ data: ["id", "getMnemonic", "callback"] });
    expect(messages.at(-1)[2].error.message).toContain("Unsupported");
  });
});
