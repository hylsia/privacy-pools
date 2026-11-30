import { publicProcedure, router } from "../_core/trpc";
import { getCachedAztecSettlementReadiness } from "./settlement";

/** Separate from privacy.*. This module has no Hylsia pool, vault, ASP, or signer dependency. */
export const aztecRouter = router({
  settlement: router({
    readiness: publicProcedure.query(() => getCachedAztecSettlementReadiness()),
  }),
});
