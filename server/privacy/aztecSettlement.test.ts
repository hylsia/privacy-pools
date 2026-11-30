import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decodeFunctionData,
  keccak256,
  zeroHash,
  zeroAddress,
  toFunctionSelector,
  type Hex,
} from "viem";
import { Fr } from "@aztec-labs/aztec.js/fields";
import { AztecAddress } from "@aztec-labs/aztec.js/addresses";
import { EthAddress } from "@aztec-labs/foundation/eth-address";
import { sha256ToField } from "@aztec-labs/foundation/crypto/sha256";
import { computeL2ToL1MessageHash } from "@aztec-labs/stdlib/hash";
import {
  AZTEC_TOKEN_PORTAL_ABI,
  aztecClaimLeafId,
  aztecClaimRoot,
  aztecClaimSchema,
  aztecSettlementManifestSchema,
  aztecWithdrawalMessage,
  encodeAztecClaim,
  type AztecClaim,
  type AztecSettlementRoute,
} from "../../shared/aztec/settlement";
import {
  AZTEC_NETWORKS,
  AZTEC_SETTLEMENT_NETWORKS,
} from "../../shared/aztec/networks";
import {
  getAztecSettlementReadiness,
  loadSettlementRoutes,
  prepareAztecClaim,
  verifySettlementRoute,
} from "../aztec/settlement";
import { aztecRouter } from "../aztec/router";

const addr = (byte: string) => `0x${byte.repeat(40)}` as `0x${string}`;
const bytes32 = (byte: string) => `0x${byte.repeat(64)}` as Hex;
const route: AztecSettlementRoute = {
  id: "usdc-alpha",
  network: "mainnet",
  adapter: "hylsia-aztec-token-portal-v1",
  l1ChainId: 1,
  rollupVersion: AZTEC_NETWORKS.mainnet.rollupVersion,
  portal: addr("1"),
  portalCodeHash: keccak256("0x6000"),
  outbox: addr("2"),
  outboxCodeHash: keccak256("0x6001"),
  rollup: addr("3"),
  l2Bridge: bytes32("1"),
  token: addr("4"),
  tokenDecimals: 6,
  maxAmountBaseUnits: "1000000000",
};
const gasPayer = addr("6");
const claim: AztecClaim = {
  routeId: route.id,
  recipient: addr("5"),
  amountBaseUnits: "10000000",
  epoch: "42",
  numCheckpointsInEpoch: 7,
  leafIndex: "1",
  siblingPath: [bytes32("2"), bytes32("3")],
};

function reader() {
  const root = aztecClaimRoot(aztecWithdrawalMessage(route, claim), claim);
  return {
    getChainId: vi.fn(async () => 1),
    getBlockNumber: vi.fn(async () => 123n),
    getCode: vi.fn(async ({ address }: any) =>
      address === route.portal ? "0x6000" : "0x6001"
    ),
    readContract: vi.fn(
      async ({ functionName }: any) =>
        ({
          underlying: route.token,
          l2Bridge: route.l2Bridge,
          outbox: route.outbox,
          rollup: route.rollup,
          rollupVersion: BigInt(route.rollupVersion),
          VERSION: BigInt(route.rollupVersion),
          ROLLUP: route.rollup,
          initializer: zeroAddress,
          decimals: 6,
          getRootData: root,
          hasMessageBeenConsumedAtEpoch: false,
        })[functionName]
    ),
    call: vi.fn(async () => ({ data: "0x" })),
    estimateGas: vi.fn(async () => 100000n),
  };
}
const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0))
    rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});
function manifest(value: unknown) {
  const dir = mkdtempSync(join(tmpdir(), "hylsia-aztec-settlement-"));
  folders.push(dir);
  const file = join(dir, "routes.json");
  writeFileSync(file, JSON.stringify(value));
  return { AZTEC_SETTLEMENT_ROUTES_FILE: file };
}

describe("Aztec Ethereum settlement", () => {
  it("matches the official v6 SDK message hash, including 20-byte portal and truncated SHA", () => {
    const decoded = decodeFunctionData({
      abi: AZTEC_TOKEN_PORTAL_ABI,
      data: encodeAztecClaim(claim),
    });
    expect(decoded.functionName).toBe("withdraw");
    expect(decoded.args).toEqual([
      claim.recipient,
      10000000n,
      false,
      42n,
      7n,
      1n,
      claim.siblingPath,
    ]);
    const signature = toFunctionSelector("withdraw(address,uint256,address)");
    const content = sha256ToField([
      Buffer.from(signature.slice(2), "hex"),
      EthAddress.fromString(claim.recipient).toBuffer32(),
      new Fr(BigInt(claim.amountBaseUnits)).toBuffer(),
      EthAddress.ZERO.toBuffer32(),
    ]);
    const official = computeL2ToL1MessageHash({
      l2Sender: AztecAddress.fromStringUnsafe(route.l2Bridge),
      l1Recipient: EthAddress.fromString(route.portal),
      content,
      rollupVersion: new Fr(route.rollupVersion),
      chainId: new Fr(route.l1ChainId),
    });
    expect(aztecWithdrawalMessage(route, claim)).toBe(official.toString());
  });

  it("prepares an unsigned zero-value direct portal claim after fresh on-chain verification", async () => {
    const client = reader();
    const result = await prepareAztecClaim(
      route,
      claim,
      client as any,
      gasPayer
    );
    expect(result).toMatchObject({
      broadcast: false,
      recipient: claim.recipient,
      amountBaseUnits: "10000000",
      checkedAtBlock: "123",
      leafId: "5",
      estimatedGas: "100000",
      transaction: { to: route.portal, chainId: 1, value: "0" },
    });
    expect(result.transaction.to).not.toBe(gasPayer);
    expect(client.call).toHaveBeenCalledOnce();
    expect(client.estimateGas).toHaveBeenCalledOnce();
    expect(client.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "getRootData",
        args: [42n, 7n],
        blockNumber: 123n,
      })
    );
    for (const [args] of client.getCode.mock.calls)
      expect(args.blockNumber).toBe(123n);
    for (const [args] of client.readContract.mock.calls)
      expect(args.blockNumber).toBe(123n);
  });

  it.each([
    "recipient",
    "amount",
    "path",
    "index",
    "rollup",
    "chain",
    "portal",
    "bridge",
  ])("rejects a changed %s binding", async field => {
    const client = reader();
    let changed = { ...claim };
    let changedRoute = { ...route };
    if (field === "recipient") changed.recipient = addr("7");
    if (field === "amount") changed.amountBaseUnits = "9999999";
    if (field === "path") changed.siblingPath = [bytes32("3"), bytes32("2")];
    if (field === "index") changed.leafIndex = "2";
    if (field === "rollup") changedRoute.rollupVersion++;
    if (field === "chain") changedRoute.l1ChainId++;
    if (field === "portal") changedRoute.portal = addr("7");
    if (field === "bridge") changedRoute.l2Bridge = bytes32("2");
    await expect(
      prepareAztecClaim(changedRoute, changed, client as any, gasPayer)
    ).rejects.toThrow();
    expect(client.call).not.toHaveBeenCalled();
    expect(client.estimateGas).not.toHaveBeenCalled();
  });

  it("waits for the exact partial-epoch root without constructing a payable transaction", async () => {
    const client = reader();
    const original = client.readContract.getMockImplementation()!;
    client.readContract.mockImplementation(async args =>
      args.functionName === "getRootData" ? zeroHash : original(args)
    );
    await expect(
      prepareAztecClaim(route, claim, client as any, gasPayer)
    ).rejects.toMatchObject({ code: "proof_pending" });
    expect(client.call).not.toHaveBeenCalled();
  });

  it("refuses an already consumed leaf across different partial roots", async () => {
    const client = reader();
    const original = client.readContract.getMockImplementation()!;
    client.readContract.mockImplementation(async args =>
      args.functionName === "hasMessageBeenConsumedAtEpoch"
        ? true
        : original(args)
    );
    await expect(
      prepareAztecClaim(
        route,
        { ...claim, numCheckpointsInEpoch: 9 },
        client as any,
        gasPayer
      )
    ).rejects.toMatchObject({ code: "already_claimed" });
    expect(client.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "hasMessageBeenConsumedAtEpoch",
        args: [42n, 5n],
      })
    );
    expect(client.call).not.toHaveBeenCalled();
  });

  it.each(["bytecode", "token", "decimals", "outbox", "initializer"])(
    "rejects a changed %s identity before simulation",
    async field => {
      const client = reader();
      const original = client.readContract.getMockImplementation()!;
      if (field === "bytecode") client.getCode.mockResolvedValue("0x6002");
      if (field === "token")
        client.readContract.mockImplementation(async args =>
          args.functionName === "underlying" ? addr("7") : original(args)
        );
      if (field === "decimals")
        client.readContract.mockImplementation(async args =>
          args.functionName === "decimals" ? 18 : original(args)
        );
      if (field === "outbox")
        client.readContract.mockImplementation(async args =>
          args.functionName === "outbox" ? addr("7") : original(args)
        );
      if (field === "initializer")
        client.readContract.mockImplementation(async args =>
          args.functionName === "initializer" ? addr("7") : original(args)
        );
      await expect(
        prepareAztecClaim(route, claim, client as any, gasPayer)
      ).rejects.toMatchObject({ code: "contract_check_failed" });
      expect(client.call).not.toHaveBeenCalled();
    }
  );

  it("redacts credential-bearing RPC errors", async () => {
    const client = reader();
    client.getChainId.mockRejectedValue(
      new Error("https://private-rpc.invalid/secret-token")
    );
    await expect(verifySettlementRoute(route, client as any)).rejects.toThrow(
      "on-chain checks"
    );
    client.getChainId.mockResolvedValue(1);
    client.call.mockRejectedValue(
      new Error("https://private-rpc.invalid/secret-token")
    );
    await expect(
      prepareAztecClaim(route, claim, client as any, gasPayer)
    ).rejects.toMatchObject({ code: "simulation_failed" });
  });

  it("validates size, field and integer bounds and forbids extra calldata or secrets", async () => {
    for (const value of [
      { ...claim, amountBaseUnits: "1e7" },
      { ...claim, amountBaseUnits: (2n ** 128n).toString() },
      { ...claim, leafIndex: "4" },
      { ...claim, numCheckpointsInEpoch: 0 },
      { ...claim, numCheckpointsInEpoch: 33 },
      { ...claim, siblingPath: Array(256).fill(zeroHash) },
      { ...claim, recipient: addr("0") },
      { ...claim, portal: addr("7") },
      { ...claim, secret: "do not accept" },
    ])
      expect(aztecClaimSchema.safeParse(value).success).toBe(false);
    expect(aztecClaimLeafId(claim)).toBe(5n);
    for (const recipient of [
      route.portal,
      route.outbox,
      route.rollup,
      route.token,
      gasPayer,
    ]) {
      const client = reader();
      await expect(
        prepareAztecClaim(
          route,
          { ...claim, recipient },
          client as any,
          gasPayer
        )
      ).rejects.toMatchObject({ code: "invalid_claim" });
      expect(client.getChainId).not.toHaveBeenCalled();
    }
  });

  it("does not reuse any Hylsia signer or RPC as a fallback", async () => {
    const env = new Proxy(
      {},
      {
        get(_target, key) {
          if (typeof key === "string" && key.startsWith("PRIVACY_"))
            throw new Error("Hylsia setting read");
          return undefined;
        },
      }
    );
    expect(loadSettlementRoutes(env)).toEqual([]);
    expect(await getAztecSettlementReadiness(env)).toMatchObject({
      transfersEnabled: false,
      networks: [
        { network: "mainnet", settlement: "unconfigured" },
        { network: "testnet", settlement: "unconfigured" },
      ],
    });
  });

  it("keeps funding disabled for missing, invalid, duplicate, and wrong-network route configurations", async () => {
    expect(
      aztecSettlementManifestSchema.safeParse({
        version: 1,
        routes: [route, route],
      }).success
    ).toBe(false);
    for (const value of [
      { version: 1, routes: [{ ...route, l1ChainId: 31337 }] },
      { version: 1, routes: [{ ...route, l2Bridge: bytes32("f") }] },
      { version: 1, routes: [], privateKey: "not allowed" },
    ]) {
      const env = manifest(value);
      expect(() => loadSettlementRoutes(env)).toThrow(
        "configuration is invalid"
      );
      expect(await getAztecSettlementReadiness(env)).toMatchObject({
        transfersEnabled: false,
        networks: [
          { settlement: "unavailable", reason: "configuration_invalid" },
          { settlement: "unavailable", reason: "configuration_invalid" },
        ],
      });
    }
    const l1 = AZTEC_SETTLEMENT_NETWORKS.mainnet;
    const validRoute = {
      ...route,
      rollup: l1.rollup,
      outbox: l1.outbox,
      token: l1.usdc,
    };
    const env = manifest({ version: 1, routes: [validRoute] });
    expect(
      loadSettlementRoutes({
        AZTEC_SETTLEMENT_ROUTES_JSON: JSON.stringify({
          version: 1,
          routes: [validRoute],
        }),
      })
    ).toEqual([validRoute]);
    expect(() =>
      loadSettlementRoutes({ ...env, AZTEC_SETTLEMENT_ROUTES_JSON: "{}" })
    ).toThrow("configuration is invalid");
    expect(await getAztecSettlementReadiness(env)).toMatchObject({
      transfersEnabled: false,
      networks: [
        { settlement: "unavailable", reason: "rpc_not_configured" },
        { settlement: "unconfigured" },
      ],
    });
    for (const change of [
      { outbox: addr("7") },
      { rollup: addr("7") },
      { token: addr("7") },
      { tokenDecimals: 18 },
    ]) {
      expect(() =>
        loadSettlementRoutes(
          manifest({ version: 1, routes: [{ ...validRoute, ...change }] })
        )
      ).toThrow("configuration is invalid");
    }
  });

  it("serves public readiness without a wallet, account, bridge request, or mutation", async () => {
    vi.stubEnv("AZTEC_SETTLEMENT_ROUTES_FILE", "");
    vi.stubEnv("AZTEC_SETTLEMENT_ROUTES_JSON", "");
    const caller = aztecRouter.createCaller({ req: {} as any, res: {} as any });
    const result = await caller.settlement.readiness();
    expect(result.transfersEnabled).toBe(false);
    expect(result.networks).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(
      /privateKey|secret|recipient|account|rpcUrl/i
    );
    expect(Object.keys(aztecRouter._def.record)).toEqual(["settlement"]);
  });
});
