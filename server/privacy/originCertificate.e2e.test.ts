/** Opt-in, owned Anvil only. Real ERC-20 pool/verifiers and final-key Groth16 proofs; no public RPC or user key. */
import { describe, it, expect, vi } from "vitest";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvilKey } from "../../scripts/privacy/anvilKeys";
import { protocolRuntime } from "../../shared/privacy/runtime";
import { V2_ERC20_PROTOCOL } from "../../shared/privacy/protocols";
import { computeContext, computeScope } from "../../shared/privacy/context";
import { buildStateTree, fetchPoolEvents } from "../../shared/privacy/indexer";
import {
  setRoot,
  formatRecipe,
  checkRoot,
} from "../../shared/privacy/screening";
import { proveWithdraw } from "../../shared/privacy/prover";

// Only this Vitest module substitutes a local record. The shipped verifier has no override/fixture URL flag.
const local = vi.hoisted(() => ({ record: {} as any }));
vi.mock("../../contracts/deployments/erc20/1-usdc.json", () => ({
  default: local.record,
}));
const rootDir = path.resolve(import.meta.dirname, "../..");
const enabled = process.env.HYLSIA_ORIGIN_LOCAL_E2E === "1";
describe.skipIf(!enabled)("certificate local real-proof E2E", () => {
  it("deposit -> published root -> partial withdrawal -> change withdrawal -> signed certificate -> verification", async () => {
    execFileSync("forge", ["build", "--root", "contracts"], {
      cwd: rootDir,
      env: { PATH: process.env.PATH },
      stdio: "pipe",
    });
    const reservation = createServer();
    await new Promise<void>((resolve, reject) => {
      reservation.once("error", reject);
      reservation.listen(0, "127.0.0.1", resolve);
    });
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>(resolve => reservation.close(() => resolve()));
    const rpc = `http://127.0.0.1:${port}`;
    const child = spawn(
      "anvil",
      [
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--chain-id",
        "1",
        "--silent",
      ],
      { stdio: "ignore", env: { PATH: process.env.PATH } }
    );
    const chain = defineChain({
      id: 1,
      name: "Owned certificate Anvil",
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [rpc] } },
    });
    const client = createPublicClient({
      chain,
      transport: http(rpc, { retryCount: 0, timeout: 3000 }),
      cacheTime: 0,
    });
    const wallet = (i: number) =>
      createWalletClient({
        chain,
        transport: http(rpc),
        account: privateKeyToAccount(anvilKey(i)),
      });
    const owner = wallet(0),
      publisher = wallet(1),
      receiver = wallet(2);
    try {
      let ready = false;
      for (let i = 0; i < 60; i++) {
        try {
          ready = (await client.getChainId()) === 1;
          if (ready) break;
        } catch {}
        await new Promise(r => setTimeout(r, 100));
      }
      expect(ready && child.exitCode === null).toBe(true);
      await client.request({ method: "anvil_nodeInfo" as any });
      const artifact = (dir: string, name: string) =>
        JSON.parse(
          fs.readFileSync(
            path.join(rootDir, "contracts/out", dir, `${name}.json`),
            "utf8"
          )
        );
      const libraries: Record<string, Address> = {};
      const deploy = async (a: any, args: any[] = []) => {
        let code = a.bytecode.object.replace(/^0x/, "");
        for (const refs of Object.values(
          a.bytecode.linkReferences ?? {}
        ) as any[])
          for (const [name, ranges] of Object.entries(refs) as any)
            for (const range of ranges) {
              const address = libraries[name];
              expect(address).toBeTruthy();
              const start = range.start * 2;
              code =
                code.slice(0, start) +
                address.slice(2).toLowerCase() +
                code.slice(start + range.length * 2);
            }
        const hash = await owner.deployContract({
          abi: a.abi,
          bytecode: ("0x" + code) as Hex,
          args,
        });
        const receipt = await client.waitForTransactionReceipt({ hash });
        expect(receipt.status).toBe("success");
        expect(receipt.contractAddress).toBeTruthy();
        return { address: receipt.contractAddress!, receipt };
      };
      for (const name of ["PoseidonT3", "PoseidonT4"])
        libraries[name] = (await deploy(artifact(`${name}.sol`, name))).address;
      const w = await deploy(
        artifact("WithdrawVerifierV2ETH.sol", "WithdrawVerifierV2ETH")
      );
      const c = await deploy(
        artifact("CommitmentVerifierV2ETH.sol", "CommitmentVerifierV2ETH")
      );
      const tokenArtifact = artifact(
        "PrivacyPoolV2ERC20.t.sol",
        "ERC20TestToken"
      );
      const token = await deploy(tokenArtifact);
      const poolArtifact = artifact(
        "PrivacyPoolV2ERC20.sol",
        "PrivacyPoolV2ERC20"
      );
      const pool = await deploy(poolArtifact, [
        token.address,
        owner.account.address,
        publisher.account.address,
        w.address,
        c.address,
        0n,
      ]);
      const scope = computeScope(pool.address, 1, token.address);
      Object.assign(local.record, {
        chainId: 1,
        protocol: V2_ERC20_PROTOCOL,
        pool: pool.address,
        asset: token.address,
        assetId: "usdc",
        assetDecimals: 6,
        aspPostman: publisher.account.address,
        owner: owner.account.address,
        deployBlock: String(pool.receipt.blockNumber),
        scope: String(scope),
        withdrawVerifier: w.address,
        runtimeCodeHash: keccak256(
          (await client.getCode({ address: pool.address }))!
        ),
        verifierCodeHash: {
          withdraw: keccak256((await client.getCode({ address: w.address }))!),
        },
      });
      const runtime = protocolRuntime(V2_ERC20_PROTOCOL),
        keys = runtime.deriveMasterKeys(runtime.generateSeed());
      const prepared = runtime.prepareDeposit(keys, scope, -1);
      const send = async (tx: Promise<Hex>) => {
        const receipt = await client.waitForTransactionReceipt({
          hash: await tx,
        });
        expect(receipt.status).toBe("success");
        return receipt;
      };
      await send(
        owner.writeContract({
          address: token.address,
          abi: tokenArtifact.abi,
          functionName: "mint",
          args: [owner.account.address, 100_000_000n],
        })
      );
      await send(
        owner.writeContract({
          address: token.address,
          abi: tokenArtifact.abi,
          functionName: "approve",
          args: [pool.address, 100_000_000n],
        })
      );
      const deposited = await send(
        owner.writeContract({
          address: pool.address,
          abi: poolArtifact.abi,
          functionName: "deposit",
          args: [100_000_000n, prepared.precommitment, prepared.recoveryNonce],
        })
      );
      const eventsAtHead = async () =>
        fetchPoolEvents(
          client,
          pool.address,
          pool.receipt.blockNumber,
          await client.getBlockNumber({ cacheTime: 0 }),
          { protocol: V2_ERC20_PROTOCOL }
        );
      let events = await eventsAtHead();
      const note = runtime.discover(keys, scope, events).notes[0];
      expect(note.value).toBe(100_000_000n);
      const snapshot = await client.getBlock({
        blockNumber: deposited.blockNumber,
      });
      const aspRoot = setRoot([note.label]),
        cid = formatRecipe({
          version: 1,
          considered: 1,
          excludedLeaves: [],
          asOfBlock: snapshot.number!,
          asOfTime: Number(snapshot.timestamp),
          delaySeconds: 0,
          confirmations: 0,
        });
      await send(
        publisher.writeContract({
          address: pool.address,
          abi: poolArtifact.abi,
          functionName: "updateASPRoot",
          args: [aspRoot, cid],
        })
      );
      const release = path.join(
        rootDir,
        "client/public/zk-v2-erc20/8827961ebd149f3bab8e00aaf23d0d33382bf21ca6a07755151ccb69c322c487"
      );
      const manifest = JSON.parse(
        fs.readFileSync(path.join(release, "manifest.json"), "utf8")
      );
      expect(
        createHash("sha256")
          .update(fs.readFileSync(path.join(release, "manifest.json")))
          .digest("hex")
      ).toBe(
        "8cbf222c80d745e50da7d63ce127ba333fc19551d40240b149274351997a78d1"
      );
      for (const file of Object.values(manifest.circuits.withdraw) as any[])
        if (file?.path)
          expect(
            createHash("sha256")
              .update(fs.readFileSync(path.join(release, file.path)))
              .digest("hex")
          ).toBe(file.sha256);
      const artifacts = {
        wasm: new Uint8Array(
          fs.readFileSync(path.join(release, "withdraw.wasm"))
        ),
        zkey: new Uint8Array(
          fs.readFileSync(path.join(release, "withdraw.zkey"))
        ),
      };
      const withdrawals: Hex[] = [];
      for (const amount of [60_000_000n, 40_000_000n]) {
        events = await eventsAtHead();
        const live = runtime
          .discover(keys, scope, events)
          .notes.find(n => !n.spent && n.value > 0n)!;
        const tree = buildStateTree(events),
          state = tree.proof(live.leafIndex),
          next = runtime.nextSecrets(keys, scope, live);
        const membership = checkRoot({ root: aspRoot, cid, events });
        expect(membership.status).toBe("verified");
        if (membership.status !== "verified")
          throw Error("Local root did not rebuild");
        const association = membership.set.proof(
          membership.set.indexOf(live.label)
        );
        const request = {
          recipient: receiver.account.address,
          relayer: zeroAddress,
          fee: 0n,
          deadline: 0n,
        };
        const proof = await proveWithdraw(
          {
            withdrawnValue: amount,
            stateRoot: tree.root,
            ASPRoot: aspRoot,
            context: computeContext(scope, request),
            label: live.label,
            existingValue: live.value,
            existingNullifier: live.nullifier,
            existingSecret: live.secret,
            newNullifier: next.nullifier,
            newSecret: next.secret,
            stateSiblings: state.siblings,
            stateIndex: state.index,
            ASPSiblings: association.siblings,
            ASPIndex: association.index,
          },
          artifacts,
          { singleThread: true }
        );
        const receipt = await send(
          owner.writeContract({
            address: pool.address,
            abi: poolArtifact.abi,
            functionName: "withdraw",
            args: [request, proof.proof, proof.publicSignals],
          })
        );
        withdrawals.push(receipt.transactionHash);
      }
      await client.request({ method: "anvil_mine" as any, params: ["0x80"] });
      expect(
        await client.readContract({
          address: token.address,
          abi: tokenArtifact.abi,
          functionName: "balanceOf",
          args: [receiver.account.address],
        })
      ).toBe(100_000_000n);
      const certificate =
        await import("../../shared/privacy/originCertificate");
      const verification =
        await import("../../shared/privacy/originVerification");
      const { originRpc } = await import("../../client/src/privacy/originRpc");
      const realFetch = globalThis.fetch;
      const requests: {
        url: string;
        body: string;
        credentials: string | undefined;
      }[] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        requests.push({
          url: String(input),
          body: String(init?.body),
          credentials: init?.credentials,
        });
        return realFetch(input, init);
      });
      const certificateReader = originRpc(rpc);
      for (const hash of withdrawals) {
        const payload = await verification.readOriginPayload(
          certificateReader,
          hash
        );
        const challenge = certificate.createOriginChallenge(
          "local-independent-verifier"
        );
        const unsigned = certificate.unsignedOriginCertificate(
          payload,
          challenge
        );
        const signed = certificate.attachOriginSignature(
          unsigned,
          await receiver.account.signTypedData(
            certificate.originTypedData(unsigned)
          )
        );
        const serialized = certificate.serializeOriginCertificate(signed);
        const steps: any[] = [];
        await expect(
          verification.verifyOriginCertificate({
            certificate: serialized,
            expectedChallenge: challenge,
            client: certificateReader,
            ledger: { consume: async () => true },
            onStep: s => steps.push(s),
          })
        ).resolves.toEqual(signed);
        expect(steps.every(s => s.status === "passed")).toBe(true);
        expect(serialized).not.toMatch(
          /nullifier|secret|commitment|"label"|recoveryNonce|stateSiblings/
        );
      }
      expect(requests.length).toBeGreaterThan(10);
      for (const request of requests) {
        expect(new URL(request.url).origin).toBe(rpc);
        expect(request.credentials).toBe("omit");
        expect(request.body).not.toMatch(
          /hylsia-funds-origin|signature|verifierId|issuedAt|expiresAt/
        );
      }
      console.log(
        "Certificate E2E passed: owned Anvil, real final-key partial/change proofs, recipient signatures, historical verification. No public RPC or user key."
      );
    } finally {
      vi.restoreAllMocks();
      child.kill("SIGTERM");
      await new Promise<void>(resolve => {
        if (child.exitCode !== null) resolve();
        else child.once("exit", () => resolve());
      });
    }
  }, 180_000);
});
