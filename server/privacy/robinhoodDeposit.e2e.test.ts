/** Real final-key proofs on a fresh owned Anvil, chain 4663. No public RPC or mainnet signer. */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  getContractAddress,
  decodeFunctionData,
  http,
  keccak256,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvilKey } from "../../scripts/privacy/anvilKeys";
import record from "../../contracts/deployments/erc20/4663-usdg.json";
import { getPrivacyChain } from "../../shared/privacy/chains";
import { networkById } from "../../shared/privacy/networks";
import {
  ROBINHOOD_BETA_DEPOSIT_POLICY as policy,
  readBetaDepositCapacity,
} from "../../shared/privacy/depositLimits";
import { requireApplicationDeposit } from "../../shared/privacy/applicationPolicy";
import { V2_ERC20_PROTOCOL } from "../../shared/privacy/protocols";
import { protocolRuntime } from "../../shared/privacy/runtime";
import { computeContext, computeScope } from "../../shared/privacy/context";
import { fetchPoolEvents, buildStateTree } from "../../shared/privacy/indexer";
import { checkRoot, screenDeposits } from "../../shared/privacy/screening";
import { proveWithdraw } from "../../shared/privacy/prover";
import { checkDepositLimits } from "../../client/src/privacy/depositLimits";
import { approvePoolToken } from "../../client/src/privacy/token";
import {
  deriveStealthKeys,
  generateStealthDestination,
  stealthPaymentPacket,
  STEALTH_ANNOUNCER,
} from "../../shared/privacy/stealth";
import {
  checkedStealthChain,
  prepareStealthAnnouncement,
  scanStealthAnnouncements,
  verifyStealthPayment,
} from "../../client/src/privacy/stealthChain";
import token from "./fixtures/usdg-beta.json";
import announcer from "./fixtures/stealth-announcer.json";

import { ACTIVITY_KEY_INFO, ACTIVITY_KEY_SALT, LOG_FORMAT, seal, logAad } from "../../client/src/privacy/activityStore";
import { LEGACY_RELOAD_ERROR } from "../../client/src/privacy/withdrawalRecovery";

const enabled = process.env.HYLSIA_ROBINHOOD_DEPOSIT_E2E === "1";
describe.skipIf(!enabled)(
  "Robinhood USDG deposit to Stealth acceptance",
  () => {
    it("approves a scoped beta deposit, screens after one hour, publishes and proves a withdrawal, then discovers the USDG payment", async () => {
      const release = path.resolve(
        "releases/robinhood-mainnet-usdg-v2-2026-11-23"
      );
      expect(
        createHash("sha256")
          .update(fs.readFileSync("server/privacy/fixtures/usdg-beta.sol"))
          .digest("hex")
      ).toBe(token.sourceSha256);
      const chain = getPrivacyChain(4663);
      const portServer = net.createServer();
      await new Promise<void>(resolve =>
        portServer.listen(0, "127.0.0.1", resolve)
      );
      const port = (portServer.address() as net.AddressInfo).port;
      await new Promise<void>(resolve => portServer.close(() => resolve()));
      const rpc = "http://127.0.0.1:" + port;
      const transport = http(rpc, { retryCount: 0, timeout: 5000 });
      const client = createPublicClient({ chain, transport });
      const test = createTestClient({ mode: "anvil", chain, transport });
      let child: ChildProcess | undefined;
      const originalFetch = globalThis.fetch;
      const outside: string[] = [],
        ownedOrigins = new Set([rpc]);
      vi.stubGlobal("fetch", ((input: any, init: any) => {
        const url = new URL(
          typeof input === "string" || input instanceof URL
            ? String(input)
            : input.url
        );
        if (!ownedOrigins.has(url.origin)) {
          outside.push(url.origin);
          throw new Error("No external network in owned acceptance");
        }
        return originalFetch(input, init);
      }) as typeof fetch);
      try {
        child = spawn(
          "anvil",
          [
            "--host",
            "127.0.0.1",
            "--port",
            String(port),
            "--chain-id",
            "4663",
            "--silent",
          ],
          { stdio: "ignore" }
        );
        let launchError = false;
        child.on("error", () => {
          launchError = true;
        });
        for (let i = 0; ; i++) {
          if (launchError || child.exitCode !== null || i > 80)
            throw new Error("Owned Anvil unavailable");
          try {
            await client.getChainId();
            break;
          } catch {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }
        const deployer = record.deployer as Address;
        await test.setBalance({ address: deployer, value: 10n ** 20n });
        await test.impersonateAccount({ address: deployer });
        const publisher = createWalletClient({
          account: deployer,
          chain,
          transport,
        });
        const payer = createWalletClient({
          account: privateKeyToAccount(anvilKey(3)),
          chain,
          transport,
        });
        const other = createWalletClient({
          account: privateKeyToAccount(anvilKey(4)),
          chain,
          transport,
        });
        const libraries: Record<string, Address> = {};
        const artifact = (name: string) =>
          JSON.parse(
            fs.readFileSync(
              path.join(release, "solidity/out", name + ".sol", name + ".json"),
              "utf8"
            )
          );
        // Reproduce CREATE addresses using the public deployer's nonce on this owned chain only.
        const deploy = async (
          name: string,
          target: Address,
          args: any[] = []
        ) => {
          const a = artifact(name);
          let bytecode = a.bytecode.object.replace(/^0x/, "");
          for (const refs of Object.values(
            a.bytecode.linkReferences ?? {}
          ) as any[])
            for (const [library, ranges] of Object.entries(refs) as any)
              for (const range of ranges) {
                const address = libraries[library];
                expect(address).toBeTruthy();
                bytecode =
                  bytecode.slice(0, range.start * 2) +
                  address.slice(2).toLowerCase() +
                  bytecode.slice((range.start + range.length) * 2);
              }
          let nonce = -1;
          for (let i = 0; i < 100; i++)
            if (
              getContractAddress({
                from: deployer,
                nonce: BigInt(i),
              }).toLowerCase() === target.toLowerCase()
            ) {
              nonce = i;
              break;
            }
          expect(nonce).toBeGreaterThanOrEqual(0);
          await test.setNonce({ address: deployer, nonce });
          const hash = await publisher.deployContract({
            abi: a.abi,
            bytecode: ("0x" + bytecode) as Hex,
            args,
          });
          const receipt = await client.waitForTransactionReceipt({ hash });
          expect(receipt.status).toBe("success");
          expect(receipt.contractAddress?.toLowerCase()).toBe(
            target.toLowerCase()
          );
          return receipt;
        };
        for (const library of record.libraries) {
          const a = artifact(library.name);
          const runtime = a.deployedBytecode.object.replace(
            /^0x73[0]{40}/,
            "0x73" + library.address.slice(2).toLowerCase()
          );
          await test.setCode({
            address: library.address as Address,
            bytecode: runtime as Hex,
          });
          libraries[library.name] = library.address as Address;
        }
        for (const [name, address] of [
          ["WithdrawVerifierV2ETH", record.withdrawVerifier],
          ["CommitmentVerifierV2ETH", record.commitmentVerifier],
        ])
          await test.setCode({
            address: address as Address,
            bytecode: JSON.parse(
              fs.readFileSync(
                path.resolve(
                  "releases/robinhood-mainnet-eth-v2-2026-11-22-single-operator/solidity/out",
                  name + ".sol",
                  name + ".json"
                ),
                "utf8"
              )
            ).deployedBytecode.object as Hex,
          });
        expect(
          keccak256(
            (await client.getCode({
              address: record.withdrawVerifier as Address,
            }))!
          )
        ).toBe(record.verifierCodeHash.withdraw);
        await test.setCode({
          address: policy.asset,
          bytecode: token.runtime as Hex,
        });
        await test.setCode({
          address: STEALTH_ANNOUNCER,
          bytecode: announcer.runtime as Hex,
        });
        const deployed = await deploy("PrivacyPoolV2ERC20", policy.pool, [
          policy.asset,
          record.owner,
          record.aspPostman,
          record.withdrawVerifier,
          record.commitmentVerifier,
          0n,
        ]);
        expect(
          keccak256((await client.getCode({ address: policy.pool }))!)
        ).toBe(record.runtimeCodeHash);
        const scope = computeScope(policy.pool, 4663, policy.asset);
        expect(scope.toString()).toBe(record.scope);
        const ref = {
          ...policy,
          protocol: V2_ERC20_PROTOCOL,
          scope,
          network: networkById(4663)!,
          key: "4663:" + policy.pool.toLowerCase(),
        } as any;
        requireApplicationDeposit(ref);
        // No .env, user key or external endpoint may influence this API read.
        for (const key of Object.keys(process.env))
          if (key.startsWith("PRIVACY_")) vi.stubEnv(key, "");
        vi.stubEnv("PRIVACY_ENABLE_MAINNET_APP", "true");
        vi.stubEnv("PRIVACY_CHAIN_IDS", "4663");
        vi.stubEnv("PRIVACY_RPC_URL_4663", rpc);
        vi.stubEnv("PRIVACY_RPC_URL_1", rpc);
        const { resetPrivacyConfig } = await import("./config");
        const { resetClients } = await import("./chain");
        resetPrivacyConfig();
        resetClients();
        await publisher.writeContract({
          address: policy.asset,
          abi: parseAbi(["function mint(address,uint256)"]),
          functionName: "mint",
          args: [payer.account.address, 50_000_000n],
        });
        const browserBackup = await verifyDepositBrowser({
          rpc,
          ownedOrigins,
          payer,
          offset: BigInt(record.deployBlock) - deployed.blockNumber,
        });
        vi.stubEnv("PRIVACY_RPC_URL_4663", rpc);
        vi.stubEnv("PRIVACY_RPC_URL_1", rpc);
        resetPrivacyConfig();
        resetClients();
        const { getDepositCapacities } = await import("./depositLimits");
        const { selectBetaCapacity } =
          await import("../../shared/privacy/depositLimits");
        const api = await getDepositCapacities();
        const capacity = selectBetaCapacity(api, ref)!;
        expect(capacity.chainId).toBe(4663);
        expect(capacity.maxAllowedDepositBaseUnits).toBe("100000000");
        const runtime = protocolRuntime(V2_ERC20_PROTOCOL);
        const seed = runtime.generateSeed();
        const saved = await runtime.encryptSeed(
          seed,
          "owned USDG deposit backup password"
        );
        const restored = await runtime.decryptSeed(
          runtime.parseBackup(JSON.stringify(saved)),
          "owned USDG deposit backup password"
        );
        const keys = runtime.deriveMasterKeys(restored);
        const send = async (request: Promise<Hex>) => {
          const receipt = await client.waitForTransactionReceipt({
            hash: await request,
          });
          expect(receipt.status).toBe("success");
          return receipt;
        };
        const amount = 50_000_000n;
        const comparison = {
          data: capacity,
          failed: false,
          fetchedAt: Date.now(),
        };
        await expect(
          checkDepositLimits({ ref, amount: 100_000_001n, client, comparison })
        ).rejects.toThrow("100 USDG");
        const tokenAbi = parseAbi(["function mint(address,uint256)"]);
        for (const wallet of [payer, other]) {
          await send(
            wallet.writeContract({
              address: policy.asset,
              abi: tokenAbi,
              functionName: "mint",
              args: [wallet.account.address, amount],
            })
          );
          await checkDepositLimits({ ref, amount, client, comparison });
          await approvePoolToken({
            ref,
            amount,
            client,
            wallet,
            progress: () => {},
          });
          expect(
            await client.readContract({
              address: policy.asset,
              abi: erc20Abi,
              functionName: "allowance",
              args: [wallet.account.address, policy.pool],
            })
          ).toBe(amount);
          const noteKeys =
            wallet === payer
              ? keys
              : runtime.deriveMasterKeys(runtime.generateSeed());
          const prepared = runtime.prepareDeposit(noteKeys, scope, -1);
          await checkDepositLimits({ ref, amount, client, comparison });
          await send(
            wallet.writeContract({
              address: policy.pool,
              abi: runtime.abi,
              functionName: "deposit",
              args: [amount, prepared.precommitment, prepared.recoveryNonce!],
            })
          );
        }
        expect(
          (await readBetaDepositCapacity(client, policy)).balanceBaseUnits
        ).toBe("150000000");
        const readEvents = async () =>
          fetchPoolEvents(
            client,
            policy.pool,
            deployed.blockNumber,
            await client.getBlockNumber({ cacheTime: 0 }),
            { protocol: V2_ERC20_PROTOCOL, chunkSize: 10_000_000n }
          );
        const events = await readEvents();
        const times = new Map<bigint, number>();
        for (const event of events)
          times.set(
            event.blockNumber,
            Number(
              (await client.getBlock({ blockNumber: event.blockNumber }))
                .timestamp
            )
          );
        const screen = async () => {
          const head = await client.getBlock();
          return screenDeposits({
            deposits: events,
            head: { block: head.number!, time: Number(head.timestamp) },
            confirmations: 1,
            delaySeconds: 3600,
            blockTime: block => times.get(block),
            exclude: () => null,
            previousConsidered: 0,
          });
        };
        expect((await screen()).memberCount).toBe(0);
        await test.increaseTime({ seconds: 3601 });
        await test.mine({ blocks: 2 });
        const screened = await screen();
        expect(screened.memberCount).toBe(3);
        // The exact user recovery path: depositor -> choose publisher -> wallet approval -> mined root.
        await verifyDepositBrowser({
          rpc,
          ownedOrigins,
          payer,
          publisher,
          expectedRoot: screened.root,
          backupText: browserBackup,
          offset: BigInt(record.deployBlock) - deployed.blockNumber,
        });
        vi.stubEnv("PRIVACY_RPC_URL_4663", rpc);
        vi.stubEnv("PRIVACY_RPC_URL_1", rpc);
        resetPrivacyConfig();
        resetClients();
        const liveEvents = await readEvents();
        const published = liveEvents.find(
          event => event.kind === "asproot" && event.root === screened.root
        );
        if (!published || published.kind !== "asproot")
          throw new Error("Browser publication was not mined");
        const membership = checkRoot({
          root: screened.root,
          cid: published.cid,
          events: liveEvents,
        });
        expect(membership.status).toBe("verified");
        if (membership.status !== "verified")
          throw new Error("Owned membership did not verify");
        const note = runtime
          .discover(keys, scope, liveEvents)
          .notes.find(note => !note.spent && note.value > 0n)!;
        const stealthKeys = deriveStealthKeys(new Uint8Array(32).fill(9));
        const destination = generateStealthDestination(stealthKeys.metaAddress);
        const withdrawal = {
          recipient: destination.address,
          relayer: zeroAddress,
          fee: 0n,
          deadline: 0n,
        };
        const state = buildStateTree(liveEvents),
          statePath = state.proof(note.leafIndex);
        const association = membership.set.proof(
          membership.set.indexOf(note.label)
        );
        const next = runtime.nextSecrets(keys, scope, note);
        const directory = path.join(release, "artifacts");
        const manifestBytes = fs.readFileSync(
          path.join(directory, "manifest.json")
        );
        expect(createHash("sha256").update(manifestBytes).digest("hex")).toBe(
          record.artifactManifestSha256
        );
        const manifest = JSON.parse(manifestBytes.toString());
        for (const file of Object.values(manifest.circuits.withdraw) as any[])
          if (file?.path)
            expect(
              createHash("sha256")
                .update(fs.readFileSync(path.join(directory, file.path)))
                .digest("hex")
            ).toBe(file.sha256);
        const proof = await proveWithdraw(
          {
            withdrawnValue: amount,
            stateRoot: state.root,
            ASPRoot: screened.root,
            context: computeContext(scope, withdrawal),
            label: note.label,
            existingValue: note.value,
            existingNullifier: note.nullifier,
            existingSecret: note.secret,
            newNullifier: next.nullifier,
            newSecret: next.secret,
            stateSiblings: statePath.siblings,
            stateIndex: statePath.index,
            ASPSiblings: association.siblings,
            ASPIndex: association.index,
          },
          {
            wasm: new Uint8Array(
              fs.readFileSync(path.join(directory, "withdraw.wasm"))
            ),
            zkey: new Uint8Array(
              fs.readFileSync(path.join(directory, "withdraw.zkey"))
            ),
          },
          { singleThread: true }
        );
        // Persist the marker before submitting, then deliberately omit the returned hash from browser storage.
        // This reproduces a reload/lost HTTP response after a real final-key withdrawal was broadcast.
        // The Node harness runs in the v1 test profile; derive the fixture key for the browser's ERC-20 v2 profile.
        const activityBase = await crypto.subtle.importKey("raw", seed as BufferSource, "HKDF", false, ["deriveKey"]);
        const recoveryKey = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256",
          salt: new TextEncoder().encode(ACTIVITY_KEY_SALT),
          info: new TextEncoder().encode(`${ACTIVITY_KEY_INFO}:${V2_ERC20_PROTOCOL}`) },
          activityBase, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        const fingerprint = runtime.seedFingerprint(seed).toString();
        const createdAt = Date.now();
        const interrupted = { id: "owned-reload-withdrawal", kind: "withdraw", status: "pending", via: "self",
          chainId: 4663, pool: policy.pool, recipient: destination.address, amountWei: amount, feeWei: 0n,
          createdAt, updatedAt: createdAt, withdrawalPhase: "submitting",
          withdrawalRecovery: { version: 1, noteCommitment: note.commitment, nullifierHash: note.nullifierHash,
            newCommitment: proof.publicSignals[0], relayer: zeroAddress, deadline: 0n,
            afterBlock: (await client.getBlockNumber({ cacheTime: 0 })) + BigInt(record.deployBlock) - deployed.blockNumber } };
        const encryptedActivity = await seal(recoveryKey, LOG_FORMAT, logAad(fingerprint), [interrupted,
          { ...interrupted, id: "owned-legacy-reload", amountWei: 4_000_000n, status: "failed",
            withdrawalPhase: undefined, withdrawalRecovery: undefined, error: LEGACY_RELOAD_ERROR },
          { ...interrupted, id: "owned-preparation-reload", amountWei: 1_000_000n,
            withdrawalPhase: "preparing", withdrawalRecovery: undefined }]);
        const withdrawalReceipt = await send(
          payer.writeContract({
            address: policy.pool,
            abi: runtime.abi,
            functionName: "withdraw",
            args: [withdrawal, proof.proof, proof.publicSignals],
          })
        );
        expect(
          await client.readContract({
            address: policy.asset,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [destination.address],
          })
        ).toBe(amount);
        await verifyDepositBrowser({ rpc, ownedOrigins, payer,
          offset: BigInt(record.deployBlock) - deployed.blockNumber,
          recover: { backupText: JSON.stringify(saved), password: "owned USDG deposit backup password",
            encryptedActivity, expectedHash: withdrawalReceipt.transactionHash } });
        const packet = stealthPaymentPacket(
          destination,
          withdrawalReceipt.transactionHash,
          "robinhood-usdg"
        );
        await test.mine({ blocks: 128 });
        expect(
          (
            await verifyStealthPayment(
              client,
              packet,
              (await checkedStealthChain(client)).number
            )
          ).amount
        ).toBe(amount);
        const announcement = await prepareStealthAnnouncement(client, packet);
        await send(
          payer.writeContract({
            address: announcement.address,
            abi: announcement.abi,
            functionName: announcement.functionName,
            args: announcement.args,
          })
        );
        await test.mine({ blocks: 128 });
        const found: any[] = [];
        const scan = await scanStealthAnnouncements({
          client,
          keys: stealthKeys,
          fromBlock: deployed.blockNumber,
          assertCurrent: () => {},
          onProgress: async progress => {
            found.push(...progress.payments);
          },
        });
        expect(scan?.complete).toBe(true);
        expect(found).toEqual([packet]);
        expect(
          runtime
            .discover(keys, scope, await readEvents())
            .notes.filter(note => !note.spent && note.value > 0n)
        ).toEqual([]);
        expect(outside).toEqual([]);
      } finally {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        if (child && child.exitCode === null) {
          const exited = new Promise<void>(resolve =>
            child!.once("exit", () => resolve())
          );
          child.kill("SIGTERM");
          const timer = setTimeout(() => child?.kill("SIGKILL"), 2000);
          await exited;
          clearTimeout(timer);
        }
      }
    }, 120_000);
  }
);

/** Production UI against owned contracts only: deposit, then a separate publisher account and real root transaction. */
async function verifyDepositBrowser({
  rpc,
  ownedOrigins,
  payer,
  offset,
  publisher,
  expectedRoot,
  backupText,
  recover,
}: any) {
  const { default: express } = await import("express");
  const { createServer } = await import("node:http");
  const { createExpressMiddleware } =
    await import("@trpc/server/adapters/express");
  const { appRouter } = await import("../routers");
  const { poolAssetMiddleware } = await import("./assetContext");
  const { serveStatic } = await import("../_core/vite");
  const { securityHeaders } = await import("../_core/securityHeaders");
  const { chromium } = await import("playwright");
  const { resetPrivacyConfig } = await import("./config");
  const { resetClients } = await import("./chain");
  const { resetASPCache } = await import("./asp");
  const { resetPoolCaches } = await import("./pools");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  // Offset only block-number RPC fields to place the owned deployment at the pinned public deploy block.
  const down = (value: any) =>
    typeof value === "string" &&
    /^0x[0-9a-f]+$/i.test(value) &&
    BigInt(value) >= offset
      ? "0x" + (BigInt(value) - offset).toString(16)
      : value;
  const up = (value: string) => "0x" + (BigInt(value) + offset).toString(16);
  app.post("/owned-rpc", async (req, res) => {
    try {
      const inputs = Array.isArray(req.body) ? req.body : [req.body];
      const results = await Promise.all(
        inputs.map(async (q: any) => {
          if (/send|sign|personal_|wallet_/i.test(q.method))
            throw new Error("Read-only browser smoke");
          const params = structuredClone(q.params ?? []);
          if (q.method === "eth_getLogs")
            for (const key of ["fromBlock", "toBlock"])
              params[0][key] = down(params[0][key]);
          else if (q.method === "eth_getBlockByNumber")
            params[0] = down(params[0]);
          else if (
            [
              "eth_call",
              "eth_getBalance",
              "eth_getCode",
              "eth_getTransactionCount",
            ].includes(q.method) &&
            params.length > 1
          )
            params[1] = down(params[1]);
          const response = await fetch(rpc, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...q, params }),
          });
          const data = await response.json();
          if (data.result) {
            if (q.method === "eth_blockNumber") data.result = up(data.result);
            else if (
              ["eth_getBlockByNumber", "eth_getBlockByHash"].includes(q.method)
            )
              data.result.number = up(data.result.number);
            else if (q.method === "eth_getLogs")
              data.result = data.result.map((log: any) => ({
                ...log,
                blockNumber: up(log.blockNumber),
              }));
            else if (
              [
                "eth_getTransactionReceipt",
                "eth_getTransactionByHash",
              ].includes(q.method) &&
              data.result.blockNumber
            ) {
              data.result.blockNumber = up(data.result.blockNumber);
              if (data.result.logs)
                data.result.logs = data.result.logs.map((log: any) => ({
                  ...log,
                  blockNumber: up(log.blockNumber),
                }));
            }
          }
          return data;
        })
      );
      res.json(Array.isArray(req.body) ? results : results[0]);
    } catch {
      res.status(500).json({ error: "Owned RPC fixture failed" });
    }
  });
  app.use(securityHeaders(true));
  app.use(poolAssetMiddleware);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext: ({ req, res }) => ({ req, res, user: null }),
    })
  );
  serveStatic(app, path.resolve("dist/public"));
  const server = createServer(app);
  const browser = await chromium.launch({ headless: true });
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin =
      "http://127.0.0.1:" + (server.address() as net.AddressInfo).port;
    ownedOrigins.add(origin);
    vi.stubEnv("PRIVACY_RPC_URL_4663", origin + "/owned-rpc");
    vi.stubEnv("PRIVACY_RPC_URL_1", origin + "/owned-rpc");
    resetPrivacyConfig();
    resetClients();
    resetASPCache();
    resetPoolCaches();
    const context = await browser.newContext({ acceptDownloads: true });
    const { abi: poolAbi } = protocolRuntime(V2_ERC20_PROTOCOL);
    const publicClient = createPublicClient({
      chain: getPrivacyChain(4663),
      transport: http(rpc),
    });
    let approvals = 0,
      deposits = 0,
      publications = 0;
    await context.exposeFunction("ownedWalletRequest", async (request: any) => {
      if (request.method === "eth_sendTransaction") {
        const tx = request.params[0];
        expect(BigInt(tx.value ?? "0x0")).toBe(0n);
        if (publisher) {
          expect(tx.from.toLowerCase()).toBe(
            publisher.account.address.toLowerCase()
          );
          expect(tx.to.toLowerCase()).toBe(policy.pool.toLowerCase());
          const decoded = decodeFunctionData({ abi: poolAbi, data: tx.data });
          expect(decoded.functionName).toBe("updateASPRoot");
          expect(decoded.args![0]).toBe(expectedRoot);
          publications++;
          return publisher.sendTransaction({
            to: tx.to,
            data: tx.data,
            value: 0n,
          });
        }
        expect(tx.from.toLowerCase()).toBe(payer.account.address.toLowerCase());
        if (tx.to.toLowerCase() === policy.asset.toLowerCase()) {
          const decoded = decodeFunctionData({ abi: erc20Abi, data: tx.data });
          expect(decoded.functionName).toBe("approve");
          expect(decoded.args).toEqual([policy.pool, 50_000_000n]);
          approvals++;
        } else {
          expect(tx.to.toLowerCase()).toBe(policy.pool.toLowerCase());
          const decoded = decodeFunctionData({ abi: poolAbi, data: tx.data });
          expect(decoded.functionName).toBe("deposit");
          expect(decoded.args![0]).toBe(50_000_000n);
          deposits++;
        }
        return payer.sendTransaction({ to: tx.to, data: tx.data, value: 0n });
      }
      if (!/^eth_(?:get|call|estimateGas)/.test(request.method))
        throw new Error("Unexpected owned wallet request");
      return publicClient.request(request);
    });
    await context.addInitScript(
      ({ address, publisherAddress }: any) => {
        let selected = address,
          permissions = 0;
        const listeners = new Map();
        (window as any).ethereum = {
          isMetaMask: true,
          on: (event: string, callback: any) => listeners.set(event, callback),
          removeListener: (event: string) => listeners.delete(event),
          request: async ({ method, params }: any) => {
            if (method === "eth_accounts" || method === "eth_requestAccounts")
              return [selected];
            if (method === "eth_chainId") return "0x1237";
            if (method === "wallet_requestPermissions") {
              permissions++;
              // Account selection deliberately omits accountsChanged, as some extensions do.
              if (publisherAddress && permissions > 1)
                selected = publisherAddress;
            }
            if (
              method === "wallet_requestPermissions" ||
              method === "wallet_getPermissions"
            )
              return [
                {
                  parentCapability: "eth_accounts",
                  caveats: [
                    { type: "restrictReturnedAccounts", value: [selected] },
                  ],
                },
              ];
            return (window as any).ownedWalletRequest({ method, params });
          },
        };
      },
      {
        address: payer.account.address,
        publisherAddress: publisher?.account.address,
      }
    );
    const requests: string[] = [];
    await context.route("**/*", async route => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.origin === "https://hylsia.example") {
        if (url.pathname.startsWith("/api/trpc")) requests.push(url.href);
        const response = await fetch(origin + url.pathname + url.search, {
          method: request.method(),
          headers: request.headers(),
          ...(request.method() !== "GET"
            ? { body: request.postDataBuffer() ?? undefined }
            : {}),
        });
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      } else if (url.hostname === "rpc.mainnet.chain.robinhood.com") {
        const response = await fetch(origin + "/owned-rpc", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: request.postDataBuffer() ?? undefined,
        });
        await route.fulfill({
          status: response.status,
          headers: {
            "content-type": "application/json",
            "access-control-allow-origin": "*",
          },
          body: await response.text(),
        });
      } else await route.abort();
    });
    const page = await context.newPage(),
      errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(25_000);
    await page.goto(
      "https://hylsia.example/pools/vault?environment=robinhood-mainnet&asset=usdg"
    );
    const password = "owned USDG browser backup password";
    if (recover) {
      await page.getByLabel("Backup file (.json)", { exact: true }).setInputFiles({
        name: "owned-recovery-vault.json", mimeType: "application/json", buffer: Buffer.from(recover.backupText) });
      await page.getByLabel("Vault password", { exact: true }).fill(recover.password);
      await page.getByRole("button", { name: "Restore", exact: true }).click();
      await page.getByText("Unlocked", { exact: true }).first().waitFor();
      await page.evaluate((ciphertext: string) => {
        const vaultKey = Object.keys(localStorage).find(key => key.startsWith("hylsia.pp.") && key.endsWith("vault.v2"));
        if (!vaultKey) throw new Error("Owned vault key not found");
        localStorage.setItem(vaultKey.slice(0, -"vault.v2".length) + "activity.v3", ciphertext);
      }, recover.encryptedActivity);
      await page.reload();
      await page.locator("#unlock-pw").fill(recover.password);
      await page.getByRole("button", { name: "Unlock", exact: true }).click();
      await page.getByRole("tab", { name: /^Activity/ }).click();
      const activity = page.getByRole("region", { name: "Notes, activity and backup", exact: true });
      try { await activity.getByText("confirmed", { exact: true }).waitFor(); }
      catch (error) {
        fs.writeFileSync("/tmp/hylsia-withdrawal-reload-debug.txt", await page.locator("body").innerText());
        await page.screenshot({ path: "/tmp/hylsia-withdrawal-reload-debug.png", fullPage: true });
        throw error;
      }
      await activity.getByText("Checking chain", { exact: true }).waitFor();
      await activity.getByText("Withdrawal preparation was interrupted before submission. No withdrawal was sent. Select the note and try again.", { exact: true }).waitFor();
      expect(await activity.locator(`a[href*="${recover.expectedHash}"]`).count()).toBe(1);
      expect(await activity.getByText(LEGACY_RELOAD_ERROR, { exact: true }).count()).toBe(0);
      expect(requests.some(url => url.includes("relayer.submit"))).toBe(false);
      expect(approvals + deposits + publications).toBe(0);
      expect(errors).toEqual([]);
      await activity.screenshot({ path: "/tmp/hylsia-withdrawal-reload-recovered.png" });
      await context.close();
      return;
    }
    if (publisher) {
      expect(typeof backupText).toBe("string");
      await page
        .getByLabel("Backup file (.json)", { exact: true })
        .setInputFiles({
          name: "owned-browser-vault.json",
          mimeType: "application/json",
          buffer: Buffer.from(backupText),
        });
      await page.getByLabel("Vault password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Restore", exact: true }).click();
      const panel = page.getByRole("region", {
        name: "Withdrawal readiness",
        exact: true,
      });
      await panel
        .getByRole("heading", {
          name: "Publish the eligibility update",
          exact: true,
        })
        .waitFor();
      await panel.getByText("Note #0.0", { exact: true }).waitFor();
      expect(await panel.innerText()).toContain(
        "Waiting for eligibility publication"
      );
      expect(await panel.innerText()).toContain(publisher.account.address);
      expect(await panel.innerText()).toContain("3 eligible deposits");
      const publish = panel.getByRole("button", {
        name: "Publish eligibility root",
        exact: true,
      });
      expect(await publish.isDisabled()).toBe(true);
      await page
        .getByRole("button", { name: "Connect wallet", exact: true })
        .click();
      await page.getByRole("button", { name: "MetaMask", exact: true }).click();
      await panel
        .getByRole("button", { name: "Choose publisher account", exact: true })
        .click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("button")].some(
          button =>
            button.textContent?.trim() === "Publish eligibility root" &&
            !button.disabled
        )
      );
      expect(publications).toBe(0);
      expect(await panel.getByText("Note #0.0", { exact: true }).count()).toBe(
        1
      );
      await panel.screenshot({ path: "/tmp/hylsia-publication-ready.png" });
      await publish.click();
      await panel
        .getByText("Eligibility root confirmed on Robinhood Chain", {
          exact: false,
        })
        .waitFor();
      expect(publications).toBe(1);
      await panel
        .getByRole("progressbar", {
          name: "Note 0.0: Ready to withdraw",
          exact: true,
        })
        .waitFor();
      expect(await publish.isDisabled()).toBe(true);
      expect(await panel.innerText()).toContain(
        "The eligibility update is confirmed on-chain"
      );
      expect(
        await page.getByText("Update pending", { exact: true }).count()
      ).toBe(0);
      expect(approvals).toBe(0);
      expect(deposits).toBe(0);
      expect(
        await publicClient.readContract({
          address: policy.pool,
          abi: poolAbi,
          functionName: "currentASPRoot",
        })
      ).toBe(expectedRoot);
      expect(errors).toEqual([]);
      await panel.screenshot({ path: "/tmp/hylsia-publication-confirmed.png" });
      await context.close();
      return;
    }
    await page
      .getByLabel("Vault password (min. 8 characters)", { exact: true })
      .fill(password);
    await page
      .getByLabel("Repeat vault password", { exact: true })
      .fill(password);
    await page
      .getByRole("button", { name: "Create vault", exact: true })
      .click();
    const waitDownload = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Export backup", exact: true })
      .click();
    const backup = await (await waitDownload).path();
    const encryptedBackup = fs.readFileSync(backup!, "utf8");
    await page
      .getByLabel("Backup file (.json)", { exact: true })
      .setInputFiles(backup!);
    await page.getByLabel("Vault password", { exact: true }).fill(password);
    await page
      .getByRole("button", { name: "Verify backup", exact: true })
      .click();
    await page.getByLabel("Amount (USDG)", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Connect wallet", exact: true })
      .click();
    await page.getByRole("button", { name: "MetaMask", exact: true }).click();
    await page.getByLabel("Amount (USDG)", { exact: true }).fill("50");
    await page.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        button =>
          button.textContent?.trim() === "Deposit on Robinhood Chain" &&
          !button.disabled
      )
    );
    expect(
      await page
        .getByText("This pool is in maintenance.", { exact: false })
        .count()
    ).toBe(0);
    expect(
      requests.some(url => url.includes("privacy.deposit.capacities"))
    ).toBe(true);
    expect(
      requests.every(
        url => !/amount|wallet|note|chainId/.test(new URL(url).search)
      )
    ).toBe(true);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: "/tmp/hylsia-usdg-deposit-ready.png",
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Deposit on Robinhood Chain", exact: true })
      .click();
    await page
      .getByText("Deposit confirmed on Robinhood Chain", { exact: false })
      .first()
      .waitFor();
    expect(approvals).toBe(1);
    expect(deposits).toBe(1);
    expect(
      await publicClient.readContract({
        address: policy.asset,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [policy.pool],
      })
    ).toBe(50_000_000n);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: "/tmp/hylsia-usdg-deposit-confirmed.png",
      fullPage: true,
    });
    await context.close();
    return encryptedBackup;
  } finally {
    await browser.close();
    server.closeAllConnections();
    if (server.listening)
      await new Promise<void>(resolve => server.close(() => resolve()));
  }
}
