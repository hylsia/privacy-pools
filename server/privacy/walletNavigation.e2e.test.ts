/** Fresh Chromium and simulated injected wallets only; every outside URL is blocked. */
import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import express from "express";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import { serveStatic } from "../_core/vite";
import { securityHeaders } from "../_core/securityHeaders";
const enabled = process.env.HYLSIA_WALLET_BROWSER_E2E === "1";
describe.skipIf(!enabled)("one EVM wallet across application pages", () => {
  it("connects once, reuses the same account through navigation/reload, handles wallet events and stays disconnected after explicit disconnect", async () => {
    const app = express();
    app.use(securityHeaders(true));
    serveStatic(app, path.resolve("dist/public"));
    const server = createServer(app);
    const browser = await chromium.launch({ headless: true });
    try {
      await new Promise<void>(resolve =>
        server.listen(0, "127.0.0.1", resolve)
      );
      const local =
        "http://127.0.0.1:" + (server.address() as { port: number }).port;
      const context = await browser.newContext();
      await context.addInitScript(() => {
        const remember = (key: string, fallback: string) =>
          localStorage.getItem("owned.wallet." + key) ?? fallback;
        const save = (key: string, value: string) =>
          localStorage.setItem("owned.wallet." + key, value);
        const record = (id: string, method: string) => {
          const calls = JSON.parse(remember("calls", "[]"));
          calls.push({ id, method });
          save("calls", JSON.stringify(calls));
        };
        const make = (id: string, flag: string) => {
          const listeners = new Map<string, Set<(...args: any[]) => void>>();
          const emit = (name: string, value: any) => {
            for (const listener of listeners.get(name) ?? []) listener(value);
          };
          const address = () =>
            remember(id + ".address", "0x" + "11".repeat(20));
          const accounts = () =>
            remember(id + ".allowed", "false") === "true" ? [address()] : [];
          const provider: any = {
            [flag]: true,
            on(name: string, listener: (...args: any[]) => void) {
              if (!listeners.has(name)) listeners.set(name, new Set());
              listeners.get(name)!.add(listener);
            },
            removeListener(name: string, listener: (...args: any[]) => void) {
              listeners.get(name)?.delete(listener);
            },
            async request({ method, params }: any) {
              record(id, method);
              if (method === "eth_chainId")
                return remember(id + ".chain", "0x1");
              if (method === "eth_accounts") return accounts();
              if (
                ["wallet_requestPermissions", "eth_requestAccounts"].includes(
                  method
                )
              ) {
                if (remember("reject", "") === id) {
                  save("reject", "");
                  throw Object.assign(new Error("Cancelled"), { code: 4001 });
                }
                save(id + ".allowed", "true");
                return method === "eth_requestAccounts"
                  ? accounts()
                  : [
                      {
                        parentCapability: "eth_accounts",
                        caveats: [
                          {
                            type: "restrictReturnedAccounts",
                            value: accounts(),
                          },
                        ],
                      },
                    ];
              }
              if (method === "wallet_revokePermissions") {
                save(id + ".allowed", "false");
                return null;
              }
              if (method === "wallet_getPermissions")
                return accounts().length
                  ? [{ parentCapability: "eth_accounts" }]
                  : [];
              if (method === "wallet_switchEthereumChain") {
                save(id + ".chain", params[0].chainId);
                emit("chainChanged", params[0].chainId);
                return null;
              }
              throw Object.assign(
                new Error("Not supported in owned wallet fixture"),
                { code: 4200 }
              );
            },
          };
          return {
            provider,
            changeAccount(next: string) {
              save(id + ".address", next);
              emit("accountsChanged", [next]);
            },
            changeChain(next: string) {
              save(id + ".chain", next);
              emit("chainChanged", next);
            },
          };
        };
        const metaMask = make("metaMask", "isMetaMask"),
          rabby = make("rabby", "isRabby");
        (window as any).ethereum = metaMask.provider;
        (window as any).ethereum.providers = [
          metaMask.provider,
          rabby.provider,
        ];
        (window as any).__ownedWallet = { metaMask, rabby };
      });
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== "https://hylsia.example") {
          await route.abort();
          return;
        }
        const response = await fetch(local + url.pathname + url.search);
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.setDefaultTimeout(15_000);
      const calls = () =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("owned.wallet.calls") ?? "[]") as {
              id: string;
              method: string;
            }[]
        );
      const prompts = async () =>
        (await calls()).filter(call =>
          ["wallet_requestPermissions", "eth_requestAccounts"].includes(
            call.method
          )
        ).length;
      const connected = () =>
        page.getByRole("button", { name: /^Wallet 0x1111/ }).waitFor();
      await page.goto("https://hylsia.example/pools/stealth");
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .waitFor();
      expect(await calls()).toEqual([]);
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .click();
      await page.getByRole("button", { name: "MetaMask", exact: true }).click();
      await connected();
      expect(await prompts()).toBe(1);
      for (const label of [
        "Funds origin",
        "My vault",
        "My notes",
        "Hylsia Stealth",
        "Monero",
        "Hylsia Stealth",
      ]) {
        await page
          .getByRole("navigation", { name: "Dashboard", exact: true })
          .getByRole("link", { name: label, exact: true })
          .click();
        if (label === "Monero")
          await page
            .getByRole("heading", {
              name: "Your Monero wallet, in your browser.",
              exact: true,
            })
            .waitFor();
        else await connected();
        expect(await prompts()).toBe(1);
      }
      for (const pathname of [
        "/pools/funds-origin",
        "/pools/vault",
        "/pools/monero",
        "/pools/stealth?stealthScope=robinhood-usdg",
      ]) {
        await page.goto("https://hylsia.example" + pathname);
        if (pathname === "/pools/monero")
          await page
            .getByRole("heading", {
              name: "Your Monero wallet, in your browser.",
              exact: true,
            })
            .waitFor();
        else await connected();
        expect(await prompts()).toBe(1);
      }
      await page.evaluate(() =>
        (window as any).__ownedWallet.metaMask.changeAccount(
          "0x" + "22".repeat(20)
        )
      );
      await page.getByRole("button", { name: /^Wallet 0x2222/ }).waitFor();
      await page.evaluate(() =>
        (window as any).__ownedWallet.metaMask.changeChain("0x1237")
      );
      await page.getByRole("button", { name: /^Wallet 0x2222/ }).click();
      await page.getByText("Robinhood Chain", { exact: true }).waitFor();
      await page
        .getByRole("button", { name: "Disconnect", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .waitFor();
      const afterDisconnect = (await calls()).length;
      await page.reload();
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .waitFor();
      expect((await calls()).slice(afterDisconnect)).toEqual([]);
      await page.evaluate(() =>
        localStorage.setItem("owned.wallet.reject", "metaMask")
      );
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .click();
      await page.getByRole("button", { name: "MetaMask", exact: true }).click();
      await page
        .getByText("Wallet request cancelled.", { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Rabby", exact: true }).click();
      await connected();
      const promptCount = await prompts();
      await page.goto("https://hylsia.example/pools/funds-origin");
      await connected();
      expect(await prompts()).toBe(promptCount);
      await page.getByRole("button", { name: /^Wallet 0x1111/ }).click();
      await page.getByText(/^Rabby(?: Wallet)?$/).waitFor();
      expect(
        (await calls()).some(call =>
          /sign|send|wallet_switch|wallet_add/.test(call.method)
        )
      ).toBe(false);
      expect(errors).toEqual([]);
      await page.screenshot({
        path: "/tmp/hylsia-shared-wallet.png",
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.getByRole("button", { name: /^Wallet 0x1111/ }).isVisible()
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
      await page.screenshot({
        path: "/tmp/hylsia-shared-wallet-mobile.png",
        fullPage: true,
      });
      await context.close();
    } finally {
      await browser.close();
      server.closeAllConnections();
      if (server.listening)
        await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }, 120_000);
});
