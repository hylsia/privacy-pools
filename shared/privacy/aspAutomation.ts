import { z } from "zod";

/** Public operations telemetry only. It never authorizes a root or a withdrawal. */
export const aspWorkerStatusSchema = z
  .object({
    version: z.literal(1),
    chainId: z.literal(1),
    pool: z.string().regex(/^0x[\da-fA-F]{40}$/),
    publisher: z.string().regex(/^0x[\da-fA-F]{40}$/),
    intervalSeconds: z.number().int().min(10).max(3600),
    checkedAt: z.number().int().nonnegative(),
    outcome: z.enum([
      "starting",
      "idle",
      "posted",
      "waiting",
      "unfunded",
      "policy_error",
      "failed",
      "stopped",
    ]),
    lastSubmittedAt: z.number().int().nonnegative().nullable(),
    txHash: z
      .string()
      .regex(/^0x[\da-fA-F]{64}$/)
      .nullable(),
  })
  .strict();
export type ASPWorkerStatus = z.infer<typeof aspWorkerStatusSchema>;
export type ASPAutomation =
  | { state: "unavailable" }
  | { state: "stale" }
  | { state: "verified"; worker: ASPWorkerStatus };

export function workerIsFresh(
  worker: ASPWorkerStatus | undefined,
  now = Date.now()
): boolean {
  if (!worker || !aspWorkerStatusSchema.safeParse(worker).success) return false;
  const age = now - worker.checkedAt;
  return (
    worker.checkedAt > 0 &&
    age >= 0 &&
    age <= Math.max(120_000, worker.intervalSeconds * 3000)
  );
}
export function workerIsHealthy(
  worker: ASPWorkerStatus | undefined,
  now = Date.now()
): boolean {
  return (
    !!worker &&
    workerIsFresh(worker, now) &&
    ["idle", "posted", "waiting"].includes(worker.outcome)
  );
}
