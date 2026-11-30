import express from "express";
import { createServer, request as httpRequest } from "node:http";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { WalletAreas } from "../../client/src/App";
import { ThemeProvider } from "../../client/src/contexts/ThemeContext";
import { docForPath } from "../../client/src/docs/content";
import { moneroRouter } from "./router";
import { MoneroService } from "./service";
import { metadataForPath, sitemapText } from "../../scripts/vite/siteSeo";
import { WalletRpc } from "./rpc";
import { applicationProfileHref } from "../../shared/privacy/applicationProfiles";

vi.mock("../../client/src/providers/OnchainProvider", () => ({
  OnchainProvider: () => {
    throw new Error("Monero must not mount EVM wallets");
  },
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  PrivacyProvider: () => {
    throw new Error("Monero must not mount a pool vault");
  },
}));
afterEach(() => vi.unstubAllGlobals());
describe("isolated native Monero workspace", () => {
  it("renders the real route with no network request, wallet reconnect or pool vault", () => {
    const request = vi.fn(() => {
      throw new Error("Unexpected request");
    });
    vi.stubGlobal("fetch", request);
    const html = renderToStaticMarkup(
      createElement(ThemeProvider, {
        defaultTheme: "dark",
        children: createElement(
          Router,
          { ssrPath: "/pools/monero" },
          createElement(WalletAreas)
        ),
      })
    );
    expect(html).toContain("Your Monero wallet, in your browser.");
    expect(html).toContain("Create browser wallet");
    expect(html).toContain("Restore encrypted backup");
    expect(html).not.toContain("Stealth backup password");
    expect(request).not.toHaveBeenCalled();
    expect(docForPath("/docs/monero")?.title).toContain("Native XMR");
    expect(metadataForPath("/pools/monero").index).toBe(false);
    expect(sitemapText()).not.toContain(
      "https://www.hylsiapools.tech/pools/monero"
    );
    expect(
      applicationProfileHref("/pools/monero", "ethereum-mainnet", "usdc")
    ).toBe("/pools/monero");
    expect(
      applicationProfileHref(
        "/docs/monero?asset=usdc&environment=ethereum-mainnet",
        "ethereum-mainnet",
        "usdc"
      )
    ).toBe("/docs/monero");
  });
  it("keeps the optional loopback companion separate from the browser wallet", () => {
    const html = renderToStaticMarkup(
      createElement(ThemeProvider, {
        defaultTheme: "dark",
        children: createElement(
          Router,
          { ssrPath: "/pools/monero/local" },
          createElement(WalletAreas)
        ),
      })
    );
    expect(html).toContain("Open local Monero app");
    expect(
      applicationProfileHref("/pools/monero/local", "ethereum-mainnet", "usdc")
    ).toBe("/pools/monero/local");
    expect(metadataForPath("/pools/monero/local").index).toBe(false);
  });
  it("keeps the RPC Digest nonce on one connection across real HTTP requests", async () => {
    const nonceBySocket = new WeakMap<object, string>();
    let connectionCount = 0;
    const server = createServer((req, res) => {
      if (!nonceBySocket.has(req.socket))
        nonceBySocket.set(req.socket, `nonce-${++connectionCount}`);
      const nonce = nonceBySocket.get(req.socket)!;
      let body = "";
      req.on("data", chunk => {
        body += chunk;
      });
      req.on("end", () => {
        if (!req.headers.authorization?.includes(`nonce="${nonce}"`)) {
          res.writeHead(401, {
            "WWW-Authenticate": `Digest realm="monero", nonce="${nonce}", qop="auth", algorithm=MD5`,
          });
          res.end("Authentication required");
          return;
        }
        const data = JSON.parse(body);
        res.setHeader("Content-Type", "application/json");
        res.end(
          `{"jsonrpc":"2.0","id":"${data.id}","result":{"balance":9007199254740993}}`
        );
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const rpc = new WalletRpc(
      `http://127.0.0.1:${(server.address() as { port: number }).port}/json_rpc`,
      "hylsia",
      "test-password"
    );
    try {
      expect((await rpc.call("get_balance")).balance).toBe("9007199254740993");
      expect((await rpc.call("get_balance")).balance).toBe("9007199254740993");
      expect(connectionCount).toBe(1);
    } finally {
      rpc.close();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
describe("loopback wallet API origin isolation", () => {
  async function withServer(
    work: (base: string, calls: ReturnType<typeof vi.fn>) => Promise<void>
  ) {
    const calls = vi.fn(async (method: string) => {
      if (method === "get_wallet_info")
        return {
          address: "4" + "A".repeat(94),
          network_type: "Stagenet",
          wallet_type: "Normal",
          wallet_block_height: "100",
          daemon_block_height: "100",
        };
      if (method === "validate_address")
        return { valid: true, nettype: "stagenet", openalias_address: "" };
      if (method === "get_balance")
        return {
          balance: "9007199254740993",
          unlocked_balance: "9007199254740993",
          blocks_to_unlock: "0",
        };
      throw new Error("Unexpected wallet mutation");
    });
    const service = new MoneroService(
      { call: calls },
      { read: () => null, write: () => undefined },
      "stagenet"
    );
    const app = express();
    app.use("/api/monero", moneroRouter(service));
    const server = createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      await work(base, calls);
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }
  const headers = (base: string) => ({
    Origin: base,
    "Content-Type": "application/json",
    "X-Hylsia-Monero": "1",
  });
  it("rejects foreign origins, DNS rebinding, missing consent headers, simple forms and oversized bodies before wallet access", async () => {
    await withServer(async (base, calls) => {
      const variants = [
        { ...headers(base), Origin: "https://www.hylsiapools.tech" },
        { ...headers(base), Origin: "http://evil.example" },
        { ...headers(base), Host: `evil.example:${new URL(base).port}` },
        { ...headers(base), "X-Hylsia-Monero": "" },
        { ...headers(base), "Content-Type": "text/plain" },
        { ...headers(base), "Sec-Fetch-Site": "cross-site" },
        { ...headers(base), Origin: "null" },
      ];
      for (const variant of variants) {
        // Node fetch can normalize/ignore Host; a raw HTTP request exercises actual DNS-rebinding headers.
        const status = await new Promise<number>((resolve, reject) => {
          const request = httpRequest(
            base + "/api/monero/connect",
            { method: "POST", headers: variant },
            response => {
              response.resume();
              response.once("end", () => resolve(response.statusCode!));
            }
          );
          request.once("error", reject);
          request.end("{}");
        });
        expect(status, JSON.stringify(variant)).toBe(403);
      }
      const oversized = await fetch(base + "/api/monero/connect", {
        method: "POST",
        headers: headers(base),
        body: JSON.stringify({ ignored: "x".repeat(5000) }),
      });
      expect(oversized.status).toBe(400);
      await oversized.text();
      expect(calls).not.toHaveBeenCalled();
    });
  });
  it("issues memory-only sessions on explicit connect and refuses generic RPC, unauthenticated operations and disconnected sessions", async () => {
    await withServer(async (base, calls) => {
      expect(calls).not.toHaveBeenCalled();
      const post = (route: string, body: object = {}, token?: string) =>
        fetch(base + `/api/monero/${route}`, {
          method: "POST",
          headers: {
            ...headers(base),
            ...(token ? { "X-Hylsia-Monero-Session": token } : {}),
          },
          body: JSON.stringify(body),
        });
      const noSession = await post("snapshot");
      expect(noSession.status).toBe(401);
      await noSession.text();
      expect(calls).not.toHaveBeenCalled();
      const connected = await post("connect");
      expect(connected.status).toBe(200);
      expect(connected.headers.get("cache-control")).toBe("no-store");
      expect(connected.headers.get("access-control-allow-origin")).toBeNull();
      const result = await connected.json();
      expect(result.token).toMatch(/^[a-f0-9]{64}$/);
      expect(result.snapshot.balance).toBe("9007199254740993");
      expect(JSON.stringify(result)).not.toMatch(
        /password|metadata|daemon_address|filename|private_key|seed/
      );
      const forbidden = await post("query_key", {}, result.token);
      expect(forbidden.status).toBe(404);
      await forbidden.text();
      const extraInput = await post(
        "prepare",
        { address: "4" + "A".repeat(94), amount: "1", method: "sweep_all" },
        result.token
      );
      expect(extraInput.status).toBe(400);
      await extraInput.text();
      const disconnected = await post("disconnect", {}, result.token);
      expect(disconnected.status).toBe(200);
      await disconnected.text();
      const expired = await post("snapshot", {}, result.token);
      expect(expired.status).toBe(401);
      await expired.text();
      expect(
        calls.mock.calls.every(([method]) =>
          ["get_wallet_info", "get_balance", "validate_address"].includes(
            method
          )
        )
      ).toBe(true);
    });
  });
});
