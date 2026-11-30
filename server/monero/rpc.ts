import { createHash, randomBytes } from "node:crypto";
import { Agent, request as httpRequest } from "node:http";
import { Readable } from "node:stream";
import { MONERO_UINT64_MAX } from "../../shared/monero";

const METHODS = new Set([
  "get_version",
  "get_wallet_info",
  "get_address",
  "get_height",
  "get_balance",
  "validate_address",
  "get_transfers",
  "create_address",
  "store",
  "transfer",
  "relay_tx",
  "get_transfer_by_txid",
]);
export class MoneroError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
  }
}
export class MoneroRpcFault extends MoneroError {
  constructor(readonly code: number) {
    super(
      "Wallet RPC refused the request. Check wallet sync, spendable funds and supported wallet type",
      502
    );
  }
}
export function loopbackRpcUrl(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.port ||
    Number(url.port) < 1024 ||
    url.pathname !== "/json_rpc" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new MoneroError(
      "Monero Wallet RPC must use an explicit loopback HTTP port and /json_rpc"
    );
  return url.href;
}
/** Quote integer tokens before parsing; JSON numbers must never round piconero amounts. */
export function parseMoneroJSON(text: string): any {
  if (Buffer.byteLength(text) > 2_097_152)
    throw new MoneroError("Wallet RPC response is too large", 502);
  const quoted = text.replace(
    /"(?:[^"\\]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    token => {
      if (token.startsWith('"')) return token;
      if (!/^-?(?:0|[1-9]\d*)$/.test(token))
        throw new MoneroError("Wallet RPC returned a non-integer number", 502);
      return JSON.stringify(token);
    }
  );
  try {
    return JSON.parse(quoted, (key, value) => {
      if (["__proto__", "constructor", "prototype"].includes(key))
        throw new Error();
      return value;
    });
  } catch {
    throw new MoneroError("Wallet RPC returned invalid JSON", 502);
  }
}
export function stringifyMoneroJSON(value: unknown): string {
  if (typeof value === "bigint") {
    if (value < 0n || value > MONERO_UINT64_MAX)
      throw new MoneroError("Invalid atomic XMR amount");
    return value.toString();
  }
  if (typeof value === "number" && !Number.isSafeInteger(value))
    throw new MoneroError("Unsafe RPC integer");
  if (Array.isArray(value))
    return `[${value.map(stringifyMoneroJSON).join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(value)
      .map(
        ([key, item]) => `${JSON.stringify(key)}:${stringifyMoneroJSON(item)}`
      )
      .join(",")}}`;
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new MoneroError("Invalid RPC input");
  return encoded;
}
interface Challenge {
  realm: string;
  nonce: string;
  algorithm: string;
  opaque?: string;
}
function challenge(header: string | null): Challenge {
  if (!header || header.length > 4096 || !/^Digest\s/i.test(header))
    throw new MoneroError(
      "Wallet RPC must require HTTP Digest authentication",
      502
    );
  const fields: Record<string, string> = {};
  for (const match of header
    .slice(7)
    .matchAll(/([\w-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^,\s]+))/g))
    fields[match[1].toLowerCase()] =
      match[2]?.replace(/\\(.)/g, "$1") ?? match[3];
  const algorithm = (fields.algorithm ?? "MD5").toUpperCase();
  if (
    !fields.realm ||
    !fields.nonce ||
    !["MD5", "SHA-256", "MD5-SESS", "SHA-256-SESS"].includes(algorithm) ||
    !fields.qop
      ?.split(",")
      .map(value => value.trim())
      .includes("auth")
  )
    throw new MoneroError("Unsupported Wallet RPC Digest challenge", 502);
  return {
    realm: fields.realm,
    nonce: fields.nonce,
    algorithm,
    opaque: fields.opaque,
  };
}
export function digestAuthorization(
  c: Challenge,
  username: string,
  password: string,
  count: number
): string {
  const algorithm = c.algorithm.startsWith("SHA-256") ? "sha256" : "md5";
  const hash = (text: string) =>
    createHash(algorithm).update(text).digest("hex");
  const cnonce = randomBytes(16).toString("hex"),
    nc = count.toString(16).padStart(8, "0");
  let ha1 = hash(`${username}:${c.realm}:${password}`);
  if (c.algorithm.endsWith("-SESS")) ha1 = hash(`${ha1}:${c.nonce}:${cnonce}`);
  const response = hash(
    `${ha1}:${c.nonce}:${nc}:${cnonce}:auth:${hash("POST:/json_rpc")}`
  );
  const quote = (text: string) =>
    `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return `Digest username=${quote(username)}, realm=${quote(c.realm)}, nonce=${quote(c.nonce)}, uri="/json_rpc", algorithm=${c.algorithm}, response="${response}", qop=auth, nc=${nc}, cnonce="${cnonce}"${c.opaque ? `, opaque=${quote(c.opaque)}` : ""}`;
}
async function boundedBody(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new MoneroError("Empty Wallet RPC response", 502);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 2_097_152)
        throw new MoneroError("Wallet RPC response is too large", 502);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export interface MoneroRpc {
  call(method: string, params?: Record<string, unknown>): Promise<any>;
}
function localHttpRequest(agent: Agent): typeof fetch {
  return (input, init) =>
    new Promise<Response>((resolve, reject) => {
      const operation = httpRequest(
        String(input),
        {
          method: "POST",
          agent,
          headers: Object.fromEntries(new Headers(init?.headers)),
        },
        response => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(response.headers))
            if (value !== undefined)
              headers.set(
                name,
                Array.isArray(value) ? value.join(", ") : value
              );
          resolve(
            new Response(
              Readable.toWeb(response) as ReadableStream<Uint8Array>,
              { status: response.statusCode, headers }
            )
          );
        }
      );
      const abort = () =>
        operation.destroy(new Error("Wallet RPC request timed out"));
      init?.signal?.addEventListener("abort", abort, { once: true });
      operation.once("close", () =>
        init?.signal?.removeEventListener("abort", abort)
      );
      operation.once("error", reject);
      operation.end(init?.body);
    });
}
/** Public chain status only; use a restricted daemon RPC listener on loopback. No daemon mutations. */
export class MoneroDaemonRpc implements MoneroRpc {
  private agent = new Agent({ keepAlive: true, maxSockets: 1 });
  private request: typeof fetch;
  readonly url: string;
  constructor(url: string) {
    this.url = loopbackRpcUrl(url);
    this.request = localHttpRequest(this.agent);
  }
  close() {
    this.agent.destroy();
  }
  async call(method: string): Promise<any> {
    if (method !== "get_info")
      throw new MoneroError("Only public daemon status is supported");
    try {
      const response = await this.request(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "hylsia-daemon-info",
          method: "get_info",
        }),
      });
      const data = parseMoneroJSON(await boundedBody(response));
      if (
        !response.ok ||
        data.error ||
        data.id !== "hylsia-daemon-info" ||
        !data.result
      )
        throw new Error();
      return data.result;
    } catch {
      throw new MoneroError(
        "Local Monero daemon status is unavailable. Check its configured restricted loopback RPC",
        502
      );
    }
  }
}
export class WalletRpc implements MoneroRpc {
  private authenticated: Challenge | null = null;
  private count = 0;
  private agent = new Agent({ keepAlive: true, maxSockets: 1 });
  private request: typeof fetch;
  readonly url: string;
  constructor(
    url: string,
    private username: string,
    private password: string,
    request?: typeof fetch
  ) {
    this.url = loopbackRpcUrl(url);
    if (!username || !password || /[\r\n]/.test(username + password))
      throw new MoneroError("Configure Wallet RPC Digest credentials");
    // Monero binds Digest nonces to their connection. Keep one socket and fully consume 401 bodies.
    this.request = request ?? localHttpRequest(this.agent);
  }
  close() {
    this.agent.destroy();
  }
  async call(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<any> {
    if (!METHODS.has(method))
      throw new MoneroError("Wallet RPC method is not supported");
    // Only this harmless method may discover the initial authentication challenge.
    if (!this.authenticated && method !== "get_version")
      await this.call("get_version");
    const id = randomBytes(12).toString("hex");
    const body = stringifyMoneroJSON({ jsonrpc: "2.0", id, method, params });
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = this.authenticated;
      let response: Response;
      try {
        response = await this.request(this.url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(30_000),
          headers: {
            "Content-Type": "application/json",
            ...(auth
              ? {
                  Authorization: digestAuthorization(
                    auth,
                    this.username,
                    this.password,
                    ++this.count
                  ),
                }
              : {}),
          },
          body,
        });
      } catch {
        throw new MoneroError(
          "Wallet RPC did not answer. Check its local process; do not create another transfer",
          502
        );
      }
      if (response.status === 401) {
        const next = challenge(response.headers.get("www-authenticate"));
        await boundedBody(response);
        this.authenticated = next;
        this.count = 0;
        continue; // A 401 is rejected before executing the RPC; transport errors are never retried.
      }
      if (!auth) {
        await response.body?.cancel();
        throw new MoneroError(
          "Wallet RPC must have Digest authentication enabled",
          502
        );
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new MoneroError("Wallet RPC request failed", 502);
      }
      const data = parseMoneroJSON(await boundedBody(response));
      if (
        data?.jsonrpc === "2.0" &&
        data.id === id &&
        /^-?\d{1,8}$/.test(data.error?.code ?? "")
      )
        throw new MoneroRpcFault(Number(data.error.code));
      if (
        data?.jsonrpc !== "2.0" ||
        data.id !== id ||
        !data.result ||
        data.error
      )
        throw new MoneroError(
          "Wallet RPC refused the request. Check wallet sync, spendable funds and supported wallet type",
          502
        );
      return data.result;
    }
    throw new MoneroError("Wallet RPC authentication failed", 502);
  }
}
