/* Pinned monero-ts 0.11.22 protocol adapter. Secret operations remain inside this dedicated worker. */
importScripts("./monero.worker.js");
const sdkDispatch = self.onmessage;
const nativeFetch = self.fetch.bind(self);
let node = null;
const paths = new Set([
  "json_rpc",
  "get_info",
  "get_height",
  "getblocks.bin",
  "gethashes.bin",
  "get_outs.bin",
  "get_o_indexes.bin",
  "gettransactions",
  "get_transactions",
  "sendrawtransaction",
  "send_raw_transaction",
  "is_key_image_spent",
  "get_transaction_pool",
  "get_transaction_pool_hashes.bin",
  "get_txpool_hashes.bin",
  "get_output_distribution.bin",
]);
const rpcMethods = new Set([
  "get_info",
  "get_version",
  "get_block_count",
  "getblockcount",
  "get_fee_estimate",
  "get_txpool_backlog",
  "get_output_distribution",
  "get_output_histogram",
  "get_last_block_header",
  "getlastblockheader",
  "get_block_header_by_height",
  "getblockheaderbyheight",
  "get_block_headers_range",
  "getblockheadersrange",
  "hard_fork_info",
]);
const methods = new Set([
  "createWalletFull",
  "openWalletData",
  "getAddress",
  "getNetworkType",
  "getData",
  "setRestoreHeight",
  "getRestoreHeight",
  "getHeight",
  "getBalance",
  "getUnlockedBalance",
  "createSubaddress",
  "getSubaddresses",
  "getTxs",
  "getOutputs",
  "createTxs",
  "relayTxs",
  "moneroUtilsValidateAddress",
  "setDaemonConnection",
  "isDaemonSynced",
  "isSynced",
  "sync",
  "stopSyncing",
  "addListener",
  "removeListener",
  "close",
]);
// Only the offline-regtest fixture replaces this constant in its temporary HTTP asset copy.
const OWNED_OFFLINE_REGTEST = false;
function validateNode(value) {
  const url = new URL(value);
  const local =
    ["127.0.0.1", "[::1]"].includes(url.hostname) &&
    ["127.0.0.1", "[::1]"].includes(self.location.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Choose an HTTPS Monero node");
  return url.href.replace(/\/$/, "");
}
async function nodeRequest(options) {
  if (!node) throw new Error("Approve a Monero node before network access");
  const url = new URL(options.uri);
  const base = new URL(node);
  const prefix = base.pathname.replace(/\/$/, "") + "/";
  const endpoint = url.pathname.slice(prefix.length);
  if (
    url.origin !== base.origin ||
    !url.pathname.startsWith(prefix) ||
    !paths.has(endpoint) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    options.username ||
    options.password ||
    options.proxyUri
  )
    throw new Error("Unsupported Monero node request");
  const binary = options.body instanceof Uint8Array;
  if (endpoint === "json_rpc") {
    const json = binary
      ? JSON.parse(new TextDecoder().decode(options.body))
      : typeof options.body === "string"
        ? JSON.parse(options.body)
        : options.body;
    if (!rpcMethods.has(json?.method))
      throw new Error(
        "Unsupported daemon RPC method: " + String(json?.method).slice(0, 64)
      );
  }
  const body =
    binary || typeof options.body === "string"
      ? options.body
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body);
  if (
    (typeof body === "string"
      ? new TextEncoder().encode(body).byteLength
      : (body?.byteLength ?? 0)) >
    8 * 1024 * 1024
  )
    throw new Error("Monero request exceeds the supported size");
  const response = await nativeFetch(url.href, {
    method: options.method || "POST",
    body,
    headers: {
      "Content-Type": binary ? "application/octet-stream" : "application/json",
    },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(45_000),
  });
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty Monero node response");
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 32 * 1024 * 1024)
        throw new Error("Monero node response exceeds the supported size");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return {
    statusCode: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers),
    body: binary ? bytes : new TextDecoder().decode(bytes),
  };
}
self.HttpClient.request = nodeRequest;
self.onmessage = async event => {
  const [id, method, callback, ...args] = event.data ?? [];
  const error = message =>
    self.postMessage([id, callback, { error: { message } }]);
  try {
    if (method === "hylsiaNode") {
      node = args[0] ? validateNode(args[0]) : null;
      self.postMessage([id, callback, { result: true }]);
      return;
    }
    if (!methods.has(method))
      return error("Unsupported browser wallet operation");
    if (method === "createWalletFull")
      args[0] = {
        ...args[0],
        server: undefined,
        proxyToWorker: false,
        regtest: OWNED_OFFLINE_REGTEST,
      };
    if (method === "openWalletData") {
      args[5] = undefined;
      args[6] = OWNED_OFFLINE_REGTEST;
    }
    if (method === "setDaemonConnection") {
      if (
        !node ||
        args[0]?.uri !== node ||
        args[0]?.username ||
        args[0]?.password ||
        args[0]?.proxyUri
      )
        return error("Node connection changed");
      args[1] = false;
    }
    await sdkDispatch({ data: [id, method, callback, ...args] });
  } catch {
    error(
      "Browser wallet operation failed. Check the wallet, network and node connection."
    );
  }
};
