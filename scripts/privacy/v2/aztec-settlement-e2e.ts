/**
 * Owned Anvil only. Real Aztec v6 Outbox bytecode + new Hylsia portal + fixture Inbox/Rollup/token.
 * The Rollup fixture inserts synthetic epoch roots: this is NOT a real Aztec proof or Polymarket transfer.
 * No dotenv, public RPC, mainnet signer, bridge API, or global process cleanup.
 */
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
import { OutboxAbi } from "@aztec-foundation/l1-artifacts/OutboxAbi";
import { OutboxBytecode } from "@aztec-foundation/l1-artifacts/OutboxBytecode";
import { anvilKey } from "../anvilKeys";
import { prepareAztecClaim } from "../../../server/aztec/settlement";
import {
  aztecClaimRoot,
  aztecWithdrawalMessage,
  aztecClaimLeafId,
  type AztecClaim,
  type AztecSettlementRoute,
} from "../../../shared/aztec/settlement";

const root = path.resolve(import.meta.dirname, "../../..");
const port = Number(process.env.AZTEC_SETTLEMENT_E2E_PORT ?? 8554);
if (
  process.argv.length > 2 ||
  !Number.isSafeInteger(port) ||
  port < 1024 ||
  port > 65535
) {
  throw new Error("Only an owned local Anvil port is supported");
}
const rpc = `http://127.0.0.1:${port}`;
const chain = defineChain({
  id: 31337,
  name: "Aztec settlement fixture",
  nativeCurrency: { name: "Local ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
});
const client = createPublicClient({
  chain,
  transport: http(rpc, { retryCount: 0, timeout: 3000 }),
});
const wallet = (index: number) =>
  createWalletClient({
    chain,
    account: privateKeyToAccount(anvilKey(index)),
    transport: http(rpc),
  });
const deployer = wallet(0),
  depositor = wallet(1),
  relayer = wallet(2),
  destination = wallet(3);
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
const artifact = (file: string, name: string) =>
  JSON.parse(
    readFileSync(
      path.join(root, "contracts/out", file + ".sol", name + ".json"),
      "utf8"
    )
  );
const receipt = async (hash: Hex) => {
  const result = await client.waitForTransactionReceipt({ hash });
  check(result.status === "success", "Local fixture transaction reverted");
  return result;
};
const deploy = async (compiled: any, args: any[] = []): Promise<Address> => {
  const result = await receipt(
    await deployer.deployContract({
      abi: compiled.abi,
      bytecode: compiled.bytecode.object,
      args,
    })
  );
  check(result.contractAddress, "Local deployment returned no address");
  return result.contractAddress!;
};
const expectCode = async (code: string, job: () => Promise<unknown>) => {
  try {
    await job();
  } catch (error) {
    if (
      typeof error === "object" &&
      error &&
      "code" in error &&
      error.code === code
    )
      return;
    throw error;
  }
  throw new Error(`Expected ${code}`);
};

async function main() {
  // Do not pass application secrets, RPC/fork settings or Foundry profile overrides to either local child.
  const localEnv = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
  try {
    await client.getChainId();
    throw new Error("Local port is already in use");
  } catch (error) {
    if ((error as Error).message === "Local port is already in use")
      throw error;
  }
  execFileSync("forge", ["build", "--root", path.join(root, "contracts")], {
    stdio: "pipe",
    env: localEnv,
  });
  const child = spawn(
    "anvil",
    [
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--chain-id",
      "31337",
      "--silent",
    ],
    { stdio: "ignore", env: localEnv }
  );
  try {
    let started = false;
    for (let i = 0; i < 50; i++) {
      try {
        started = (await client.getChainId()) === 31337;
        if (started) break;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check(started && child.exitCode === null, "Owned Anvil failed to start");
    const fixtureFile = "HylsiaAztecTokenPortal.t";
    const tokenArtifact = artifact(fixtureFile, "PortalTokenFixture");
    const rollupArtifact = artifact(fixtureFile, "PortalRollupFixture");
    const inboxArtifact = artifact(fixtureFile, "PortalInboxFixture");
    const portalArtifact = artifact(
      "HylsiaAztecTokenPortal",
      "HylsiaAztecTokenPortal"
    );
    const token = await deploy(tokenArtifact),
      rollup = await deploy(rollupArtifact),
      inbox = await deploy(inboxArtifact);
    const outboxReceipt = await receipt(
      await deployer.deployContract({
        abi: OutboxAbi,
        bytecode: OutboxBytecode,
        args: [rollup, 679261766n],
      })
    );
    const outbox = outboxReceipt.contractAddress!;
    await receipt(
      await deployer.writeContract({
        address: rollup,
        abi: rollupArtifact.abi,
        functionName: "configure",
        args: [inbox, outbox],
      })
    );
    const portal = await deploy(portalArtifact, [
      token,
      rollup,
      deployer.account.address,
    ]);
    const bridge = `0x${"01".repeat(32)}` as Hex;
    await receipt(
      await deployer.writeContract({
        address: portal,
        abi: portalArtifact.abi,
        functionName: "initialize",
        args: [bridge],
      })
    );
    check(
      (await client.readContract({
        address: portal,
        abi: portalArtifact.abi,
        functionName: "initializer",
      })) === zeroAddress,
      "Initializer authority was retained"
    );
    await receipt(
      await deployer.writeContract({
        address: token,
        abi: tokenArtifact.abi,
        functionName: "mint",
        args: [depositor.account.address, 10000000n],
      })
    );
    await receipt(
      await depositor.writeContract({
        address: token,
        abi: tokenArtifact.abi,
        functionName: "approve",
        args: [portal, 10000000n],
      })
    );
    await receipt(
      await depositor.writeContract({
        address: portal,
        abi: portalArtifact.abi,
        functionName: "depositToAztecPrivate",
        args: [10000000n, `0x${"02".repeat(32)}`],
      })
    );
    const route: AztecSettlementRoute = {
      id: "local-acceptance",
      network: "testnet",
      adapter: "hylsia-aztec-token-portal-v1",
      l1ChainId: 31337,
      rollupVersion: 679261766,
      portal,
      outbox,
      rollup,
      token,
      tokenDecimals: 6,
      l2Bridge: bridge,
      portalCodeHash: keccak256((await client.getCode({ address: portal }))!),
      outboxCodeHash: keccak256((await client.getCode({ address: outbox }))!),
      maxAmountBaseUnits: "20000000",
    };
    const claim: AztecClaim = {
      routeId: route.id,
      recipient: destination.account.address,
      amountBaseUnits: "10000000",
      epoch: "42",
      numCheckpointsInEpoch: 7,
      leafIndex: "1",
      siblingPath: [`0x${"03".repeat(32)}`, `0x${"04".repeat(32)}`],
    };
    const prepare = (value = claim) =>
      prepareAztecClaim(route, value, client, relayer.account.address);
    await expectCode("proof_pending", () => prepare());
    const messageRoot = aztecClaimRoot(
      aztecWithdrawalMessage(route, claim),
      claim
    );
    await receipt(
      await deployer.writeContract({
        address: rollup,
        abi: rollupArtifact.abi,
        functionName: "insertRoot",
        args: [42n, 8n, messageRoot],
      })
    );
    await expectCode("proof_pending", () => prepare());
    await receipt(
      await deployer.writeContract({
        address: rollup,
        abi: rollupArtifact.abi,
        functionName: "insertRoot",
        args: [42n, 7n, messageRoot],
      })
    );
    await expectCode("invalid_witness", () =>
      prepare({ ...claim, amountBaseUnits: "9999999" })
    );
    await expectCode("invalid_witness", () =>
      prepare({ ...claim, recipient: wallet(4).account.address })
    );
    const plan = await prepare();
    check(
      plan.broadcast === false &&
        plan.transaction.value === "0" &&
        plan.transaction.to === portal,
      "Unsafe claim plan"
    );
    const sent = await receipt(
      await relayer.sendTransaction({
        to: plan.transaction.to,
        data: plan.transaction.data,
        value: 0n,
      })
    );
    check(
      (await client.readContract({
        address: token,
        abi: tokenArtifact.abi,
        functionName: "balanceOf",
        args: [destination.account.address],
      })) === 10000000n,
      "Recipient did not receive exact amount"
    );
    check(
      (await client.readContract({
        address: token,
        abi: tokenArtifact.abi,
        functionName: "balanceOf",
        args: [relayer.account.address],
      })) === 0n,
      "Relayer took custody of tokens"
    );
    check(
      await client.readContract({
        address: outbox,
        abi: OutboxAbi,
        functionName: "hasMessageBeenConsumedAtEpoch",
        args: [42n, aztecClaimLeafId(claim)],
      }),
      "Real Outbox did not consume the message"
    );
    await expectCode("already_claimed", () => prepare());
    await expectCode("already_claimed", () =>
      prepare({ ...claim, numCheckpointsInEpoch: 8 })
    );
    let resetFailed = false;
    try {
      await client.simulateContract({
        address: portal,
        abi: portalArtifact.abi,
        functionName: "initialize",
        args: [bridge],
        account: deployer.account,
      });
    } catch {
      resetFailed = true;
    }
    check(resetFailed, "Original initializer could reset the bridge");
    process.stdout.write(
      JSON.stringify(
        {
          scope: "LOCAL L1 SETTLEMENT ACCEPTANCE ONLY",
          aztecVersion: "6.0.0",
          chainId: 31337,
          realAztecOutboxBytecode: true,
          syntheticEpochRoot: true,
          realAztecProof: false,
          polymarketCredit: false,
          directRecipientTransfer: true,
          relayerTokenCustody: false,
          replayRejectedAcrossPartialRoots: true,
          reinitializationRejected: true,
          claimedBaseUnits: claim.amountBaseUnits,
          gasUsed: sent.gasUsed.toString(),
          mainnetTransactions: 0,
        },
        null,
        2
      ) + "\n"
    );
  } finally {
    child.kill("SIGTERM");
    if (child.exitCode === null)
      await new Promise<void>(resolve => {
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          resolve();
        }, 2000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
  }
}
main().catch(() => {
  process.stderr.write(
    "Local Aztec settlement acceptance failed; no mainnet transaction was attempted.\n"
  );
  process.exitCode = 1;
});
