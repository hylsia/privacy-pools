import {
  concatHex,
  encodeFunctionData,
  encodePacked,
  isAddress,
  padHex,
  parseAbi,
  sha256,
  toFunctionSelector,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { z } from "zod";

export const AZTEC_FIELD_MODULUS =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const settlementAddress = z
  .string()
  .refine(
    (value): value is Address =>
      isAddress(value) && value.toLowerCase() !== zeroAddress,
    "Expected a nonzero Ethereum address"
  );
export const settlementHash = z
  .string()
  .regex(/^0x[\da-fA-F]{64}$/)
  .transform(value => value as Hex);
const field = settlementHash.refine(
  value =>
    /^0x[\da-fA-F]{64}$/.test(value) &&
    BigInt(value) > 0n &&
    BigInt(value) < AZTEC_FIELD_MODULUS
);
const uint = z
  .string()
  .regex(/^(0|[1-9]\d*)$/)
  .max(78)
  .pipe(z.string().refine(value => BigInt(value) < 2n ** 256n));

/** v6 withdrawal message ABI with Hylsia's one-time initialization lock. Not the resettable Aztec test portal. */
export const AZTEC_TOKEN_PORTAL_ABI = parseAbi([
  "function initializer() view returns (address)",
  "function underlying() view returns (address)",
  "function l2Bridge() view returns (bytes32)",
  "function outbox() view returns (address)",
  "function rollup() view returns (address)",
  "function rollupVersion() view returns (uint256)",
  "function withdraw(address recipient, uint256 amount, bool withCaller, uint256 epoch, uint256 numCheckpointsInEpoch, uint256 leafIndex, bytes32[] path)",
]);
export const AZTEC_OUTBOX_ABI = parseAbi([
  "function ROLLUP() view returns (address)",
  "function VERSION() view returns (uint256)",
  "function getRootData(uint256 epoch, uint256 numCheckpointsInEpoch) view returns (bytes32)",
  "function hasMessageBeenConsumedAtEpoch(uint256 epoch, uint256 leafId) view returns (bool)",
]);

/** Public, reviewed deployment pins. RPC URLs and service keys never belong in this manifest. */
export const aztecSettlementRouteSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    network: z.enum(["mainnet", "testnet"]),
    adapter: z.literal("hylsia-aztec-token-portal-v1"),
    l1ChainId: z.number().int().positive(),
    rollupVersion: z.number().int().positive(),
    portal: settlementAddress,
    portalCodeHash: settlementHash,
    outbox: settlementAddress,
    outboxCodeHash: settlementHash,
    rollup: settlementAddress,
    l2Bridge: field,
    token: settlementAddress,
    tokenDecimals: z.number().int().min(0).max(36),
    maxAmountBaseUnits: uint.pipe(
      z
        .string()
        .refine(value => BigInt(value) > 0n && BigInt(value) < 2n ** 128n)
    ),
  })
  .strict();
export type AztecSettlementRoute = z.infer<typeof aztecSettlementRouteSchema>;
export const aztecSettlementManifestSchema = z
  .object({
    version: z.literal(1),
    routes: z.array(aztecSettlementRouteSchema).max(2),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    if (
      new Set(manifest.routes.map(route => route.id)).size !==
        manifest.routes.length ||
      new Set(manifest.routes.map(route => route.network)).size !==
        manifest.routes.length
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Duplicate settlement route or network",
      });
    }
  });

/** Only public exit data. Neither an Aztec account nor deposit/note/claim secrets are accepted. */
export const aztecClaimSchema = z
  .object({
    routeId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    recipient: settlementAddress,
    amountBaseUnits: uint.pipe(
      z
        .string()
        .refine(value => BigInt(value) > 0n && BigInt(value) < 2n ** 128n)
    ),
    epoch: uint,
    numCheckpointsInEpoch: z.number().int().min(1).max(32),
    leafIndex: uint,
    siblingPath: z.array(settlementHash).max(255),
  })
  .strict()
  .superRefine((claim, ctx) => {
    if (BigInt(claim.leafIndex) >= 2n ** BigInt(claim.siblingPath.length)) {
      ctx.addIssue({
        code: "custom",
        path: ["leafIndex"],
        message: "Leaf index exceeds the proof path",
      });
    }
  });
export type AztecClaim = z.infer<typeof aztecClaimSchema>;

/** Aztec truncates the final SHA-256 byte, then prepends zero; this is NOT hash % field. */
function sha256ToField(value: Hex): Hex {
  return `0x00${sha256(value).slice(2, 64)}`;
}

/** Bind the recipient and full amount, with caller_on_l1=0 so any relayer can submit the same claim. */
export function aztecWithdrawalMessage(
  route: AztecSettlementRoute,
  claim: AztecClaim
): Hex {
  const content = sha256ToField(
    concatHex([
      toFunctionSelector("withdraw(address,uint256,address)"),
      padHex(claim.recipient, { size: 32 }),
      toHex(BigInt(claim.amountBaseUnits), { size: 32 }),
      padHex(zeroAddress, { size: 32 }),
    ])
  );
  return sha256ToField(
    encodePacked(
      ["bytes32", "uint256", "address", "uint256", "bytes32"],
      [
        route.l2Bridge,
        BigInt(route.rollupVersion),
        route.portal,
        BigInt(route.l1ChainId),
        content,
      ]
    )
  );
}

export function aztecClaimRoot(message: Hex, claim: AztecClaim): Hex {
  let node = message;
  let index = BigInt(claim.leafIndex);
  for (const sibling of claim.siblingPath) {
    node = sha256ToField(
      concatHex(index & 1n ? [sibling, node] : [node, sibling])
    );
    index >>= 1n;
  }
  return node;
}

/** Stable nullifier position shared by all partial roots of an epoch. */
export function aztecClaimLeafId(claim: AztecClaim): bigint {
  return 2n ** BigInt(claim.siblingPath.length) + BigInt(claim.leafIndex);
}

export function encodeAztecClaim(claim: AztecClaim): Hex {
  return encodeFunctionData({
    abi: AZTEC_TOKEN_PORTAL_ABI,
    functionName: "withdraw",
    args: [
      claim.recipient,
      BigInt(claim.amountBaseUnits),
      false,
      BigInt(claim.epoch),
      BigInt(claim.numCheckpointsInEpoch),
      BigInt(claim.leafIndex),
      claim.siblingPath,
    ],
  });
}

export const aztecSettlementReadinessSchema = z
  .object({
    transfersEnabled: z.literal(false),
    checkedAt: z.number().int().nonnegative(),
    networks: z
      .array(
        z
          .object({
            network: z.enum(["mainnet", "testnet"]),
            settlement: z.enum(["unconfigured", "verified", "unavailable"]),
            reason: z
              .enum([
                "portal_not_configured",
                "configuration_invalid",
                "rpc_not_configured",
                "contract_check_failed",
              ])
              .nullable(),
          })
          .strict()
      )
      .length(2),
  })
  .strict();
export type AztecSettlementReadiness = z.infer<
  typeof aztecSettlementReadinessSchema
>;
