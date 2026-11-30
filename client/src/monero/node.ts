import type { MoneroNetwork } from "@shared/monero";
export function moneroNodeUrl(input: string): string {
  const url = new URL(input.trim().replace(/\/json_rpc\/?$/, ""));
  const localPage =
    typeof location !== "undefined" &&
    ["127.0.0.1", "[::1]"].includes(location.hostname);
  const localNode = ["127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" &&
      !(localPage && localNode && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Enter an HTTPS Monero node URL without credentials or query parameters"
    );
  return url.href.replace(/\/$/, "");
}
export async function checkBrowserNode(input: string, network: MoneroNetwork) {
  const url = moneroNodeUrl(input);
  let result: any;
  try {
    const response = await fetch(`${url}/json_rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "hylsia-public-node-check",
        method: "get_info",
      }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error();
    const reader = response.body?.getReader();
    if (!reader) throw new Error();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.byteLength;
        if (length > 65536) throw new Error();
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const text = new TextDecoder().decode(bytes);
    result = JSON.parse(text).result;
  } catch {
    throw new Error(
      "The selected node cannot be reached from this browser. Check its HTTPS address and CORS settings"
    );
  }
  if (
    result?.nettype !== network ||
    !Number.isSafeInteger(result.height) ||
    result.height < 1
  )
    throw new Error("The node does not match the selected Monero network");
  if (
    result.synchronized !== true ||
    result.offline === true ||
    result.busy_syncing === true
  )
    throw new Error(
      "The selected Monero node is not ready. Retry after synchronization or select another node"
    );
  return { url, height: result.height as number };
}
