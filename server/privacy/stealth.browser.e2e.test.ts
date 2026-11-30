/** Production browser UI, owned Anvil only, every outside request blocked. */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  hexToBytes,
  http,
  keccak256,
  parseAbi,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getPrivacyChain } from "../../shared/privacy/chains";
import { STEALTH_SCOPES } from "../../shared/privacy/stealthScopes";
import {
  deriveStealthKeys,
  generateStealthDestination,
  stealthPaymentPacket,
  STEALTH_ANNOUNCER,
} from "../../shared/privacy/stealth";
import {
  openStealthSession,
  stealthStorageKey,
} from "../../shared/privacy/stealthVault";
import { prepareStealthAnnouncement } from "../../client/src/privacy/stealthChain";
import { anvilKey } from "../../scripts/privacy/anvilKeys";
import { serveStatic } from "../_core/vite";
import { securityHeaders } from "../_core/securityHeaders";
import announcer from "./fixtures/stealth-announcer.json";
import token from "./fixtures/stealth-usdc.json";

const enabled = process.env.HYLSIA_STEALTH_BROWSER_E2E === "1";
async function freePort() {
  const server = net.createServer();
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}
describe.skipIf(!enabled)(
  "Stealth Robinhood USDG production browser UI",
  () => {
    it("creates and verifies a scoped backup, discovers and spends tokens, preserves its journal on reload and isolates network switches", async () => {
      const port = await freePort(),
        scope = STEALTH_SCOPES["robinhood-usdg"],
        chain = getPrivacyChain(4663);
      const rpc = `http://127.0.0.1:${port}`,
        transport = http(rpc, { retryCount: 0, timeout: 5000 });
      const client = createPublicClient({ chain, transport }),
        test = createTestClient({ mode: "anvil", chain, transport });
      const payer = createWalletClient({
          chain,
          transport,
          account: privateKeyToAccount(anvilKey(0)),
        }),
        recipient = privateKeyToAccount(anvilKey(1)).address;
      let child: ChildProcess | undefined,
        browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
      const app = express();
      app.use(securityHeaders(true));
      serveStatic(app, path.resolve("dist/public"));
      const server = createServer(app);
      try {
        child = spawn(
          "anvil",
          [
            "--host",
            "127.0.0.1",
            "--port",
            String(port),
            "--chain-id",
            "4663",
            "--silent",
          ],
          { stdio: "ignore" }
        );
        let launchError = false;
        child.on("error", () => {
          launchError = true;
        });
        for (let attempt = 0; ; attempt++) {
          if (launchError || child.exitCode !== null || attempt > 80)
            throw new Error("Owned Anvil unavailable");
          try {
            await client.getChainId();
            break;
          } catch {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }
        await test.setCode({
          address: STEALTH_ANNOUNCER,
          bytecode: announcer.runtime as Hex,
        });
        await test.setCode({
          address: scope.token,
          bytecode: token.runtime as Hex,
        });
        await test.mine({ blocks: 128 });
        await new Promise<void>(resolve =>
          server.listen(0, "127.0.0.1", resolve)
        );
        const appRoot = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
        browser = await chromium.launch({ headless: true });
        const context = await browser.newContext({ acceptDownloads: true });
        let nodeCalls = 0,
          reservedBeforeRelay = false;
        const page = await context.newPage(),
          errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        const password = "owned browser stealth test password";
        await context.route("**/*", async route => {
          const request = route.request(),
            url = new URL(request.url());
          if (url.origin === "https://hylsia.example") {
            const response = await fetch(appRoot + url.pathname + url.search);
            await route.fulfill({
              status: response.status,
              headers: Object.fromEntries(response.headers),
              body: Buffer.from(await response.arrayBuffer()),
            });
            return;
          }
          if (url.origin === "https://rpc.stealth.regtest.example") {
            nodeCalls++;
            const payload = JSON.parse(request.postData() || "{}");
            if (payload.method === "eth_sendRawTransaction") {
              const raw = await page.evaluate(
                key => localStorage.getItem(key),
                stealthStorageKey(scope.id)
              );
              const state = (await openStealthSession(raw!, password, scope.id))
                .state;
              const pending = state.spends.find(
                item => item.txHash === keccak256(payload.params[0])
              );
              expect(pending?.status).toBe("pending");
              expect(pending?.signedTransaction).toBe(payload.params[0]);
              reservedBeforeRelay = true;
            }
            const response = await fetch(rpc, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: request.postDataBuffer() ?? undefined,
            });
            await route.fulfill({
              status: response.status,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
              body: await response.text(),
            });
            return;
          }
          await route.abort();
        });
        const openRpc = async () => {
          await page
            .getByLabel("Robinhood RPC", { exact: true })
            .fill("https://rpc.stealth.regtest.example");
          await page.getByLabel(/Allow this RPC/).check();
        };
        await page.goto(
          "https://hylsia.example/pools/stealth?stealthScope=robinhood-usdg"
        );
        expect(
          await page.getByLabel("Stealth network and asset").inputValue()
        ).toBe(scope.id);
        expect(nodeCalls).toBe(0);
        await openRpc();
        await page
          .getByLabel("Stealth backup password", { exact: true })
          .fill(password);
        await page
          .getByRole("button", { name: "Create stealth profile", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: "Export encrypted stealth backup",
            exact: true,
          })
          .waitFor();
        const downloadWait = page.waitForEvent("download");
        await page
          .getByRole("button", {
            name: "Export encrypted stealth backup",
            exact: true,
          })
          .click();
        const backupPath = await (await downloadWait).path();
        const original = await openStealthSession(
          fs.readFileSync(backupPath!, "utf8"),
          password,
          scope.id
        );
        await page
          .getByLabel("Encrypted stealth backup file", { exact: true })
          .setInputFiles(backupPath!);
        await page
          .getByLabel("Backup password for verification")
          .fill(password);
        await page
          .getByRole("button", { name: "Verify saved backup", exact: true })
          .click();
        await page
          .getByText("Backup verified for this profile", { exact: true })
          .waitFor();
        const keys = deriveStealthKeys(hexToBytes(original.state.seed)),
          payment = stealthPaymentPacket(
            generateStealthDestination(keys.metaAddress),
            undefined,
            scope.id
          );
        const mint = await payer.writeContract({
          address: scope.token,
          abi: parseAbi(["function mint(address,uint256)"]),
          functionName: "mint",
          args: [payer.account.address, 25_000_000n],
        });
        await client.waitForTransactionReceipt({ hash: mint });
        const tx = await payer.writeContract({
          address: scope.token,
          abi: erc20Abi,
          functionName: "transfer",
          args: [payment.address, 25_000_000n],
        });
        await client.waitForTransactionReceipt({ hash: tx });
        await test.mine({ blocks: 128 });
        const announced = await prepareStealthAnnouncement(
          client,
          stealthPaymentPacket(payment, tx, scope.id)
        );
        const announcement = await payer.writeContract({
          ...announced,
          account: payer.account,
        });
        await client.waitForTransactionReceipt({ hash: announcement });
        await test.mine({ blocks: 128 });
        await test.setBalance({ address: payment.address, value: 10n ** 18n });
        await page
          .getByRole("button", { name: "Inbox & transfer", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Scan announcements", exact: true })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "History scan complete" })
          .waitFor();
        await page
          .getByLabel("Stealth address", { exact: true })
          .selectOption(payment.address);
        await page.getByLabel("Destination", { exact: true }).fill(recipient);
        await page
          .getByLabel("Amount in USDG", { exact: true })
          .fill("7.000001");
        await page
          .getByRole("button", { name: "Review transfer", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: "Sign locally and send this transfer",
            exact: true,
          })
          .waitFor();
        expect(
          await client.readContract({
            address: scope.token,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [recipient],
          })
        ).toBe(0n);
        await page
          .getByRole("button", {
            name: "Sign locally and send this transfer",
            exact: true,
          })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "Transfer submitted" })
          .waitFor();
        expect(reservedBeforeRelay).toBe(true);
        expect(
          await client.readContract({
            address: scope.token,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [recipient],
          })
        ).toBe(7_000_001n);
        await page.reload();
        await page
          .getByLabel("Stealth backup password", { exact: true })
          .fill(password);
        await page.getByRole("button", { name: "Unlock", exact: true }).click();
        await page
          .getByRole("button", { name: "Lock stealth profile", exact: true })
          .waitFor();
        await openRpc();
        await page
          .getByRole("button", { name: "Inbox & transfer", exact: true })
          .click();
        await test.mine({ blocks: 128 });
        await page
          .getByRole("button", { name: "Reconcile receipt", exact: true })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "Transfer status: confirmed" })
          .waitFor();
        await page.screenshot({
          path: "/tmp/hylsia-stealth-robinhood.png",
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        ).toBe(true);
        await page.setViewportSize({ width: 1280, height: 960 });
        await page
          .getByLabel("Stealth network and asset")
          .selectOption("ethereum-usdc");
        await page
          .getByRole("button", { name: "Create stealth profile", exact: true })
          .waitFor();
        expect(
          await page.evaluate(
            key => localStorage.getItem(key),
            stealthStorageKey()
          )
        ).toBeNull();
        expect(
          await page.evaluate(
            key => localStorage.getItem(key),
            stealthStorageKey(scope.id)
          )
        ).not.toBeNull();
        await page
          .getByLabel("Stealth network and asset")
          .selectOption(scope.id);
        await page
          .getByRole("button", { name: "Unlock", exact: true })
          .waitFor();
        expect(errors).toEqual([]);
        await context.close();
      } finally {
        await browser?.close();
        server.closeAllConnections();
        if (server.listening)
          await new Promise<void>(resolve => server.close(() => resolve()));
        if (child && child.exitCode === null) {
          const exited = new Promise(resolve => child!.once("exit", resolve));
          child.kill("SIGTERM");
          const timer = setTimeout(() => child?.kill("SIGKILL"), 2000);
          await exited;
          clearTimeout(timer);
        }
      }
    }, 120_000);
  }
);
