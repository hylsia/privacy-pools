/** Owns every wallet/node and intercepts all browser network traffic. No public node or user wallet is accessed. */
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Route } from "playwright";
import express from "express";
import { describe, expect, it } from "vitest";
import { serveStatic } from "../_core/vite";
import { securityHeaders } from "../_core/securityHeaders";
import { parseMoneroJSON, stringifyMoneroJSON } from "./rpc";
import {
  browserWalletId,
  openBrowserWalletSession,
} from "../../shared/moneroBrowser";
const enabled = process.env.HYLSIA_MONERO_BROWSER_E2E === "1";
const execute = promisify(execFile);
async function freePort() {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = (server.address() as net.AddressInfo).port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}
describe.skipIf(!enabled)(
  "production Monero browser wallet on owned offline regtest",
  () => {
    it("creates, verifies backup, scans real XMR, reviews without relay, sends and recovers its encrypted journal after reload", async () => {
      const bin = process.env.MONERO_BIN_DIR;
      if (!bin || !path.isAbsolute(bin))
        throw new Error("Set MONERO_BIN_DIR to verified official CLI binaries");
      const [nodePort, p2pPort, rpcPort] = await Promise.all([
        freePort(),
        freePort(),
        freePort(),
      ]);
      const directory = fs.mkdtempSync(
        path.join(os.tmpdir(), "hylsia-monero-browser-e2e-")
      );
      fs.chmodSync(directory, 0o700);
      const processes: ChildProcess[] = [];
      const app = express();
      app.use(securityHeaders(true));
      serveStatic(app, path.resolve("dist/public"));
      const server = createServer(app);
      const daemonRoot = `http://127.0.0.1:${nodePort}`,
        password = "owned-regtest-browser-test-password";
      const start = (name: string, args: string[]) => {
        const child = spawn(path.join(bin, name), args, {
          cwd: directory,
          stdio: "ignore",
        });
        processes.push(child);
        return child;
      };
      const daemon = async (method: string, params: object = {}) => {
        const response = await fetch(daemonRoot + "/json_rpc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: "owned-regtest",
            method,
            params,
          }),
          signal: AbortSignal.timeout(60_000),
        });
        const data = parseMoneroJSON(await response.text());
        if (!data.result || data.error)
          throw new Error(`Owned daemon refused ${method}`);
        return data.result;
      };
      const rpc = async (method: string, params: object = {}) => {
        const response = await execute(
          "curl",
          [
            "--silent",
            "--show-error",
            "--fail",
            "--max-time",
            "60",
            "--digest",
            "--user",
            `test:${password}`,
            `http://127.0.0.1:${rpcPort}/json_rpc`,
            "--header",
            "Content-Type: application/json",
            "--data-binary",
            stringifyMoneroJSON({
              jsonrpc: "2.0",
              id: "owned-regtest",
              method,
              params,
            }),
          ],
          { maxBuffer: 2_097_152 }
        );
        const data = parseMoneroJSON(response.stdout);
        if (!data.result || data.error)
          throw new Error(`Owned wallet refused ${method}`);
        return data.result;
      };
      const ready = async (
        work: () => Promise<unknown>,
        process: ChildProcess
      ) => {
        const until = Date.now() + 40_000;
        while (Date.now() < until) {
          if (process.exitCode !== null)
            throw new Error("Owned regtest process exited");
          try {
            await work();
            return;
          } catch {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }
        throw new Error("Owned regtest startup timed out");
      };
      let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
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
          path.join(directory, "node.log"),
          "--rpc-bind-ip",
          "127.0.0.1",
          "--rpc-bind-port",
          String(nodePort),
          "--p2p-bind-ip",
          "127.0.0.1",
          "--p2p-bind-port",
          String(p2pPort),
          "--max-concurrency",
          "2",
        ]);
        await ready(() => daemon("get_info"), node);
        const walletDir = path.join(directory, "wallets");
        fs.mkdirSync(walletDir, { mode: 0o700 });
        const walletRpc = start("monero-wallet-rpc", [
          "--wallet-dir",
          walletDir,
          "--shared-ringdb-dir",
          path.join(directory, "rings"),
          "--daemon-address",
          daemonRoot,
          "--trusted-daemon",
          "--allow-mismatched-daemon-version",
          "--rpc-ssl",
          "disabled",
          "--daemon-ssl",
          "disabled",
          "--rpc-bind-ip",
          "127.0.0.1",
          "--rpc-bind-port",
          String(rpcPort),
          "--rpc-login",
          `test:${password}`,
          "--non-interactive",
          "--log-file",
          path.join(directory, "wallet.log"),
        ]);
        await ready(() => rpc("get_version"), walletRpc);
        await rpc("create_wallet", {
          filename: "owned-test-receiver",
          password: "",
          language: "English",
        });
        await rpc("auto_refresh", { enable: false });
        const recipient = (await rpc("get_address", { account_index: 0 }))
          .address;
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        const base = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
        browser = await chromium.launch({ headless: true });
        const context = await browser.newContext({ acceptDownloads: true });
        const destinations: string[] = [];
        const hosting = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
        // HTTPS page + node origins exercise production guards without contacting any outside host.
        const intercept = async (route: Route) => {
          const request = route.request(),
            url = new URL(request.url());
          if (url.origin === "https://hylsia.example") {
            const response = await fetch(base + url.pathname + url.search);
            let bytes = Buffer.from(await response.arrayBuffer());
            if (url.pathname.endsWith("/hylsia.worker.js")) {
              const source = bytes.toString();
              expect(source).toContain("const OWNED_OFFLINE_REGTEST = false;");
              bytes = Buffer.from(
                source.replace(
                  "const OWNED_OFFLINE_REGTEST = false;",
                  "const OWNED_OFFLINE_REGTEST = true;"
                )
              );
            }
            const headerRule = hosting.headers.find(
              (rule: { source: string }) =>
                rule.source ===
                (url.pathname.startsWith("/monero/")
                  ? "/monero/:path*"
                  : "/pools/monero/:path*")
            );
            const protectedDocument =
              url.pathname.startsWith("/monero/") ||
              url.pathname.startsWith("/pools/monero");
            const hostingHeaders = protectedDocument
              ? Object.fromEntries(
                  headerRule.headers.map(
                    (header: { key: string; value: string }) => [
                      header.key.toLowerCase(),
                      header.value,
                    ]
                  )
                )
              : {};
            await route.fulfill({
              status: response.status,
              headers: {
                ...Object.fromEntries(response.headers),
                ...hostingHeaders,
                "content-length": String(bytes.length),
              },
              body: bytes,
            });
            return;
          }
          if (url.origin === "https://monero.regtest.example") {
            destinations.push(
              url.pathname +
                (url.pathname === "/json_rpc"
                  ? ":" + JSON.parse(request.postData() || "{}").method
                  : "")
            );
            const response = await fetch(daemonRoot + url.pathname, {
              method: request.method(),
              headers: {
                "Content-Type":
                  request.headers()["content-type"] ?? "application/json",
              },
              body: request.postDataBuffer() ?? undefined,
              signal: AbortSignal.timeout(60_000),
            });
            let bytes = Buffer.from(await response.arrayBuffer());
            if (url.pathname === "/json_rpc" || url.pathname === "/get_info") {
              const text = bytes.toString();
              // Regtest uses mainnet address encoding; this fixture alone normalizes its public node status.
              bytes = Buffer.from(
                text
                  .replaceAll('"fakechain"', '"mainnet"')
                  .replace(/"offline"\s*:\s*true/g, '"offline":false')
                  .replace(/"synchronized"\s*:\s*false/g, '"synchronized":true')
              );
            }
            await route.fulfill({
              status: response.status,
              headers: {
                "Content-Type":
                  response.headers.get("content-type") ??
                  "application/octet-stream",
                "Access-Control-Allow-Origin": "*",
              },
              body: bytes,
            });
            return;
          }
          await route.abort(); // Includes every public node; test keys/scan data cannot leave the fixture.
        };
        await context.route("**/*", intercept);
        const page = await context.newPage();
        page.setDefaultTimeout(60_000);
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto("https://hylsia.example/pools/monero");
        expect(
          await page
            .getByRole("button", { name: "Create browser wallet", exact: true })
            .isVisible()
        ).toBe(true);
        expect(destinations).toHaveLength(0);
        await page
          .getByLabel("HTTPS node", { exact: true })
          .fill("https://monero.regtest.example");
        await page.getByLabel(/Allow the selected node/).check();
        await page
          .getByLabel("Wallet password", { exact: true })
          .fill(password);
        await page
          .getByRole("button", { name: "Create browser wallet", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Export encrypted backup", exact: true })
          .waitFor();
        const downloadWait = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "Export encrypted backup", exact: true })
          .click();
        const backup = await downloadWait,
          backupPath = await backup.path();
        expect(JSON.parse(fs.readFileSync(backupPath!, "utf8")).format).toBe(
          "hylsia-monero-browser-backup"
        );
        const miningAddress = (
          await openBrowserWalletSession(
            fs.readFileSync(backupPath!, "utf8"),
            password
          )
        ).state.address;
        await page
          .getByLabel("Saved backup file", { exact: true })
          .setInputFiles(backupPath!);
        await page
          .getByLabel("Backup password", { exact: true })
          .fill(password);
        await page
          .getByRole("button", { name: "Verify saved backup", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: "Create receiving subaddress",
            exact: true,
          })
          .waitFor();
        await page
          .getByRole("button", {
            name: "Create receiving subaddress",
            exact: true,
          })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "New receiving subaddress saved" })
          .waitFor();
        const address = await page
          .getByTestId("monero-receive-address")
          .textContent();
        expect(address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{95}$/);
        await daemon("generateblocks", {
          wallet_address: recipient,
          amount_of_blocks: 120,
        });
        await rpc("refresh");
        await rpc("transfer", {
          account_index: 0,
          destinations: [{ address, amount: 5_000_000_000_000n }],
          priority: 1,
        });
        await daemon("generateblocks", {
          wallet_address: miningAddress,
          amount_of_blocks: 12,
        });
        await rpc("refresh");
        const recipientBeforeSend = BigInt(
          (await rpc("get_balance", { account_index: 0 })).balance
        );
        await page
          .getByRole("button", { name: "Synchronize wallet", exact: true })
          .click();
        await page.waitForFunction(
          () =>
            Number(
              document
                .querySelector('[data-testid="monero-unlocked"]')
                ?.textContent?.split(" ")[0]
            ) > 1,
          undefined,
          { timeout: 90_000 }
        );
        await page
          .getByLabel("Recipient's standard address or subaddress", {
            exact: true,
          })
          .fill(recipient);
        await page
          .getByLabel("Amount in XMR", { exact: true })
          .fill("1.000000000001");
        await page
          .getByRole("button", { name: "Review XMR transfer", exact: true })
          .click();
        await page
          .getByTestId("monero-transfer-status")
          .filter({ hasText: "review" })
          .waitFor({ timeout: 20_000 })
          .catch(async error => {
            console.info(
              "Owned review result:",
              await page.getByRole("status").allTextContents(),
              [...new Set(destinations)]
            );
            throw error;
          });
        expect((await daemon("get_info")).tx_pool_size).toBe("0");
        await page.getByLabel(/I checked this recipient/).check();
        await page
          .getByRole("button", { name: "Confirm and send XMR", exact: true })
          .click();
        await page
          .getByTestId("monero-transfer-status")
          .filter({ hasText: "submitted" })
          .waitFor();
        const otherTab = await context.newPage();
        await otherTab.goto("https://hylsia.example/pools/monero");
        await otherTab
          .getByLabel("Wallet password", { exact: true })
          .fill(password);
        await otherTab
          .getByRole("button", { name: "Unlock saved wallet", exact: true })
          .click();
        await otherTab
          .getByRole("status")
          .filter({ hasText: "already open in another tab" })
          .waitFor();
        await otherTab.close();
        await page.reload();
        await page
          .getByLabel("Wallet password", { exact: true })
          .fill(password);
        await page
          .getByRole("button", { name: "Unlock saved wallet", exact: true })
          .click();
        await page
          .getByTestId("monero-transfer-status")
          .filter({ hasText: "submitted" })
          .waitFor();
        await page
          .getByLabel("HTTPS node", { exact: true })
          .fill("https://monero.regtest.example");
        await page.getByLabel(/Allow the selected node/).check();
        await daemon("generateblocks", {
          wallet_address: miningAddress,
          amount_of_blocks: 12,
        });
        await page
          .getByRole("button", {
            name: "Reconcile saved transfer",
            exact: true,
          })
          .click();
        await page
          .getByTestId("monero-transfer-status")
          .filter({ hasText: "confirmed" })
          .waitFor();
        await rpc("refresh");
        expect(
          BigInt((await rpc("get_balance", { account_index: 0 })).balance) -
            recipientBeforeSend
        ).toBe(1_000_000_000_001n);
        await page
          .getByRole("button", { name: "Load transfer history", exact: true })
          .click();
        await page
          .getByText("Showing up to 100 latest transfers", { exact: false })
          .waitFor();
        expect(await page.locator("tbody tr").count()).toBeGreaterThan(0);
        await page.setViewportSize({ width: 1280, height: 960 });
        await page.screenshot({
          path: "/tmp/hylsia-monero-browser.png",
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        ).toBe(true);
        const latestDownload = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "Export encrypted backup", exact: true })
          .click();
        const latest = await (await latestDownload).path();
        const restoredData = await openBrowserWalletSession(
          fs.readFileSync(latest!, "utf8"),
          password
        );
        expect(
          restoredData.state.outbox?.inputKeyImages.length
        ).toBeGreaterThan(0);
        await page
          .getByRole("button", { name: "Lock Monero wallet", exact: true })
          .click();
        const fresh = await browser.newContext();
        await fresh.route("**/*", intercept);
        const restored = await fresh.newPage();
        await restored.goto("https://hylsia.example/pools/monero");
        const requestsBeforeRestore = destinations.length;
        await restored
          .getByLabel("Encrypted Monero backup", { exact: true })
          .setInputFiles(latest!);
        await restored
          .getByLabel("Wallet password", { exact: true })
          .fill(password);
        await restored
          .getByRole("button", {
            name: "Restore encrypted backup",
            exact: true,
          })
          .click();
        await restored
          .getByTestId("monero-transfer-status")
          .filter({ hasText: "confirmed" })
          .waitFor();
        expect(destinations.length).toBe(requestsBeforeRestore);
        expect(
          await restored.getByTestId("monero-receive-address").textContent()
        ).toBe(address);
        await restored
          .getByRole("button", { name: "Lock Monero wallet", exact: true })
          .click();
        const mnemonic = (await rpc("query_key", { key_type: "mnemonic" })).key;
        await restored
          .getByLabel("HTTPS node", { exact: true })
          .fill("https://monero.regtest.example");
        await restored.getByLabel(/Allow the selected node/).check();
        await restored
          .getByLabel("Wallet password", { exact: true })
          .fill(password);
        await restored
          .getByText("Restore from a Monero recovery phrase", { exact: true })
          .click();
        await restored
          .getByLabel("Recovery phrase", { exact: true })
          .fill(mnemonic);
        await restored
          .getByRole("button", { name: "Restore recovery phrase", exact: true })
          .click();
        await restored
          .getByRole("button", { name: "Export encrypted backup", exact: true })
          .waitFor();
        const phraseBackupWait = restored.waitForEvent("download");
        await restored
          .getByRole("button", { name: "Export encrypted backup", exact: true })
          .click();
        const phraseBackup = await (await phraseBackupWait).path();
        expect(JSON.parse(fs.readFileSync(phraseBackup!, "utf8")).id).toBe(
          await browserWalletId("mainnet", recipient)
        );
        expect(
          await restored
            .getByText("Backup verified for this wallet.", { exact: false })
            .count()
        ).toBe(0);
        await fresh.close();
        expect(errors).toEqual([]);
        expect(
          destinations.some(
            endpoint =>
              endpoint.includes("sendrawtransaction") ||
              endpoint.includes("send_raw_transaction")
          )
        ).toBe(true);
        await context.close();
      } finally {
        await browser?.close();
        server.closeAllConnections();
        if (server.listening)
          await new Promise<void>(resolve => server.close(() => resolve()));
        for (const child of processes.reverse()) {
          if (child.exitCode !== null) continue;
          child.kill("SIGTERM");
          await Promise.race([
            new Promise(resolve => child.once("exit", resolve)),
            new Promise(resolve => setTimeout(resolve, 5000)),
          ]);
          if (child.exitCode === null) child.kill("SIGKILL");
        }
        fs.rmSync(directory, { recursive: true, force: true });
      }
    }, 240_000);
  }
);
