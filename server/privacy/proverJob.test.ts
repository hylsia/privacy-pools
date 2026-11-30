import { beforeEach, describe, expect, it, vi } from "vitest";
const proofs = vi.hoisted(() => ({ withdraw: vi.fn(), commitment: vi.fn() }));
vi.mock("../../shared/privacy/prover", () => ({
  proveWithdraw: proofs.withdraw,
  proveCommitment: proofs.commitment,
}));
import { executeProverJob } from "../../client/src/privacy/proverJob";
import type { ProverJob } from "../../client/src/privacy/proverMessages";

beforeEach(() => vi.resetAllMocks());
describe("single-operation proof worker dispatch", () => {
  it.each(["withdraw", "commitment"] as const)(
    "dispatches %s through the unchanged circuit helpers without a nested worker pool",
    async kind => {
      const job = {
        kind,
        inputs: { value: 100n },
        artifacts: { wasm: new Uint8Array([1]), zkey: new Uint8Array([2]) },
      } as unknown as ProverJob;
      const mock = kind === "withdraw" ? proofs.withdraw : proofs.commitment;
      mock.mockResolvedValue({ publicSignals: [1n] });
      await expect(executeProverJob(job)).resolves.toEqual({
        ok: true,
        result: { publicSignals: [1n] },
      });
      expect(mock).toHaveBeenCalledWith(job.inputs, job.artifacts, {
        singleThread: true,
      });
      expect(
        kind === "withdraw" ? proofs.commitment : proofs.withdraw
      ).not.toHaveBeenCalled();
    }
  );
  it("does not expose witness-bearing exception messages or stacks", async () => {
    proofs.commitment.mockRejectedValue(new Error("secret witness: 12345"));
    const job = {
      kind: "commitment",
      inputs: {},
      artifacts: {},
    } as unknown as ProverJob;
    await expect(executeProverJob(job)).resolves.toEqual({ ok: false });
    await expect(
      executeProverJob({ kind: "unknown" } as unknown as ProverJob)
    ).resolves.toEqual({ ok: false });
  });
});
