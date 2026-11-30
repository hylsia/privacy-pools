/** Opt-in, fresh Anvil process only. Never reads .env or contacts a public network. */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  erc20Abi,
  hexToBytes,
  http,
  parseAbi,
  type Hex,
  type PublicClient,
} from "viem";
import { getPrivacyChain } from "../../shared/privacy/chains";
import {
  stealthScope,
  type StealthScopeId,
} from "../../shared/privacy/stealthScopes";
import { privateKeyToAccount } from "viem/accounts";
import { anvilKey } from "../../scripts/privacy/anvilKeys";
import {
  checkedStealthChain,
  prepareStealthAnnouncement,
  readStealthBalances,
  reconcileStealthSpend,
  reviewStealthSpend,
  scanStealthAnnouncements,
  submitStealthSpend,
  verifyStealthPayment,
} from "../../client/src/privacy/stealthChain";
import {
  deriveStealthKeys,
  generateStealthDestination,
  matchesStealthDestination,
  stealthPaymentPacket,
  STEALTH_ANNOUNCER,
  STEALTH_USDC,
  type StealthPaymentPacket,
} from "../../shared/privacy/stealth";
import {
  createStealthSession,
  openStealthSession,
  persistStealthState,
  reserveStealthSpend,
  sealStealthSession,
} from "../../shared/privacy/stealthVault";
import announcer from "./fixtures/stealth-announcer.json";
import token from "./fixtures/stealth-usdc.json";

const enabled = process.env.HYLSIA_STEALTH_LOCAL_E2E === "1";
describe
  .skipIf(!enabled)
  .each(["ethereum-usdc", "robinhood-usdg"] as StealthScopeId[])(
  "Hylsia Stealth %s local payment, discovery, recovery and spending",
  scopeId => {
    const scope = stealthScope(scopeId),
      chain = getPrivacyChain(scope.chainId);
    let child: ChildProcess | undefined, rpcURL: string;
    beforeAll(async () => {
      const server = createServer();
      const port = await new Promise<number>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          const port = (server.address() as { port: number }).port;
          server.close(error => (error ? reject(error) : resolve(port)));
        });
      });
      rpcURL = `http://127.0.0.1:${port}`;
      child = spawn(
        "anvil",
        [
          "--host",
          "127.0.0.1",
          "--port",
          String(port),
          "--chain-id",
          String(scope.chainId),
          "--silent",
        ],
        { stdio: ["ignore", "ignore", "pipe"] }
      );
      let launchError = "";
      child.on("error", error => {
        launchError = error.message;
      });
      child.stderr?.on("data", data => {
        launchError = (launchError + data.toString()).slice(-2000);
      });
      const probe = createPublicClient({
        transport: http(rpcURL, { retryCount: 0, timeout: 500 }),
      });
      for (let i = 0; i < 80; i++) {
        if (child.exitCode !== null || launchError.includes("ENOENT"))
          throw new Error(`Local Anvil unavailable: ${launchError}`);
        try {
          await probe.getChainId();
          return;
        } catch {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      throw new Error("Local Anvil did not start");
    }, 15_000);
    afterAll(async () => {
      if (!child || child.exitCode !== null) return;
      const exited = new Promise<void>(resolve =>
        child!.once("exit", () => resolve())
      );
      child.kill("SIGTERM");
      const timer = setTimeout(() => child?.kill("SIGKILL"), 2000);
      await exited;
      clearTimeout(timer);
    });
    it("executes transfers with canonical-address local fixtures and signs from the restored stealth key", async () => {
      expect(new URL(rpcURL).hostname).toBe("127.0.0.1");
      expect(
        createHash("sha256")
          .update(readFileSync("server/privacy/fixtures/stealth-usdc.sol"))
          .digest("hex")
      ).toBe(token.sourceSha256);
      const transport = http(rpcURL, { retryCount: 0, timeout: 5000 });
      const client = createPublicClient({
        chain,
        transport,
      }) as PublicClient;
      const test = createTestClient({
        mode: "anvil",
        chain,
        transport,
      });
      const payer = createWalletClient({
        chain,
        transport,
        account: privateKeyToAccount(anvilKey(0)),
      });
      const destination = privateKeyToAccount(anvilKey(1)).address;
      await test.setCode({
        address: STEALTH_ANNOUNCER,
        bytecode: announcer.runtime as Hex,
      });
      await test.setCode({
        address: scope.token,
        bytecode: token.runtime as Hex,
      });
      await test.mine({ blocks: 128 });
      const head = await checkedStealthChain(client);
      const password = "local-only stealth backup password";
      const original = await createStealthSession(
        password,
        head.number,
        scopeId
      );
      const savedBackup = JSON.stringify(await sealStealthSession(original));
      const restored = await openStealthSession(savedBackup, password);
      const keys = deriveStealthKeys(hexToBytes(restored.state.seed));
      const destinationPacket = stealthPaymentPacket(
        generateStealthDestination(keys.metaAddress),
        undefined,
        scopeId
      );
      expect(matchesStealthDestination(keys, destinationPacket)).toBe(true);
      const mint = await payer.writeContract({
        address: scope.token,
        abi: parseAbi(["function mint(address,uint256)"]),
        functionName: "mint",
        args: [payer.account.address, 25_000_000n],
      });
      await client.waitForTransactionReceipt({ hash: mint });
      const paymentHash = await payer.writeContract({
        address: scope.token,
        abi: erc20Abi,
        functionName: "transfer",
        args: [destinationPacket.address, 25_000_000n],
      });
      await client.waitForTransactionReceipt({ hash: paymentHash });
      await test.mine({ blocks: 128 });
      const packet = stealthPaymentPacket(
        destinationPacket,
        paymentHash,
        scopeId
      );
      expect(
        (
          await verifyStealthPayment(
            client,
            packet,
            (await checkedStealthChain(client)).number
          )
        ).amount
      ).toBe(25_000_000n);
      // Recovery works before any announcement; a seed backup and public packet are sufficient.
      const recovered = await readStealthBalances(client, [packet]);
      expect(recovered.balances[0].tokenBalance).toBe(25_000_000n);
      const prepared = await prepareStealthAnnouncement(client, packet);
      const announceHash = await payer.writeContract({
        address: prepared.address,
        abi: prepared.abi,
        functionName: prepared.functionName,
        args: prepared.args,
      });
      await client.waitForTransactionReceipt({ hash: announceHash });
      await test.mine({ blocks: 128 });
      const found: StealthPaymentPacket[] = [];
      const scan = await scanStealthAnnouncements({
        client,
        keys,
        fromBlock: BigInt(restored.state.scanFromBlock),
        assertCurrent: () => {},
        onProgress: async progress => {
          found.push(...progress.payments);
        },
      });
      expect(scan?.complete).toBe(true);
      expect(found).toEqual([packet]);
      // Test-only gas funding. No gas-privacy or sponsorship claim is made by the product.
      await test.setBalance({ address: packet.address, value: 10n ** 18n });
      const review = await reviewStealthSpend({
        client,
        keys,
        packet,
        to: destination,
        amount: 7_000_000n,
      });
      let encoded = savedBackup;
      restored.state = {
        ...restored.state,
        backupVerified: true,
        payments: [packet],
      };
      const storage = {
        getItem: () => encoded,
        setItem: (_key: string, value: string) => {
          encoded = value;
        },
      };
      const result = await submitStealthSpend({
        client,
        keys,
        packet,
        review,
        assertCurrent: () => {},
        reserve: async (txHash, transfer, signedTransaction) => {
          const next = reserveStealthSpend(restored.state, {
            address: transfer.from,
            txHash,
            nonce: transfer.nonce,
            to: transfer.to,
            amount: transfer.amount.toString(),
            signedTransaction,
            createdAt: Date.now(),
            status: "pending",
          });
          await persistStealthState({
            storage,
            expected: encoded,
            session: restored,
            state: next,
          });
          restored.state = next;
        },
      });
      expect(result.outcome).toBe("submitted");
      expect(
        (await openStealthSession(encoded, password)).state.spends[0].txHash
      ).toBe(result.txHash);
      await client.waitForTransactionReceipt({ hash: result.txHash });
      await test.mine({ blocks: 128 });
      expect(await reconcileStealthSpend(client, result.txHash)).toBe(
        "confirmed"
      );
      expect(
        await client.readContract({
          address: scope.token,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [destination],
        })
      ).toBe(7_000_000n);
      expect(
        (await readStealthBalances(client, [packet])).balances[0].tokenBalance
      ).toBe(18_000_000n);
    }, 60_000);
  }
);
