import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { formatXmr, parseXmr, MONERO_UINT64_MAX } from "../../shared/monero";
import {
  FileMoneroJournal,
  type MoneroJournal,
  type MoneroRecord,
} from "./journal";
import { MoneroService } from "./service";
import {
  WalletRpc,
  MoneroRpcFault,
  parseMoneroJSON,
  stringifyMoneroJSON,
  loopbackRpcUrl,
  type MoneroRpc,
} from "./rpc";

const walletAddress = "4" + "A".repeat(94),
  destination = "8" + "B".repeat(94),
  txHash = "ab".repeat(32);
function fixture() {
  let time = 1_000_000;
  let record: MoneroRecord | null = null;
  const journal: MoneroJournal = {
    read: () => (record ? structuredClone(record) : null),
    write: next => {
      record = next ? structuredClone(next) : null;
    },
  };
  const info = {
    address: walletAddress,
    network_type: "Mainnet",
    wallet_type: "Normal",
    wallet_block_height: "100",
    daemon_block_height: "100",
  };
  const balance = {
    balance: "9007199254740993",
    unlocked_balance: "9007199254740993",
    blocks_to_unlock: "0",
  };
  const call = vi.fn(
    async (method: string, params?: Record<string, any>): Promise<any> => {
      if (method === "get_wallet_info") return { ...info };
      if (method === "validate_address")
        return { valid: true, nettype: "mainnet", openalias_address: "" };
      if (method === "get_balance") return { ...balance };
      if (method === "transfer")
        return {
          amount: String(params!.destinations[0].amount),
          fee: "20000000",
          tx_hash: txHash,
          tx_metadata: "cafe",
          unsigned_txset: "",
          multisig_txset: "",
        };
      if (method === "relay_tx") return { tx_hash: txHash };
      if (method === "create_address")
        return { address: destination, address_index: "1" };
      if (method === "store") return {};
      if (method === "get_transfers") return {};
      if (method === "get_transfer_by_txid")
        return {
          transfer: {
            txid: txHash,
            type: "out",
            amount: "1000000000000",
            fee: "20000000",
            confirmations: "10",
            destinations: [{ address: destination, amount: "1000000000000" }],
          },
        };
      throw new Error(`Unexpected method ${method}`);
    }
  );
  const rpc: MoneroRpc = { call };
  const service = new MoneroService(rpc, journal, "mainnet", () => time);
  return {
    service,
    rpc,
    call,
    journal,
    info,
    balance,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("native XMR amounts and lossless Wallet RPC encoding", () => {
  it("replaces abandoned local sessions while preserving the transfer journal", async () => {
    const f = fixture(),
      first = await f.service.connect();
    const review = await f.service.prepare(first.token, {
      address: destination,
      amount: "1",
    });
    for (let index = 0; index < 8; index++) await f.service.connect();
    expect(() => f.service.snapshot(first.token)).toThrow("session expired");
    const current = await f.service.connect();
    expect(current.snapshot.outbox?.id).toBe(review.id);
    expect(f.journal.read()?.id).toBe(review.id);
  });
  it("round-trips piconero and balances beyond Number.MAX_SAFE_INTEGER", () => {
    expect(parseXmr("0.000000000001")).toBe(1n);
    expect(parseXmr("9007.199254740993")).toBe(9007199254740993n);
    expect(parseXmr(formatXmr(MONERO_UINT64_MAX))).toBe(MONERO_UINT64_MAX);
    const parsed = parseMoneroJSON(
      '{"balance":18446744073709551615,"count":3,"text":"1000","error":-4}'
    );
    expect(parsed).toEqual({
      balance: "18446744073709551615",
      count: "3",
      text: "1000",
      error: "-4",
    });
    expect(
      stringifyMoneroJSON({ amount: MONERO_UINT64_MAX, count: 0, flag: true })
    ).toBe('{"amount":18446744073709551615,"count":0,"flag":true}');
  });
  it.each([
    "0",
    "-1",
    "1e-12",
    "0.0000000000001",
    "01",
    ".1",
    "1.",
    " 1",
    "18446744.073709551616",
    "99999999",
  ])("rejects ambiguous or overflowing amount %s", value => {
    expect(() => parseXmr(value)).toThrow();
  });
  it("rejects lossy RPC numeric formats, invalid JSON and unsafe outgoing numbers", () => {
    for (const json of [
      '{"amount":1e18}',
      '{"amount":0.5}',
      '{"amount":01}',
      '{"__proto__":{}}',
    ])
      expect(() => parseMoneroJSON(json)).toThrow();
    expect(() =>
      stringifyMoneroJSON({ amount: Number.MAX_SAFE_INTEGER + 1 })
    ).toThrow();
    expect(() => stringifyMoneroJSON({ amount: -1n })).toThrow();
  });
});
describe("Wallet RPC transport boundaries", () => {
  it.each([
    "https://example.org/json_rpc",
    "http://localhost:18083/json_rpc",
    "http://127.0.0.1.evil.test:18083/json_rpc",
    "http://127.0.0.1:18083/json_rpc?key=secret",
    "http://user:pass@127.0.0.1:18083/json_rpc",
    "http://127.0.0.1:80/json_rpc",
  ])("rejects a noncanonical RPC URL %s", url => {
    expect(() => loopbackRpcUrl(url)).toThrow();
  });
  it.each(["MD5", "SHA-256"])(
    "authenticates using %s Digest and keeps precision",
    async algorithm => {
      const request = vi.fn(async (_input, init) => {
        const authorization = new Headers(init?.headers).get("authorization");
        if (!authorization)
          return new Response("", {
            status: 401,
            headers: {
              "WWW-Authenticate": `Digest realm="monero", nonce="nonce", qop="auth", algorithm=${algorithm}`,
            },
          });
        const fields = Object.fromEntries(
          [...authorization.matchAll(/(\w+)=(?:"([^"]*)"|([^, ]+))/g)].map(
            match => [match[1], match[2] ?? match[3]]
          )
        );
        const hash = (value: string) =>
          createHash(algorithm === "MD5" ? "md5" : "sha256")
            .update(value)
            .digest("hex");
        expect(fields.response).toBe(
          hash(
            `${hash("hylsia:monero:test-password")}:nonce:${fields.nc}:${fields.cnonce}:auth:${hash("POST:/json_rpc")}`
          )
        );
        const body = parseMoneroJSON(String(init?.body));
        return new Response(
          `{"jsonrpc":"2.0","id":"${body.id}","result":{"balance":9007199254740993}}`
        );
      }) as unknown as typeof fetch;
      const rpc = new WalletRpc(
        "http://127.0.0.1:18083/json_rpc",
        "hylsia",
        "test-password",
        request
      );
      expect((await rpc.call("get_balance")).balance).toBe("9007199254740993");
      const methods = (request as any).mock.calls.map(
        (args: any[]) => parseMoneroJSON(String(args[1].body)).method
      );
      expect(methods).toEqual(["get_version", "get_version", "get_balance"]);
    }
  );
  it("refuses unauthenticated wallets before making any modifying RPC", async () => {
    const request = vi.fn(
      async (_input, init) =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: JSON.parse(String(init?.body)).id,
            result: {},
          })
        )
    ) as unknown as typeof fetch;
    const rpc = new WalletRpc(
      "http://127.0.0.1:18083/json_rpc",
      "user",
      "pass",
      request
    );
    await expect(rpc.call("relay_tx", { hex: "cafe" })).rejects.toThrow(
      "Digest"
    );
    expect((request as any).mock.calls).toHaveLength(1);
    expect(JSON.parse((request as any).mock.calls[0][1].body).method).toBe(
      "get_version"
    );
    await expect(rpc.call("query_key")).rejects.toThrow("not supported");
    await expect(rpc.call("create_wallet")).rejects.toThrow("not supported");
  });
});
describe("Monero reviewed sends and durable recovery", () => {
  it("supports stable 0.18.x using wallet height/address and independently scoped local daemon status", async () => {
    const f = fixture(),
      original = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (method, params) => {
      if (method === "get_wallet_info") throw new MoneroRpcFault(-32601);
      if (method === "get_address") return { address: walletAddress };
      if (method === "get_height") return { height: "100" };
      return original(method, params);
    });
    const node = { nettype: "mainnet", height: "100", synchronized: true };
    const daemon = { call: vi.fn(async (_method: string) => ({ ...node })) };
    const service = new MoneroService(
      f.rpc,
      f.journal,
      "mainnet",
      Date.now,
      daemon
    );
    expect((await service.connect()).snapshot).toMatchObject({
      walletType: "Wallet RPC",
      canSend: true,
      daemonHeight: 100,
      walletHeight: 100,
    });
    node.synchronized = false;
    expect((await service.connect()).snapshot.canSend).toBe(false);
    node.nettype = "stagenet";
    await expect(service.connect()).rejects.toThrow("different Monero network");
    expect(daemon.call.mock.calls.every(args => args[0] === "get_info")).toBe(
      true
    );
  });
  it("does not treat arbitrary wallet errors as a missing-method compatibility signal", async () => {
    const f = fixture(),
      original = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (method, params) => {
      if (method === "get_wallet_info") throw new MoneroRpcFault(-13);
      return original(method, params);
    });
    await expect(f.service.connect()).rejects.toThrow("Wallet RPC refused");
    expect(f.call.mock.calls.some(([method]) => method === "get_address")).toBe(
      false
    );
  });
  it("connects read-only, creates a saved subaddress, and prepares without relaying or exposing metadata", async () => {
    const f = fixture(),
      { token, snapshot } = await f.service.connect();
    expect(snapshot.balance).toBe("9007199254740993");
    expect(f.call.mock.calls.some(([method]) => method === "transfer")).toBe(
      false
    );
    expect(await f.service.receive(token)).toMatchObject({
      address: destination,
      index: 1,
    });
    expect(f.call.mock.calls.some(([method]) => method === "store")).toBe(true);
    const review = await f.service.prepare(token, {
      address: destination,
      amount: "1",
    });
    expect(review).not.toHaveProperty("metadata");
    expect(f.journal.read()!.metadata).toBe("cafe");
    expect(
      f.call.mock.calls.find(([method]) => method === "transfer")?.[1]
    ).toMatchObject({
      do_not_relay: true,
      get_tx_metadata: true,
      get_tx_key: false,
      destinations: [{ amount: 1000000000000n, address: destination }],
    });
    expect(f.call.mock.calls.some(([method]) => method === "relay_tx")).toBe(
      false
    );
    await expect(
      f.service.prepare(token, { address: destination, amount: "2" })
    ).rejects.toThrow("current review");
  });
  it("requires the reviewed id, explicit confirmation, current wallet and nonexpired review", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    await expect(
      f.service.send(token, { id: review.id, confirmed: false })
    ).rejects.toThrow();
    await expect(
      f.service.send(token, { id: "ef".repeat(32), confirmed: true })
    ).rejects.toThrow();
    f.info.address = "4" + "C".repeat(94);
    await expect(
      f.service.send(token, { id: review.id, confirmed: true })
    ).rejects.toThrow("changed");
    f.info.address = walletAddress;
    f.advance(120_001);
    await expect(
      f.service.send(token, { id: review.id, confirmed: true })
    ).rejects.toThrow("expired");
    expect(f.call.mock.calls.some(([method]) => method === "relay_tx")).toBe(
      false
    );
  });
  it("blocks unsupported wallets, unsynced balances, cross-network destinations and extra input fields", async () => {
    const f = fixture(),
      { token } = await f.service.connect();
    f.info.wallet_type = "Watch only";
    await expect(
      f.service.prepare(token, { address: destination, amount: "1" })
    ).rejects.toThrow("spending wallet");
    f.info.wallet_type = "Normal";
    f.info.wallet_block_height = "99";
    await expect(
      f.service.prepare(token, { address: destination, amount: "1" })
    ).rejects.toThrow("synced");
    f.info.wallet_block_height = "100";
    await expect(
      f.service.prepare(token, { address: destination, amount: "99999" })
    ).rejects.toThrow("unlocked");
    await expect(
      f.service.prepare(token, {
        address: destination,
        amount: "1",
        do_not_relay: false,
      })
    ).rejects.toThrow();
    f.call.mockImplementation(async (method: string) =>
      method === "get_wallet_info"
        ? { ...f.info }
        : method === "validate_address"
          ? { valid: true, nettype: "stagenet" }
          : { ...f.balance }
    );
    await expect(
      f.service.prepare(token, { address: destination, amount: "1" })
    ).rejects.toThrow("different Monero network");
  });
  it("persists an unknown outcome BEFORE relay, blocks repeated confirmation and recovers after restart", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    const original = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (method, params) => {
      if (method === "relay_tx") {
        expect(f.journal.read()!.status).toBe("unknown");
        throw new Error("lost response after sending");
      }
      return original(method, params);
    });
    expect(
      (await f.service.send(token, { id: review.id, confirmed: true })).status
    ).toBe("unknown");
    await expect(
      f.service.send(token, { id: review.id, confirmed: true })
    ).rejects.toThrow("already attempted");
    await expect(
      f.service.prepare(token, { address: destination, amount: "2" })
    ).rejects.toThrow("reconcile");
    expect(
      f.call.mock.calls.filter(([method]) => method === "relay_tx")
    ).toHaveLength(1);
    const restarted = new MoneroService(f.rpc, f.journal, "mainnet");
    const reconnected = await restarted.connect();
    expect(reconnected.snapshot.outbox?.txHash).toBe(txHash);
    expect(
      (await restarted.reconcile(reconnected.token, { id: review.id })).status
    ).toBe("confirmed");
    expect(
      await restarted.prepare(reconnected.token, {
        address: destination,
        amount: "2",
      })
    ).toMatchObject({ status: "review" });
  });
  it("never relays when durable storage fails", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    f.journal.write = () => {
      throw new Error("disk full");
    };
    await expect(
      f.service.send(token, { id: review.id, confirmed: true })
    ).rejects.toThrow("disk full");
    expect(f.call.mock.calls.some(([method]) => method === "relay_tx")).toBe(
      false
    );
  });
  it("keeps an unresolved API outcome when saving a submitted or confirmed status fails", async () => {
    const f = fixture(),
      { token } = await f.service.connect();
    const review = await f.service.prepare(token, {
      address: destination,
      amount: "1",
    });
    const write = f.journal.write;
    f.journal.write = record => {
      if (record && ["submitted", "confirmed"].includes(record.status))
        throw new Error("disk full");
      write(record);
    };
    expect(
      (await f.service.send(token, { id: review.id, confirmed: true })).status
    ).toBe("unknown");
    expect(f.journal.read()!.status).toBe("unknown");
    expect((await f.service.reconcile(token, { id: review.id })).status).toBe(
      "unknown"
    );
    expect(f.journal.read()!.status).toBe("unknown");
    f.journal.write = write;
    expect((await f.service.reconcile(token, { id: review.id })).status).toBe(
      "confirmed"
    );
  });
  it("rejects unsigned/multisig preparations before storing or broadcasting anything", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      original = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (method, params) => {
      if (method === "transfer")
        return {
          amount: "1000000000000",
          fee: "20000000",
          unsigned_txset: "unsigned",
          tx_metadata: "",
        };
      return original(method, params);
    });
    await expect(
      f.service.prepare(token, { address: destination, amount: "1" })
    ).rejects.toThrow("external signing");
    expect(f.journal.read()).toBeNull();
    expect(f.call.mock.calls.some(([method]) => method === "relay_tx")).toBe(
      false
    );
  });
  it("rebroadcasts only identical saved metadata and never regenerates a transfer", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    await f.service.send(token, { id: review.id, confirmed: true });
    await f.service.send(token, { id: review.id, confirmed: true }, true);
    expect(
      f.call.mock.calls
        .filter(([method]) => method === "relay_tx")
        .map(([, params]) => params)
    ).toEqual([{ hex: "cafe" }, { hex: "cafe" }]);
    expect(
      f.call.mock.calls.filter(([method]) => method === "transfer")
    ).toHaveLength(1);
    expect(() => f.service.cancel(token, { id: review.id })).toThrow(
      "cannot be cancelled"
    );
  });
  it("serializes concurrent confirmations into a single broadcast", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    const results = await Promise.allSettled(
      [1, 2].map(() =>
        f.service.exclusive(() =>
          f.service.send(token, { id: review.id, confirmed: true })
        )
      )
    );
    expect(
      results.filter(result => result.status === "fulfilled")
    ).toHaveLength(1);
    expect(
      f.call.mock.calls.filter(([method]) => method === "relay_tx")
    ).toHaveLength(1);
  });
  it("retains mismatched or insufficiently confirmed receipts as unresolved", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    await f.service.send(token, { id: review.id, confirmed: true });
    const original = f.call.getMockImplementation()!;
    let confirmations = "9",
      address = destination;
    f.call.mockImplementation(async (method, params) => {
      const result = await original(method, params);
      if (method === "get_transfer_by_txid") {
        result.transfer.confirmations = confirmations;
        result.transfer.destinations[0].address = address;
      }
      return result;
    });
    expect((await f.service.reconcile(token, { id: review.id })).status).toBe(
      "submitted"
    );
    confirmations = "10";
    address = walletAddress;
    expect((await f.service.reconcile(token, { id: review.id })).status).toBe(
      "submitted"
    );
    address = destination;
    expect((await f.service.reconcile(token, { id: review.id })).status).toBe(
      "confirmed"
    );
  });
  it("cancels only an unattempted review and expires browser sessions", async () => {
    const f = fixture(),
      { token } = await f.service.connect(),
      review = await f.service.prepare(token, {
        address: destination,
        amount: "1",
      });
    expect(f.service.cancel(token, { id: review.id })).toEqual({
      cancelled: true,
    });
    expect(f.journal.read()).toBeNull();
    f.advance(15 * 60_000 + 1);
    expect(() => f.service.snapshot(token)).toThrow("session expired");
  });
});
describe("private filesystem outbox", () => {
  it("survives a fresh journal instance, rejects insecure permissions and holds an exclusive runtime lock", async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "hylsia-monero-journal-")
    );
    try {
      fs.chmodSync(directory, 0o700);
      const journal = new FileMoneroJournal(directory),
        release = journal.acquireLock();
      expect(() => new FileMoneroJournal(directory).acquireLock()).toThrow(
        "Another Monero"
      );
      const f = fixture(),
        { token } = await f.service.connect();
      await f.service.prepare(token, { address: destination, amount: "1" });
      journal.write(f.journal.read());
      expect(new FileMoneroJournal(directory).read()).toEqual(f.journal.read());
      expect(
        fs.statSync(path.join(directory, "outbox.json")).mode & 0o077
      ).toBe(0);
      journal.write(null);
      expect(journal.read()).toBeNull();
      fs.chmodSync(path.join(directory, "outbox.json"), 0o644);
      expect(() => journal.read()).toThrow("private regular files");
      release();
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
