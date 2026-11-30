import type {
  CommitmentCircuitInputs,
  ProofResult,
  ProvingArtifacts,
  WithdrawCircuitInputs,
} from "@shared/privacy/prover";
import { SNARK_SCALAR_FIELD } from "@shared/privacy/constants";
import type { ProverJob } from "./proverMessages";

type ProofWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "onmessage" | "onerror" | "onmessageerror"
>;
export const PROOF_TIMEOUT_MS = 10 * 60 * 1000;
const FAILED =
  "Proof generation failed on this device. Check the selected pool and try again. Nothing was submitted.";

function isProofResult(value: unknown, nPublic: number): value is ProofResult {
  if (!value || typeof value !== "object") return false;
  const { proof, publicSignals, raw } = value as ProofResult;
  const fields = (v: unknown, n: number) =>
    Array.isArray(v) &&
    v.length === n &&
    v.every(x => typeof x === "bigint" && x >= 0n);
  return (
    !!proof &&
    fields(proof.pA, 2) &&
    fields(proof.pC, 2) &&
    Array.isArray(proof.pB) &&
    proof.pB.length === 2 &&
    proof.pB.every(row => fields(row, 2)) &&
    fields(publicSignals, nPublic) &&
    publicSignals.every(x => x < SNARK_SCALAR_FIELD) &&
    !!raw &&
    raw.protocol === "groth16" &&
    raw.curve === "bn128"
  );
}

/** Owns transient workers for a PrivacyProvider. Creating the client starts no work. */
export function createBrowserProver(
  createWorker: () => ProofWorker = () =>
    new Worker(new URL("./prover.worker.ts", import.meta.url), {
      type: "module",
      name: "hylsia-proof",
    })
) {
  const pending = new Set<() => void>();

  function run(job: ProverJob): Promise<ProofResult> {
    return new Promise((resolve, reject) => {
      let worker: ProofWorker;
      try {
        worker = createWorker();
      } catch {
        reject(
          new Error(
            "Unable to start the local proving worker. Check your browser's worker support and try again."
          )
        );
        return;
      }
      let settled = false;
      const finish = (result?: ProofResult, error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
        pending.delete(cancel);
        if (result) resolve(result);
        else reject(error ?? new Error(FAILED));
      };
      const cancel = () =>
        finish(
          undefined,
          new Error("Local proof generation stopped before submission.")
        );
      const timer = setTimeout(
        () =>
          finish(
            undefined,
            new Error(
              "Local proof generation timed out. Nothing was submitted. Try again on a supported device."
            )
          ),
        PROOF_TIMEOUT_MS
      );
      pending.add(cancel);
      worker.onmessage = event => {
        const reply = event.data;
        if (
          reply?.ok === true &&
          isProofResult(reply.result, job.kind === "withdraw" ? 6 : 4)
        )
          finish(reply.result);
        else finish();
      };
      worker.onerror = event => {
        event.preventDefault();
        finish();
      };
      worker.onmessageerror = () => finish();
      try {
        // Transfer copies. The verified, memoized artifacts must remain usable for later proofs.
        const wasm = job.artifacts.wasm.slice();
        const zkey = job.artifacts.zkey.slice();
        worker.postMessage({ ...job, artifacts: { wasm, zkey } }, [
          wasm.buffer,
          zkey.buffer,
        ]);
      } catch {
        finish();
      }
    });
  }

  return {
    proveWithdraw: (
      inputs: WithdrawCircuitInputs,
      artifacts: ProvingArtifacts
    ) => run({ kind: "withdraw", inputs, artifacts }),
    proveCommitment: (
      inputs: CommitmentCircuitInputs,
      artifacts: ProvingArtifacts
    ) => run({ kind: "commitment", inputs, artifacts }),
    // Reusable after cleanup, including React StrictMode's development cleanup/remount cycle.
    dispose() {
      for (const cancel of [...pending]) cancel();
    },
  };
}
