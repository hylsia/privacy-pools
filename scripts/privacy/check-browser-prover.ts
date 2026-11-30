/** Exercise the emitted browser worker with local fixture values. No RPC, transactions or artifact writes. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { keccak256, toBytes } from "viem";
import {
  createArtifactLoader,
  type ArtifactBinding,
  type CircuitName,
} from "../../client/src/privacy/artifacts";
import { PROTOCOL_VERSION } from "../../shared/privacy/constants";
import { computeContext, computeScope } from "../../shared/privacy/context";
import { DEPLOYMENTS } from "../../shared/privacy/deployments";
import { APPLICATION_DEPLOYMENTS } from "../../shared/privacy/applicationProfiles";
import { ERC20_DEPLOYMENTS } from "../../shared/privacy/erc20Deployments";
import {
  computeCommitment,
  computeLabel,
  computeNullifierHash,
  computePrecommitment,
  deriveNoteSecrets,
} from "../../shared/privacy/notes";
import {
  deriveNoteSecretsV2,
  computeNullifierHashV2,
} from "../../shared/privacy/v2/notes";
import { protocolRuntime } from "../../shared/privacy/runtime";
import { MerkleTree } from "../../shared/privacy/merkleTree";
import {
  V2_ETH_PROTOCOL,
  V2_ERC20_PROTOCOL,
  isV2Protocol,
} from "../../shared/privacy/protocols";
import type { ProofResult } from "../../shared/privacy/prover";
import type {
  ProverJob,
  ProverReply,
} from "../../client/src/privacy/proverMessages";

const root = path.resolve(import.meta.dirname, "../..");
const assets = path.join(root, "dist/public/assets");
const entries = fs
  .readdirSync(assets)
  .filter(file => /^prover\.worker-[\w-]+\.js$/.test(file));
assert.equal(
  entries.length,
  1,
  "Run npm run build first; exactly one emitted proving worker is required"
);
const entry = pathToFileURL(path.join(assets, entries[0])).href;
// The emitted bundle selects snarkjs's browser backend. Node supplies only the worker message transport.
const bootstrap = new URL(
  "data:text/javascript," +
    encodeURIComponent(`
  import { parentPort, workerData } from "node:worker_threads";
  globalThis.self = globalThis;
  globalThis.postMessage = reply => parentPort.postMessage(reply);
  await import(workerData.entry);
  parentPort.on("message", data => globalThis.onmessage?.({ data }));
`)
);
const verifier = (await import(
  pathToFileURL(path.join(root, "node_modules/snarkjs/build/browser.esm.js"))
    .href
)) as typeof import("snarkjs");

async function run(job: ProverJob): Promise<ProverReply> {
  const worker = new Worker(bootstrap, { workerData: { entry } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("Built proving worker timed out")),
        120_000
      );
      worker.once("error", reject);
      worker.once("exit", code =>
        reject(
          new Error(`Built proving worker exited before returning (${code})`)
        )
      );
      worker.once("message", resolve);
      const wasm = job.artifacts.wasm.slice();
      const zkey = job.artifacts.zkey.slice();
      worker.postMessage({ ...job, artifacts: { wasm, zkey } }, [
        wasm.buffer,
        zkey.buffer,
      ]);
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

const token = ERC20_DEPLOYMENTS.find(
  record => record.assetId === "usdc" && record.chainId === 1
)!;
const native = APPLICATION_DEPLOYMENTS[1];
const cases: { binding: ArtifactBinding; asset?: `0x${string}` }[] = [
  {
    binding: {
      protocol: PROTOCOL_VERSION,
      vkeySha256: DEPLOYMENTS[46630].vkeySha256,
    },
  },
  {
    binding: {
      protocol: V2_ETH_PROTOCOL,
      releaseId: native.releaseId,
      manifestSha256: native.artifactManifestSha256,
      vkeySha256: native.vkeySha256,
    },
  },
  {
    binding: {
      protocol: V2_ERC20_PROTOCOL,
      releaseId: token.releaseId,
      manifestSha256: token.artifactManifestSha256,
      vkeySha256: token.vkeySha256,
    },
    asset: token.asset,
  },
];

try {
  for (const { binding, asset } of cases) {
    const started = Date.now();
    const loader = createArtifactLoader(binding, async url => {
      assert.match(url, /^\/zk(?:-v2-(?:eth|erc20)\/[0-9a-f]{64})?\/[a-z.]+$/);
      return new Response(
        new Uint8Array(fs.readFileSync(path.join(root, "client/public", url)))
      );
    });
    const runtime = protocolRuntime(binding.protocol);
    const scope = computeScope(
      "0x1111111111111111111111111111111111111111",
      31337,
      asset
    );
    const keys = runtime.deriveMasterKeys(
      toBytes(keccak256(toBytes("hylsia-built-worker-local-test-only")))
    );
    const nonce = 123456789n;
    const v2 = isV2Protocol(binding.protocol);
    const secrets = v2
      ? deriveNoteSecretsV2(keys, scope, nonce, 0)
      : deriveNoteSecrets(keys, scope, 0, 0);
    const next = v2
      ? deriveNoteSecretsV2(keys, scope, nonce, 1)
      : deriveNoteSecrets(keys, scope, 0, 1);
    const value = 1_000_000n;
    const label = computeLabel(scope, 1n);
    const commitment = computeCommitment(
      value,
      label,
      computePrecommitment(secrets)
    );
    const nullifierHash = v2
      ? computeNullifierHashV2(secrets.nullifier, label)
      : computeNullifierHash(secrets.nullifier);
    const state = new MerkleTree();
    const asp = new MerkleTree();
    state.insert(commitment);
    asp.insert(label);
    const context = computeContext(scope, {
      recipient: "0x2222222222222222222222222222222222222222",
      relayer: "0x0000000000000000000000000000000000000000",
      fee: 0n,
      deadline: 0n,
    });
    const withdrawnValue = 400_000n;
    const jobs: { name: CircuitName; job: ProverJob; signals: bigint[] }[] = [
      {
        name: "commitment",
        job: {
          kind: "commitment",
          inputs: {
            value,
            label,
            nullifier: secrets.nullifier,
            secret: secrets.secret,
          },
          artifacts: await loader.loadArtifacts("commitment"),
        },
        signals: [commitment, nullifierHash, value, label],
      },
      {
        name: "withdraw",
        job: {
          kind: "withdraw",
          inputs: {
            withdrawnValue,
            stateRoot: state.root,
            ASPRoot: asp.root,
            context,
            label,
            existingValue: value,
            existingNullifier: secrets.nullifier,
            existingSecret: secrets.secret,
            newNullifier: next.nullifier,
            newSecret: next.secret,
            stateSiblings: state.proof(0).siblings,
            stateIndex: 0,
            ASPSiblings: asp.proof(0).siblings,
            ASPIndex: 0,
          },
          artifacts: await loader.loadArtifacts("withdraw"),
        },
        signals: [
          computeCommitment(
            value - withdrawnValue,
            label,
            computePrecommitment(next)
          ),
          nullifierHash,
          withdrawnValue,
          state.root,
          asp.root,
          context,
        ],
      },
    ];
    for (const { name, job, signals } of jobs) {
      const reply = await run(job);
      assert.equal(
        reply.ok,
        true,
        `${binding.protocol}: ${name} failed in the emitted worker`
      );
      const result = (reply as { ok: true; result: ProofResult }).result;
      assert.deepEqual(result.publicSignals, signals);
      assert.ok(
        job.artifacts.wasm.length > 0 && job.artifacts.zkey.length > 0,
        "Original artifact buffers must remain usable"
      );
      const key = await loader.loadVerificationKey(name);
      assert.equal(
        await verifier.groth16.verify(
          key,
          result.publicSignals.map(String),
          result.raw
        ),
        true
      );
      const mutated = [...result.publicSignals];
      mutated[0] += 1n;
      assert.equal(
        await verifier.groth16.verify(key, mutated.map(String), result.raw),
        false
      );
    }
    console.log(
      `${binding.protocol}: built worker generated two valid proofs and rejected public-signal mutations (${((Date.now() - started) / 1000).toFixed(1)}s)`
    );
  }
} finally {
  // The independent Node verifier's ffjavascript backend owns a reusable thread pool.
  const curve = (
    globalThis as unknown as { curve_bn128?: { terminate(): Promise<void> } }
  ).curve_bn128;
  await curve?.terminate();
}
