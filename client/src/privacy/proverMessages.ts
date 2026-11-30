import type {
  CommitmentCircuitInputs,
  ProofResult,
  ProvingArtifacts,
  WithdrawCircuitInputs,
} from "@shared/privacy/prover";

/** One operation per worker; no master seed or vault state is passed to this interface. */
export type ProverJob =
  | {
      kind: "withdraw";
      inputs: WithdrawCircuitInputs;
      artifacts: ProvingArtifacts;
    }
  | {
      kind: "commitment";
      inputs: CommitmentCircuitInputs;
      artifacts: ProvingArtifacts;
    };

// Library exceptions can include witness details. Never return their text or stack to the UI.
export type ProverReply = { ok: true; result: ProofResult } | { ok: false };
