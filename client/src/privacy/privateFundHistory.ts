import { isAddress, type Address, type Hex } from "viem";
import { z } from "zod";
import type { FundingPlan, FundingSubmission } from "./privateFund";

const address = z.string().refine(value => isAddress(value));
const uint = z.string().regex(/^\d+$/).max(78);
const fundingMetadataSchema = z.object({
  version: z.literal(1),
  provider: z.literal("polymarket"),
  chainId: z.union([z.literal(1), z.literal(4663)]),
  pool: address,
  recipient: address,
  wallet: address,
  token: address,
  decimals: z.number().int().min(0).max(36),
  netAmountWei: uint,
  estimatedPusdWei: uint,
  quoteId: z.string().min(1).max(256),
  reviewedAt: z.number().finite().nonnegative(),
  via: z.enum(["relayer", "self"]),
  minCover: z.number().int().min(1).max(10000).optional(),
  notBefore: z.number().finite().nonnegative().optional(),
});

/** Stored only inside the existing AES-GCM encrypted vault activity log. No note identifier or secret. */
export type FundingMetadata = z.infer<typeof fundingMetadataSchema>;
export interface FundingTransfer extends FundingMetadata {
  id: string;
  txHash: Hex;
  createdAt: number;
  status: "pending" | "confirmed" | "failed";
  error?: string;
  feeWei: string;
  nullifierHash?: string;
  metrics?: {
    proofStartedAt?: number;
    proofReadyAt?: number;
    submittedAt?: number;
    sourceConfirmedAt?: number;
    sourceGasWei?: string;
  };
}

export function fundingMetadata(plan: FundingPlan): FundingMetadata {
  return fundingMetadataSchema.parse({
    version: 1,
    provider: "polymarket",
    chainId: plan.intent.chainId,
    pool: plan.intent.pool,
    recipient: plan.recipient,
    wallet: plan.intent.wallet,
    token: plan.intent.token,
    decimals: plan.intent.decimals,
    netAmountWei: (plan.intent.amountWei - plan.intent.feeWei).toString(),
    estimatedPusdWei: plan.quote.estToTokenBaseUnit,
    quoteId: plan.quote.quoteId,
    reviewedAt: plan.createdAt,
    via: plan.intent.via,
    ...(plan.intent.minCover !== undefined
      ? { minCover: plan.intent.minCover }
      : {}),
    ...(plan.intent.notBefore !== undefined
      ? { notBefore: plan.intent.notBefore }
      : {}),
  });
}

export function parseFundingMetadata(
  value: unknown
): FundingMetadata | undefined {
  const result = fundingMetadataSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

export function assertFundingMetadata(
  record: FundingMetadata,
  context: FundingSubmission
): void {
  if (
    context.chainId !== record.chainId ||
    context.pool.toLowerCase() !== record.pool.toLowerCase() ||
    context.recipient.toLowerCase() !== record.recipient.toLowerCase() ||
    context.via !== record.via ||
    context.amountWei - context.feeWei !== BigInt(record.netAmountWei) ||
    context.amountWei <= context.feeWei
  ) {
    throw new Error(
      "Saved funding details do not match the withdrawal. Review funding again. Nothing was sent."
    );
  }
}

/** Validate decrypted data before using it for a status request or an explorer link. Legacy entries remain valid. */
export function readFundingTransfer(value: unknown): FundingTransfer | null {
  const parsed = z
    .object({
      id: z.string(),
      kind: z.literal("withdraw"),
      txHash: z.string().regex(/^0x[\da-fA-F]{64}$/),
      status: z.enum(["pending", "confirmed", "failed"]),
      createdAt: z.number().finite().nonnegative(),
      error: z.string().optional(),
      chainId: z.number().int(),
      pool: address,
      recipient: address,
      amountWei: z.bigint().positive(),
      feeWei: z.bigint().nonnegative().optional(),
      via: z.enum(["relayer", "self"]),
      funding: fundingMetadataSchema,
      fundingNullifier: uint.optional(),
      fundingMetrics: z
        .object({
          proofStartedAt: z.number().finite().nonnegative().optional(),
          proofReadyAt: z.number().finite().nonnegative().optional(),
          submittedAt: z.number().finite().nonnegative().optional(),
          sourceConfirmedAt: z.number().finite().nonnegative().optional(),
          sourceGasWei: uint.optional(),
        })
        .optional(),
    })
    .safeParse(value);
  if (!parsed.success) return null;
  const entry = parsed.data;
  // Fee must be known: a pending record without it may not yet describe a submitted withdrawal.
  if (entry.feeWei === undefined) return null;
  try {
    assertFundingMetadata(entry.funding, {
      ...entry,
      pool: entry.pool as Address,
      recipient: entry.recipient as Address,
      feeWei: entry.feeWei,
    });
  } catch {
    return null;
  }
  return {
    ...entry.funding,
    id: entry.id,
    txHash: entry.txHash as Hex,
    createdAt: entry.createdAt,
    status: entry.status,
    error: entry.error,
    feeWei: entry.feeWei.toString(),
    nullifierHash: entry.fundingNullifier,
    metrics: entry.fundingMetrics,
  };
}
