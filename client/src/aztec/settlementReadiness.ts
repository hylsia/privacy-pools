import { useCallback, useEffect, useState } from "react";
import { createTRPCClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../../server/routers";
import {
  aztecSettlementReadinessSchema,
  type AztecSettlementReadiness,
} from "@shared/aztec/settlement";

/** Independent, cookie-free client. Readiness never receives an Aztec account or Ethereum address. */
const api = createTRPCClient<AppRouter>({
  links: [
    httpLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch: (input, init) =>
        globalThis.fetch(input, {
          ...init,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        }),
    }),
  ],
});

export function useSettlementReadiness() {
  const [result, setResult] = useState<AztecSettlementReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => controller.abort(), 15_000);
    void api.aztec.settlement.readiness
      .query(undefined, { signal: controller.signal })
      .then(value => {
        const parsed = aztecSettlementReadinessSchema.parse(value);
        if (active) setResult(parsed);
      })
      .catch(() => {
        if (active) {
          setResult(null);
          setError(true);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [revision]);
  return { result, loading, error, refresh };
}
