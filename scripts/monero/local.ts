/** Local-only native XMR companion. Never imports the EVM server, signers or project .env. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import express from "express";
import dotenv from "dotenv";
import { FileMoneroJournal } from "../../server/monero/journal";
import { MoneroService } from "../../server/monero/service";
import {
  WalletRpc,
  MoneroDaemonRpc,
  MoneroError,
} from "../../server/monero/rpc";
import { moneroLocalHost, moneroRouter } from "../../server/monero/router";
import { securityHeaders } from "../../server/_core/securityHeaders";
import { serveStatic } from "../../server/_core/vite";
import type { MoneroNetwork } from "../../shared/monero";

export function readMoneroPassword(file: string): string {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size > 4096)
      throw new MoneroError(
        "The Wallet RPC password file must be a private regular file (0600)"
      );
    const password = fs.readFileSync(fd, "utf8").replace(/\r?\n$/, "");
    if (!password || /[\r\n]/.test(password))
      throw new MoneroError("Invalid Wallet RPC password file");
    return password;
  } finally {
    fs.closeSync(fd);
  }
}
export async function startMoneroLocal() {
  dotenv.config({ path: path.resolve(".env.monero.local"), quiet: true });
  const network = process.env.MONERO_NETWORK ?? "stagenet";
  if (!["mainnet", "stagenet", "testnet"].includes(network))
    throw new MoneroError("Choose a Monero network explicitly");
  const port = Number(process.env.MONERO_LOCAL_PORT ?? "4319");
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
    throw new MoneroError("Invalid companion port");
  const passwordFile = process.env.MONERO_WALLET_RPC_PASSWORD_FILE;
  if (!passwordFile)
    throw new MoneroError(
      "Configure MONERO_WALLET_RPC_PASSWORD_FILE in .env.monero.local; see docs/privacy-pools/monero.md"
    );
  const rpc = new WalletRpc(
    process.env.MONERO_WALLET_RPC_URL ?? "http://127.0.0.1:18083/json_rpc",
    process.env.MONERO_WALLET_RPC_USERNAME ?? "hylsia",
    readMoneroPassword(passwordFile)
  );
  const defaultDaemonPort =
    network === "mainnet" ? 18081 : network === "stagenet" ? 38081 : 28081;
  const daemon = new MoneroDaemonRpc(
    process.env.MONERO_DAEMON_RPC_URL ??
      `http://127.0.0.1:${defaultDaemonPort}/json_rpc`
  );
  if (new URL(rpc.url).port === String(port))
    throw new MoneroError("Wallet RPC and companion must have different ports");
  const directory = path.resolve(
    process.env.MONERO_DATA_DIR ?? `.secrets/monero/${network}`
  );
  const journal = new FileMoneroJournal(directory),
    release = journal.acquireLock();
  try {
    journal.read();
    const app = express(),
      server = createServer(app);
    app.disable("x-powered-by");
    app.use(moneroLocalHost);
    app.use(securityHeaders(true));
    // The native-wallet workspace has no need to reach any remote service from its browser.
    app.use((_req, res, next) => {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
      );
      res.setHeader("Cache-Control", "no-store");
      next();
    });
    app.use(
      "/api/monero",
      moneroRouter(
        new MoneroService(
          rpc,
          journal,
          network as MoneroNetwork,
          Date.now,
          daemon
        )
      )
    );
    const build = path.resolve("dist/public");
    if (!fs.existsSync(path.join(build, "pools/monero/local/index.html")))
      throw new MoneroError("Build the updated app first with npm run build");
    serveStatic(app, build);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
    const close = () =>
      server.close(() => {
        release();
        process.exit(0);
      });
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
    server.once("close", () => {
      rpc.close();
      daemon.close();
      release();
    });
    console.log(
      `Hylsia Monero (${network}): http://127.0.0.1:${port}/pools/monero/local`
    );
    return server;
  } catch (error) {
    rpc.close();
    daemon.close();
    release();
    throw error;
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startMoneroLocal().catch(error => {
    console.error(
      error instanceof MoneroError
        ? error.message
        : "Monero companion startup failed; check its private local configuration"
    );
    process.exitCode = 1;
  });
}
