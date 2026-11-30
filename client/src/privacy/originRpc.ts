/** Explicit, read-only, independent RPC transport. Never imports tRPC, wallet config or the vault. */
import { createPublicClient, http } from "viem";
import { ethereumMainnet } from "@shared/privacy/chains";
import { OriginError, originAssert } from "@shared/privacy/originCertificate";
import { validateRpcUrl } from "./rpcOverride";

export const ORIGIN_DEFAULT_RPC = ethereumMainnet.rpcUrls.default.http[0];
export const ORIGIN_RPC_METHODS = [
  "eth_chainId",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getBlockByNumber",
  "eth_getCode",
  "eth_getLogs",
  "eth_call",
];
export function originRpc(url: string, signal?: AbortSignal) {
  const validated = validateRpcUrl(url);
  originAssert(validated.ok, validated.ok ? "" : validated.error);
  const target = new URL(validated.url);
  originAssert(
    !/(?:^|\.)hylsiapools\.tech$/i.test(target.hostname) &&
      !target.pathname.startsWith("/api/"),
    "Choose an independent Ethereum RPC, not a Hylsia server."
  );
  return createPublicClient({
    chain: ethereumMainnet,
    cacheTime: 0,
    batch: { multicall: false },
    transport: http(validated.url, {
      retryCount: 0,
      timeout: 20_000,
      batch: false,
      methods: { include: ORIGIN_RPC_METHODS },
      fetchOptions: {
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
      },
      fetchFn: async (input, init) => {
        const body = JSON.parse(String(init?.body));
        if (Array.isArray(body) || !ORIGIN_RPC_METHODS.includes(body.method))
          throw new OriginError(
            "failed",
            "Only public chain reads are allowed."
          );
        return globalThis.fetch(input, init);
      },
    }),
  });
}
