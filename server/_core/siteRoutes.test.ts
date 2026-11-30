import express from "express";
import { createServer } from "node:http";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { serveStatic } from "./vite";
import { securityHeaders } from "./securityHeaders";
import {
  isKnownSitePath,
  POOL_ADDRESS_SEGMENT,
  POOL_NETWORK_SEGMENT,
} from "../../shared/siteRoutes";
import { shouldIndexPath } from "../../shared/siteMetadata";
import {
  BETA_POOL_CONTRACTS,
  PUBLIC_POOL_CONTRACTS,
} from "../../shared/privacy/publicPoolContracts";
import {
  metadataForPath,
  siteSeoPlugin,
  sitemapText,
} from "../../scripts/vite/siteSeo";

const known = [
  "/",
  "/funds-origin",
  "/docs",
  "/docs/funds-origin",
  "/docs/stealth",
  "/docs/monero",
  "/pools",
  "/pools/vault",
  "/pools/stealth",
  "/pools/monero",
  "/pools/monero/local",
  "/pools/funds-origin",
  "/pools/funds-origin/create",
  "/verify-origin",
  `/pools/ethereum-mainnet/0x${"1".repeat(40)}`,
  `/pools/0x${"2".repeat(40)}`,
];
const unknown = [
  "/does-not-exist",
  "/docs/does-not-exist",
  "/pools/not-a-pool",
  "/pools/funds-origin/invalid",
  "/pools/unknown/0x" + "1".repeat(40),
  "/assets/missing.js",
];
describe("document routing and true 404 responses", () => {
  it("allows canonical routes and aliases, while unknown URLs have 404 metadata and no indexing", () => {
    for (const route of known) expect(isKnownSitePath(route), route).toBe(true);
    for (const route of unknown) {
      expect(isKnownSitePath(route), route).toBe(false);
      expect(metadataForPath(route).title).toContain("404");
      expect(shouldIndexPath(route)).toBe(false);
    }
    expect(shouldIndexPath("/funds-origin")).toBe(true);
    expect(shouldIndexPath("/pools/funds-origin")).toBe(false);
    expect(shouldIndexPath("/pools/stealth")).toBe(false);
    expect(metadataForPath("/pools/stealth").index).toBe(false);
    expect(sitemapText()).not.toContain(
      "https://www.hylsiapools.tech/pools/stealth"
    );
    expect(sitemapText()).toContain(
      "https://www.hylsiapools.tech/funds-origin</loc>"
    );
    expect(sitemapText()).not.toContain(
      "https://www.hylsiapools.tech/pools/funds-origin"
    );
  });
  it("builds useful public explainer HTML and a static 404 without app scripts", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "hylsia-seo-"));
    try {
      writeFileSync(
        path.join(directory, "index.html"),
        readFileSync("client/index.html", "utf8")
      );
      const plugin = siteSeoPlugin(process.cwd());
      await (plugin.configResolved as Function)({
        command: "build",
        root: directory,
        build: { outDir: "." },
      });
      await (plugin.closeBundle as Function)();
      const missing = readFileSync(path.join(directory, "404.html"), "utf8");
      expect(missing).toContain("Page not found");
      expect(missing).toContain('content="noindex, nofollow"');
      expect(missing).not.toContain("<script");
      expect(missing).not.toContain("$HYL contract address");
      const home = readFileSync(path.join(directory, "index.html"), "utf8");
      expect(home).toContain("$HYL contract address");
      expect(home).toContain("0xaecf9909e55f5e98b84a9a737db0238b87393e1a</a>");
      expect(home).toContain('href="https://github.com/hylsia/privacy-pools"');
      expect(home).toContain("<h2>Privacy Pool contracts</h2>");
      for (const pool of BETA_POOL_CONTRACTS) {
        expect(home).toContain(
          `href="${pool.contractUrl}">${pool.network.name} · ${pool.asset.symbol}</a>`
        );
      }
      const contracts = readFileSync(
        path.join(directory, "docs/deployment/index.html"),
        "utf8"
      );
      expect(contracts).toContain("Contract source and explorer links</h2>");
      for (const pool of PUBLIC_POOL_CONTRACTS) {
        expect(contracts).toContain(
          `href="${pool.contractUrl}">${pool.deployment.pool}</a>`
        );
      }
      expect(contracts).toContain(
        'href="https://eth.blockscout.com/address/0x02845158aef237047B741af64178494fe2757fFA?tab=contract"'
      );
      expect(contracts).toContain(
        'href="https://repo.sourcify.dev/4663/0x02845158aef237047B741af64178494fe2757fFA"'
      );
      expect(contracts).toContain(
        'href="https://github.com/hylsia/privacy-pools"'
      );
      const publicPage = readFileSync(
        path.join(directory, "funds-origin/index.html"),
        "utf8"
      );
      expect(publicPage).toContain("<h1>Funds Origin:");
      expect(publicPage).toContain("does not guarantee clean or legal funds");
      expect(publicPage).toContain('content="index, follow');
      expect(
        readFileSync(path.join(directory, "pools/stealth/index.html"), "utf8")
      ).toContain('content="noindex, nofollow"');
      expect(
        readFileSync(path.join(directory, "pools/stealth/index.html"), "utf8")
      ).toContain("<!-- hylsia:content:start --><!-- hylsia:content:end -->");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("serves unknown documents/assets/API as HTTP 404, preserving known SPA and private headers", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "hylsia-routes-"));
    const app = express();
    const server = createServer(app);
    try {
      writeFileSync(path.join(directory, "index.html"), "<title>App</title>");
      writeFileSync(
        path.join(directory, "404.html"),
        "<title>404 — Page not found</title>"
      );
      mkdirSync(path.join(directory, "funds-origin"));
      writeFileSync(
        path.join(directory, "funds-origin/index.html"),
        "<title>Funds Origin public guide</title>"
      );
      app.use(securityHeaders(true));
      serveStatic(app, directory);
      await new Promise<void>(resolve =>
        server.listen(0, "127.0.0.1", resolve)
      );
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      for (const route of unknown) {
        const response = await fetch(base + route);
        expect(response.status, route).toBe(404);
        expect(await response.text()).toContain("Page not found");
        expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      }
      for (const route of known)
        expect((await fetch(base + route)).status, route).toBe(200);
      expect(await (await fetch(base + "/funds-origin")).text()).toContain(
        "public guide"
      );
      const privatePage = await fetch(base + "/pools/funds-origin");
      expect(privatePage.headers.get("cache-control")).toBe("no-store");
      expect(privatePage.headers.get("referrer-policy")).toBe("no-referrer");
      expect(privatePage.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const stealth = await fetch(base + "/pools/stealth");
      expect(stealth.headers.get("cache-control")).toBe("no-store");
      expect(stealth.headers.get("referrer-policy")).toBe("no-referrer");
      expect(stealth.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const missingAPI = await fetch(base + "/api/missing");
      expect(missingAPI.status).toBe(404);
      expect(await missingAPI.json()).toEqual({ error: "API route not found" });
    } finally {
      if (server.listening)
        await new Promise<void>((resolve, reject) =>
          server.close(error => (error ? reject(error) : resolve()))
        );
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("has no Vercel homepage catch-all; only valid app paths rewrite to the SPA", () => {
    const hosting = JSON.parse(readFileSync("vercel.json", "utf8"));
    const spa = hosting.rewrites.filter(
      (r: { destination: string }) => r.destination === "/index.html"
    );
    expect(spa).toHaveLength(4);
    expect(spa.map((r: { source: string }) => r.source)).toContain(
      `/pools/:network(${POOL_NETWORK_SEGMENT})/:address(${POOL_ADDRESS_SEGMENT})`
    );
    expect(
      hosting.rewrites.some((r: { source: string }) =>
        r.source.includes(":path((?!assets/).*")
      )
    ).toBe(false);
    expect(hosting.rewrites).toContainEqual({
      source: "/funds-origin",
      destination: "/funds-origin/index.html",
    });
  });
});
