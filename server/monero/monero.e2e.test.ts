/** Opt-in: owns a fresh offline regtest daemon and two throwaway wallets. Never opens user wallets or .env. */
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FileMoneroJournal } from "./journal";
import { MoneroService } from "./service";
import { WalletRpc, parseMoneroJSON, stringifyMoneroJSON } from "./rpc";

const enabled = process.env.HYLSIA_MONERO_LOCAL_E2E === "1";
const run = promisify(execFile);
async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = (server.address() as { port: number }).port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}
describe.skipIf(!enabled)("native Monero offline-regtest integration", () => {
  it("receives real local XMR, prepares without relay, persists a reviewed send and reconciles its mined receipt after restart", async () => {
    const bin = process.env.MONERO_BIN_DIR;
    if (!bin || !path.isAbsolute(bin))
      throw new Error(
        "Set MONERO_BIN_DIR to your verified official Monero CLI directory"
      );
    for (const name of ["monerod", "monero-wallet-rpc"])
      fs.accessSync(path.join(bin, name), fs.constants.X_OK);
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "hylsia-monero-regtest-")
    );
    fs.chmodSync(directory, 0o700);
    const processes: ChildProcess[] = [];
    const [daemonPort, alicePort, bobPort, p2pPort] = await Promise.all([
      freePort(),
      freePort(),
      freePort(),
      freePort(),
    ]);
    const daemonUrl = `http://127.0.0.1:${daemonPort}/json_rpc`;
    const credential = `hylsia:${randomBytes(24).toString("hex")}`;
    const start = (name: string, args: string[]) => {
      const child = spawn(path.join(bin, name), args, {
        cwd: directory,
        stdio: "ignore",
      });
      processes.push(child);
      return child;
    };
    const daemon = async (method: string, params: object = {}) => {
      const response = await fetch(daemonUrl, {
        method: "POST",
        signal: AbortSignal.timeout(60_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: "regtest", method, params }),
      });
      const result = parseMoneroJSON(await response.text());
      if (result.error || !result.result)
        throw new Error(`Local daemon refused ${method}`);
      return result.result;
    };
    // Test setup only: wallet creation/refresh are deliberately absent from the production bridge's whitelist.
    const wallet = async (
      port: number,
      method: string,
      params: object = {}
    ) => {
      const result = await run(
        "curl",
        [
          "--silent",
          "--show-error",
          "--fail",
          "--max-time",
          "60",
          "--digest",
          "--user",
          credential,
          `http://127.0.0.1:${port}/json_rpc`,
          "--header",
          "Content-Type: application/json",
          "--data-binary",
          stringifyMoneroJSON({
            jsonrpc: "2.0",
            id: "regtest",
            method,
            params,
          }),
        ],
        { maxBuffer: 2_097_152 }
      );
      const parsed = parseMoneroJSON(result.stdout);
      if (parsed.error || !parsed.result)
        throw new Error(
          `Local wallet refused ${method}: ${parsed.error?.message ?? "no result"}`
        );
      return parsed.result;
    };
    const ready = async (
      check: () => Promise<unknown>,
      child: ChildProcess
    ) => {
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        if (child.exitCode !== null)
          throw new Error("Owned local Monero process exited during setup");
        try {
          await check();
          return;
        } catch {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      throw new Error("Owned local Monero process did not become ready");
    };
    try {
      const node = start("monerod", [
        "--regtest",
        "--offline",
        "--fixed-difficulty",
        "1",
        "--non-interactive",
        "--no-zmq",
        "--disable-dns-checkpoints",
        "--check-updates",
        "disabled",
        "--data-dir",
        path.join(directory, "chain"),
        "--log-file",
        path.join(directory, "daemon.log"),
        "--rpc-bind-ip",
        "127.0.0.1",
        "--rpc-bind-port",
        String(daemonPort),
        "--p2p-bind-ip",
        "127.0.0.1",
        "--p2p-bind-port",
        String(p2pPort),
        "--max-concurrency",
        "2",
      ]);
      await ready(() => daemon("get_info"), node);
      for (const [name, port] of [
        ["alice", alicePort],
        ["bob", bobPort],
      ] as const) {
        const wallets = path.join(directory, name);
        fs.mkdirSync(wallets, { mode: 0o700 });
        const child = start("monero-wallet-rpc", [
          "--wallet-dir",
          wallets,
          "--shared-ringdb-dir",
          path.join(directory, `${name}-rings`),
          "--daemon-address",
          `http://127.0.0.1:${daemonPort}`,
          "--trusted-daemon",
          "--allow-mismatched-daemon-version",
          "--rpc-ssl",
          "disabled",
          "--daemon-ssl",
          "disabled",
          "--rpc-bind-ip",
          "127.0.0.1",
          "--rpc-bind-port",
          String(port),
          "--rpc-login",
          credential,
          "--non-interactive",
          "--log-file",
          path.join(directory, `${name}.log`),
        ]);
        await ready(() => wallet(port, "get_version"), child);
        await wallet(port, "create_wallet", {
          filename: "throwaway-regtest-wallet",
          password: "",
          language: "English",
        });
        await wallet(port, "auto_refresh", { enable: false });
      }
      const alice = await wallet(alicePort, "get_address", {
        account_index: 0,
      });
      await daemon("generateblocks", {
        wallet_address: alice.address,
        amount_of_blocks: 120,
      });
      await wallet(alicePort, "refresh");
      await wallet(bobPort, "refresh");
      const username = credential.split(":")[0],
        password = credential.split(":")[1];
      const aliceRpc = new WalletRpc(
        `http://127.0.0.1:${alicePort}/json_rpc`,
        username,
        password
      );
      const bobRpc = new WalletRpc(
        `http://127.0.0.1:${bobPort}/json_rpc`,
        username,
        password
      );
      const journal = new FileMoneroJournal(
        path.join(directory, "alice-outbox")
      );
      // The owned offline regtest daemon reports fakechain, while its wallets use mainnet address encoding.
      // This normalization exists only in the test adapter, never in the local companion.
      const daemonView = {
        call: async (method: string) => {
          const info = await daemon(method);
          return {
            ...info,
            nettype: info.nettype === "fakechain" ? "mainnet" : info.nettype,
            synchronized: true,
          };
        },
      };
      const service = new MoneroService(
        aliceRpc,
        journal,
        "mainnet",
        Date.now,
        daemonView
      );
      const receiver = new MoneroService(
        bobRpc,
        new FileMoneroJournal(path.join(directory, "bob-outbox")),
        "mainnet",
        Date.now,
        daemonView
      );
      const senderSession = await service.connect(),
        receiverSession = await receiver.connect();
      expect(senderSession.snapshot.canSend).toBe(true);
      expect(BigInt(senderSession.snapshot.unlockedBalance)).toBeGreaterThan(
        1_000_000_000_000n
      );
      const receive = await receiver.receive(receiverSession.token);
      const reviewed = await service.prepare(senderSession.token, {
        address: receive.address,
        amount: "1.000000000001",
      });
      expect(reviewed.status).toBe("review");
      expect(reviewed.amount).toBe("1000000000001");
      expect(reviewed).not.toHaveProperty("metadata");
      const before = await daemon("get_info");
      expect(before.tx_pool_size).toBe("0"); // Preparing the real signed Monero transaction did not broadcast it.
      const sent = await service.send(senderSession.token, {
        id: reviewed.id,
        confirmed: true,
      });
      expect(sent.status).toBe("submitted");
      await expect(
        service.send(senderSession.token, { id: reviewed.id, confirmed: true })
      ).rejects.toThrow("already attempted");
      await daemon("generateblocks", {
        wallet_address: alice.address,
        amount_of_blocks: 12,
      });
      await wallet(alicePort, "refresh");
      await wallet(bobPort, "refresh");
      const restarted = new MoneroService(
        aliceRpc,
        new FileMoneroJournal(path.join(directory, "alice-outbox")),
        "mainnet",
        Date.now,
        daemonView
      );
      const session = await restarted.connect();
      expect(session.snapshot.outbox?.txHash).toBe(reviewed.txHash);
      expect(
        (await restarted.reconcile(session.token, { id: reviewed.id })).status
      ).toBe("confirmed");
      const received = await receiver.snapshot(receiverSession.token);
      expect(received.balance).toBe("1000000000001");
      const history = await receiver.history(receiverSession.token);
      expect(
        history.transfers.some(
          tx => tx.txHash === reviewed.txHash && tx.amount === "1000000000001"
        )
      ).toBe(true);
      const sourceHistory = await restarted.history(session.token);
      expect(
        sourceHistory.transfers.some(
          tx => tx.txHash === reviewed.txHash && tx.type === "out"
        )
      ).toBe(true);
    } finally {
      for (const child of processes.reverse()) {
        if (child.exitCode !== null) continue;
        child.kill("SIGTERM");
        await Promise.race([
          new Promise(resolve => child.once("exit", resolve)),
          new Promise(resolve => setTimeout(resolve, 5_000)),
        ]);
        if (child.exitCode === null) child.kill("SIGKILL");
      }
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }, 180_000);
});
