import { proveCommitment, proveWithdraw } from "@shared/privacy/prover";
import type { ProverJob, ProverReply } from "./proverMessages";

/** Kept separate from the worker transport so the same path can be exercised with real proofs. */
export async function executeProverJob(job: ProverJob): Promise<ProverReply> {
  try {
    // A dedicated worker owns all proving memory. Avoid nested worker pools that could outlive it.
    const options = { singleThread: true };
    if (job.kind === "withdraw") {
      return {
        ok: true,
        result: await proveWithdraw(job.inputs, job.artifacts, options),
      };
    }
    if (job.kind === "commitment") {
      return {
        ok: true,
        result: await proveCommitment(job.inputs, job.artifacts, options),
      };
    }
  } catch {
    // Only the fixed failure status crosses the worker boundary.
  }
  return { ok: false };
}
