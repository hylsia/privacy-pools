import { readFileSync } from "node:fs";
import {
  createPublicClient,
  erc20Abi,
  http,
  keccak256,
  zeroHash,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import {
  AZTEC_NETWORKS,
  AZTEC_SETTLEMENT_NETWORKS,
  type AztecNetworkId,
} from "../../shared/aztec/networks";
import {
  AZTEC_OUTBOX_ABI,
  AZTEC_TOKEN_PORTAL_ABI,
  aztecClaimSchema,
  aztecSettlementManifestSchema,
  aztecClaimLeafId,
  aztecClaimRoot,
  aztecWithdrawalMessage,
  encodeAztecClaim,
  type AztecClaim,
  type AztecSettlementReadiness,
  type AztecSettlementRoute,
} from "../../shared/aztec/settlement";

export type SettlementReader = Pick<
  PublicClient,
  | "getChainId"
  | "getBlockNumber"
  | "getCode"
  | "readContract"
  | "call"
  | "estimateGas"
>;

export class AztecSettlementError extends Error {
  constructor(
    public readonly code:
      | "configuration_invalid"
      | "route_unavailable"
      | "contract_check_failed"
      | "invalid_claim"
      | "proof_pending"
      | "invalid_witness"
      | "already_claimed"
      | "simulation_failed"
  ) {
    super(
      {
        configuration_invalid: "Aztec settlement configuration is invalid.",
        route_unavailable: "This Aztec settlement route is not configured.",
        contract_check_failed:
          "The configured Aztec portal did not pass its on-chain checks.",
        invalid_claim: "Invalid Aztec withdrawal parameters.",
        proof_pending:
          "The Aztec epoch proof is not available on Ethereum at this checkpoint depth yet.",
        invalid_witness:
          "This withdrawal does not match the proven Aztec message root.",
        already_claimed:
          "This Aztec withdrawal has already been claimed. Check its Ethereum settlement.",
        simulation_failed:
          "The Ethereum claim could not be simulated. No transaction was sent.",
      }[code]
    );
    this.name = "AztecSettlementError";
  }
}
const equal = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Fresh, block-consistent reads. Pins check identity, not audit quality or L2 private-state correctness. */
export async function verifySettlementRoute(
  route: AztecSettlementRoute,
  client: SettlementReader
) {
  try {
    if ((await client.getChainId()) !== route.l1ChainId)
      throw new Error("chain");
    const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
    const portalRead = (
      functionName:
        | "underlying"
        | "l2Bridge"
        | "outbox"
        | "rollup"
        | "rollupVersion"
        | "initializer"
    ) =>
      client.readContract({
        address: route.portal,
        abi: AZTEC_TOKEN_PORTAL_ABI,
        functionName,
        blockNumber,
      });
    const checks = await Promise.all([
      client.getCode({ address: route.portal, blockNumber }),
      client.getCode({ address: route.outbox, blockNumber }),
      portalRead("underlying"),
      portalRead("l2Bridge"),
      portalRead("outbox"),
      portalRead("rollup"),
      portalRead("rollupVersion"),
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "VERSION",
        blockNumber,
      }),
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "ROLLUP",
        blockNumber,
      }),
      client.readContract({
        address: route.token,
        abi: erc20Abi,
        functionName: "decimals",
        blockNumber,
      }),
      portalRead("initializer"),
    ]);
    const [
      portalCode,
      outboxCode,
      token,
      bridge,
      outbox,
      rollup,
      version,
      outboxVersion,
      outboxRollup,
      decimals,
      initializer,
    ] = checks;
    if (
      !portalCode ||
      portalCode === "0x" ||
      !outboxCode ||
      outboxCode === "0x" ||
      !equal(keccak256(portalCode), route.portalCodeHash) ||
      !equal(keccak256(outboxCode), route.outboxCodeHash) ||
      !equal(String(token), route.token) ||
      !equal(String(bridge), route.l2Bridge) ||
      !equal(String(outbox), route.outbox) ||
      !equal(String(rollup), route.rollup) ||
      !equal(String(outboxRollup), route.rollup) ||
      version !== BigInt(route.rollupVersion) ||
      outboxVersion !== BigInt(route.rollupVersion) ||
      decimals !== route.tokenDecimals ||
      initializer !== zeroAddress
    ) {
      throw new Error("pins");
    }
    return { blockNumber };
  } catch {
    // RPC errors may contain credentials in the URL; never forward raw errors to the API or logs.
    throw new AztecSettlementError("contract_check_failed");
  }
}

/** Build and simulate only. No wallet, private key, gas payment, broadcast, or bridge API call. */
export async function prepareAztecClaim(
  route: AztecSettlementRoute,
  value: unknown,
  client: SettlementReader,
  gasPayer: Address
) {
  const parsed = aztecClaimSchema.safeParse(value);
  if (!parsed.success) throw new AztecSettlementError("invalid_claim");
  const claim = parsed.data;
  if (
    claim.routeId !== route.id ||
    BigInt(claim.amountBaseUnits) > BigInt(route.maxAmountBaseUnits) ||
    [route.portal, route.outbox, route.rollup, route.token, gasPayer].some(
      address => equal(address, claim.recipient)
    )
  ) {
    throw new AztecSettlementError("invalid_claim");
  }
  const { blockNumber } = await verifySettlementRoute(route, client);
  const message = aztecWithdrawalMessage(route, claim);
  const leafId = aztecClaimLeafId(claim);
  let root: Hex;
  let consumed: boolean;
  try {
    [root, consumed] = await Promise.all([
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "getRootData",
        args: [BigInt(claim.epoch), BigInt(claim.numCheckpointsInEpoch)],
        blockNumber,
      }),
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "hasMessageBeenConsumedAtEpoch",
        args: [BigInt(claim.epoch), leafId],
        blockNumber,
      }),
    ]);
  } catch {
    throw new AztecSettlementError("contract_check_failed");
  }
  if (consumed) throw new AztecSettlementError("already_claimed");
  if (root === zeroHash) throw new AztecSettlementError("proof_pending");
  if (!equal(root, aztecClaimRoot(message, claim)))
    throw new AztecSettlementError("invalid_witness");
  const transaction = {
    chainId: route.l1ChainId,
    to: route.portal,
    data: encodeAztecClaim(claim),
    value: "0",
  };
  let gas: bigint;
  try {
    await client.call({
      account: gasPayer,
      to: transaction.to,
      data: transaction.data,
      value: 0n,
      blockNumber,
    });
    gas = await client.estimateGas({
      account: gasPayer,
      to: transaction.to,
      data: transaction.data,
      value: 0n,
    });
  } catch {
    throw new AztecSettlementError("simulation_failed");
  }
  return {
    broadcast: false as const,
    routeId: route.id,
    recipient: claim.recipient,
    amountBaseUnits: claim.amountBaseUnits,
    message,
    root,
    leafId: leafId.toString(),
    checkedAtBlock: blockNumber.toString(),
    transaction,
    estimatedGas: gas.toString(),
  };
}

export function loadSettlementRoutes(env: NodeJS.ProcessEnv = process.env) {
  try {
    const file = env.AZTEC_SETTLEMENT_ROUTES_FILE;
    const inline = env.AZTEC_SETTLEMENT_ROUTES_JSON;
    if (file && inline) throw new Error("choose one manifest source");
    // An absent configuration requires no filesystem access and cannot pick up legacy Hylsia signer settings.
    if (!file && !inline) return [];
    const raw = inline || readFileSync(file!, "utf8");
    if (Buffer.byteLength(raw) > 32_768) throw new Error("manifest too large");
    const { routes } = aztecSettlementManifestSchema.parse(JSON.parse(raw));
    for (const route of routes) {
      const network = AZTEC_NETWORKS[route.network];
      const l1 = AZTEC_SETTLEMENT_NETWORKS[route.network];
      if (
        route.l1ChainId !== network.l1ChainId ||
        route.rollupVersion !== network.rollupVersion ||
        !equal(route.outbox, l1.outbox) ||
        !equal(route.rollup, l1.rollup) ||
        !equal(route.token, l1.usdc) ||
        route.tokenDecimals !== 6
      ) {
        throw new Error("network mismatch");
      }
    }
    return routes;
  } catch {
    throw new AztecSettlementError("configuration_invalid");
  }
}

function readerFor(
  network: AztecNetworkId,
  env: NodeJS.ProcessEnv
): SettlementReader | null {
  const rpc =
    env[`AZTEC_SETTLEMENT_L1_RPC_${AZTEC_NETWORKS[network].l1ChainId}`];
  if (!rpc) return null;
  try {
    const url = new URL(rpc);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return createPublicClient({
      transport: http(rpc, { timeout: 4_000, retryCount: 0 }),
    });
  } catch {
    return null;
  }
}

/** Parameterless and identical for every visitor: no account, IP, recipient, or wallet session is queried. */
export async function getAztecSettlementReadiness(
  env: NodeJS.ProcessEnv = process.env
): Promise<AztecSettlementReadiness> {
  let routes: AztecSettlementRoute[];
  let invalid = false;
  try {
    routes = loadSettlementRoutes(env);
  } catch {
    routes = [];
    invalid = true;
  }
  const networks = await Promise.all(
    (Object.keys(AZTEC_NETWORKS) as AztecNetworkId[]).map(async network => {
      const route = routes.find(candidate => candidate.network === network);
      if (invalid)
        return {
          network,
          settlement: "unavailable" as const,
          reason: "configuration_invalid" as const,
        };
      if (!route)
        return {
          network,
          settlement: "unconfigured" as const,
          reason: "portal_not_configured" as const,
        };
      const client = readerFor(network, env);
      if (!client)
        return {
          network,
          settlement: "unavailable" as const,
          reason: "rpc_not_configured" as const,
        };
      try {
        await verifySettlementRoute(route, client);
        return { network, settlement: "verified" as const, reason: null };
      } catch {
        return {
          network,
          settlement: "unavailable" as const,
          reason: "contract_check_failed" as const,
        };
      }
    })
  );
  return { transfersEnabled: false, checkedAt: Date.now(), networks };
}

let readinessCache:
  | { at: number; pending: Promise<AztecSettlementReadiness> }
  | undefined;
export function getCachedAztecSettlementReadiness() {
  if (!readinessCache || Date.now() - readinessCache.at >= 15_000) {
    readinessCache = { at: Date.now(), pending: getAztecSettlementReadiness() };
  }
  return readinessCache.pending;
}

/** Operator tool entry point. Callers cannot supply a portal, RPC, signer or transaction target. */
export async function prepareConfiguredAztecClaim(
  value: AztecClaim,
  gasPayer: Address,
  env: NodeJS.ProcessEnv = process.env
) {
  const route = loadSettlementRoutes(env).find(
    route => route.id === value.routeId
  );
  const client = route && readerFor(route.network, env);
  if (!route || !client) throw new AztecSettlementError("route_unavailable");
  return prepareAztecClaim(route, value, client, gasPayer);
}
