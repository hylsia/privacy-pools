import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createBrowserProver,
  PROOF_TIMEOUT_MS,
} from "../../client/src/privacy/prover";
import type {
  CommitmentCircuitInputs,
  ProofResult,
  ProvingArtifacts,
} from "../../shared/privacy/prover";
import type { ProverJob } from "../../client/src/privacy/proverMessages";

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  received: ProverJob | null = null;
  postMessage = vi.fn((job: ProverJob, transfer: Transferable[]) => {
    this.received = structuredClone(job, { transfer });
  });
  reply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}
const inputs: CommitmentCircuitInputs = {
  value: 100n,
  label: 7n,
  nullifier: 11n,
  secret: 13n,
};
const artifacts = (): ProvingArtifacts => ({
  wasm: new Uint8Array([1, 2]),
  zkey: new Uint8Array([3, 4]),
});
const result = (): ProofResult => ({
  proof: {
    pA: [1n, 2n],
    pB: [
      [3n, 4n],
      [5n, 6n],
    ],
    pC: [7n, 8n],
  },
  publicSignals: [1n, 2n, 100n, 7n],
  raw: {
    pi_a: ["1", "2", "1"],
    pi_b: [
      ["4", "3"],
      ["6", "5"],
      ["1", "0"],
    ],
    pi_c: ["7", "8", "1"],
    protocol: "groth16",
    curve: "bn128",
  },
});
const factory = (worker: FakeWorker) => () => worker as unknown as Worker;
afterEach(() => vi.useRealTimers());

describe("browser proving worker lifecycle", () => {
  it("transfers independent artifact copies, preserves cached bytes, and releases a successful worker", async () => {
    const worker = new FakeWorker();
    const prover = createBrowserProver(factory(worker));
    const cached = artifacts();
    const pending = prover.proveCommitment(inputs, cached);
    expect(worker.received?.inputs).toEqual(inputs);
    expect(worker.received?.artifacts).toEqual(cached);
    expect(cached.wasm.byteLength).toBe(2);
    expect(cached.zkey.byteLength).toBe(2);
    const publicResult = result();
    worker.reply({ ok: true, result: publicResult });
    await expect(pending).resolves.toEqual(publicResult);
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    prover.dispose();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it.each([
    { ok: false, error: "private witness: 12345" },
    { ok: true, result: {} },
    { ok: true, result: { ...result(), publicSignals: [1n] } },
    { ok: true, result: { ...result(), publicSignals: [1n, -1n, 3n, 4n] } },
    {
      ok: true,
      result: { ...result(), proof: { ...result().proof, pA: [1n] } },
    },
  ])(
    "refuses failed or malformed worker output without returning private exception details",
    async reply => {
      const worker = new FakeWorker();
      const pending = createBrowserProver(factory(worker)).proveCommitment(
        inputs,
        artifacts()
      );
      worker.reply(reply);
      await expect(pending).rejects.toThrow(
        /^Proof generation failed on this device/
      );
      expect(worker.terminate).toHaveBeenCalledOnce();
    }
  );

  it("terminates on worker errors and deserialization errors", async () => {
    for (const kind of ["error", "messageerror"]) {
      const worker = new FakeWorker();
      const pending = createBrowserProver(factory(worker)).proveCommitment(
        inputs,
        artifacts()
      );
      if (kind === "error") {
        const preventDefault = vi.fn();
        worker.onerror?.({
          preventDefault,
          message: "private witness",
        } as unknown as ErrorEvent);
        expect(preventDefault).toHaveBeenCalledOnce();
      } else worker.onmessageerror?.();
      await expect(pending).rejects.toThrow(/^Proof generation failed/);
      expect(worker.terminate).toHaveBeenCalledOnce();
    }
  });

  it("cleans up a failed message transfer and reports startup failure without a synchronous fallback", async () => {
    const worker = new FakeWorker();
    worker.postMessage.mockImplementation(() => {
      throw new Error("private data");
    });
    await expect(
      createBrowserProver(factory(worker)).proveCommitment(inputs, artifacts())
    ).rejects.toThrow(/^Proof generation failed/);
    expect(worker.terminate).toHaveBeenCalledOnce();
    await expect(
      createBrowserProver(() => {
        throw new Error("CSP blocked");
      }).proveCommitment(inputs, artifacts())
    ).rejects.toThrow("Unable to start the local proving worker");
  });

  it("times out a stalled worker and permits a fresh retry", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const prover = createBrowserProver(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const timedOut = expect(
      prover.proveCommitment(inputs, artifacts())
    ).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(PROOF_TIMEOUT_MS);
    await timedOut;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    const retry = prover.proveCommitment(inputs, artifacts());
    workers[1].reply({ ok: true, result: result() });
    await expect(retry).resolves.toHaveProperty("publicSignals");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disposes every outstanding job and stays reusable after a development cleanup/remount", async () => {
    const workers: FakeWorker[] = [];
    const prover = createBrowserProver(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const first = expect(
      prover.proveCommitment(inputs, artifacts())
    ).rejects.toThrow("stopped before submission");
    const second = expect(
      prover.proveCommitment(inputs, artifacts())
    ).rejects.toThrow("stopped before submission");
    prover.dispose();
    await Promise.all([first, second]);
    expect(
      workers
        .slice(0, 2)
        .every(worker => worker.terminate.mock.calls.length === 1)
    ).toBe(true);
    const retry = prover.proveCommitment(inputs, artifacts());
    workers[2].reply({ ok: true, result: result() });
    await expect(retry).resolves.toEqual(result());
  });
});
