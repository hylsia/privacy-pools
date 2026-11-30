import { isAddress, zeroAddress, type Address, type Hex } from "viem";
import { z } from "zod";
import type { WithdrawalSubmission } from "./submissionGuard";
import { requirePrivateFundingRelayer } from "./privateFundWorkflow";
import { requirePrivateFundEnabled } from "../../../shared/privacy/features";

// Official bridge and collateral registry: https://docs.polymarket.com/resources/contracts
export const POLYMARKET_BRIDGE = "https://bridge.polymarket.com";
export const POLYMARKET_COLLATERAL =
  "0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB" as Address;
export const FUND_REVIEW_TTL_MS = 5 * 60_000;
const address = z
  .string()
  .refine(value => isAddress(value), "Invalid bridge address");
const uint = z.string().regex(/^\d+$/).max(78);
const usd = z.number().finite().nonnegative();
const assetSchema = z.object({
  chainId: z.string().min(1).max(64),
  chainName: z.string().max(120),
  token: z.object({
    address: z.string().min(1).max(160),
    decimals: z.number().int().min(0).max(36),
    symbol: z.string().max(40),
  }),
  minCheckoutUsd: usd,
});
const quoteSchema = z.object({
  quoteId: z.string().min(1).max(256),
  estInputUsd: usd,
  estOutputUsd: usd,
  estToTokenBaseUnit: uint.refine(value => BigInt(value) > 0n),
  estCheckoutTimeMs: z.number().finite().nonnegative(),
  estFeeBreakdown: z.object({ totalImpactUsd: usd }).optional(),
});
const activitySchema = z.object({
  fromChainId: z.string().max(64),
  fromTokenAddress: z.string().max(160),
  fromAmountBaseUnit: uint,
  toChainId: z.string().max(64),
  toTokenAddress: z.string().max(160),
  status: z.string().min(1).max(64),
  txHash: z
    .string()
    .regex(/^0x[\da-fA-F]{64}$/)
    .nullable()
    .optional(),
  createdTimeMs: z.number().finite().nonnegative().optional(),
});
export type BridgeAsset = z.infer<typeof assetSchema>;
export type BridgeQuote = z.infer<typeof quoteSchema>;
export type BridgeActivity = z.infer<typeof activitySchema>;
export interface FundingIntent {
  chainId: number;
  pool: Address;
  poolKey: string;
  token: Address;
  decimals: number;
  noteKey: string; // Local binding only. Never sent to the bridge.
  amountWei: bigint;
  feeWei: bigint;
  via: "relayer" | "self";
  wallet: Address;
  minCover?: number;
  notBefore?: number;
}
export interface FundingPlan {
  intent: FundingIntent;
  fingerprint: string;
  recipient: Address;
  quote: BridgeQuote;
  createdAt: number;
  expiresAt: number;
}
export type FundingSubmission = WithdrawalSubmission;
export interface FundingActivityRoute {
  chainId: number;
  token: string;
  netAmountWei: string;
}
export const usableAddress = (value: string): value is Address =>
  isAddress(value) && value.toLowerCase() !== zeroAddress;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function fundingFingerprint(intent: FundingIntent): string {
  return JSON.stringify([
    intent.chainId,
    intent.pool.toLowerCase(),
    intent.poolKey,
    intent.token.toLowerCase(),
    intent.decimals,
    intent.noteKey,
    intent.amountWei.toString(),
    intent.feeWei.toString(),
    intent.via,
    intent.wallet.toLowerCase(),
    intent.minCover ?? 1,
    intent.notBefore ?? 0,
  ]);
}

export function supportedFundingAsset(
  assets: BridgeAsset[],
  intent: Pick<FundingIntent, "chainId" | "token" | "decimals">
): BridgeAsset {
  // Mainnet only. A familiar symbol on another contract or a test network is never sufficient.
  if (![1, 4663].includes(intent.chainId))
    throw new Error(
      "Polymarket funding requires a supported mainnet pool. Choose a mainnet network above."
    );
  const source = assets.find(
    a =>
      a.chainId === String(intent.chainId) &&
      same(a.token.address, intent.token) &&
      a.token.decimals === intent.decimals
  );
  const destination = assets.find(
    a =>
      a.chainId === "137" &&
      same(a.token.address, POLYMARKET_COLLATERAL) &&
      a.token.decimals === 6
  );
  if (!source || !destination)
    throw new Error(
      "This pool asset or the Polygon pUSD destination is not supported by the bridge right now."
    );
  return source;
}

async function bridgeRequest(
  path: string,
  body?: object,
  signal?: AbortSignal
): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const response = await fetch(`${POLYMARKET_BRIDGE}${path}`, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Bridge request failed");
    return await response.json();
  } catch {
    throw new Error(
      signal?.aborted
        ? "Funding review cancelled."
        : "Polymarket bridge is unavailable. Try again before sending funds."
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export async function getFundingAssets(
  signal?: AbortSignal
): Promise<BridgeAsset[]> {
  requirePrivateFundEnabled();
  const parsed = z
    .object({ supportedAssets: z.array(assetSchema).max(10_000) })
    .safeParse(await bridgeRequest("/supported-assets", undefined, signal));
  if (!parsed.success)
    throw new Error(
      "The bridge returned an invalid asset list. Funding is unavailable."
    );
  return parsed.data.supportedAssets;
}

export async function createFundingPlan(
  intent: FundingIntent,
  signal?: AbortSignal
): Promise<FundingPlan> {
  requirePrivateFundEnabled();
  requirePrivateFundingRelayer(intent.via);
  if (!usableAddress(intent.wallet) || same(intent.wallet, intent.pool))
    throw new Error("Enter your Polymarket account wallet address.");
  if (
    !intent.noteKey ||
    intent.feeWei < 0n ||
    intent.amountWei <= intent.feeWei
  )
    throw new Error("The amount must exceed the relayer fee.");
  const source = supportedFundingAsset(await getFundingAssets(signal), intent);
  const quote = await requestFundingQuote(intent, source, signal);
  const result = z
    .object({ address: z.object({ evm: address }) })
    .safeParse(
      await bridgeRequest("/deposit", { address: intent.wallet }, signal)
    );
  if (
    !result.success ||
    !usableAddress(result.data.address.evm) ||
    same(result.data.address.evm, intent.pool) ||
    same(result.data.address.evm, intent.wallet)
  ) {
    throw new Error(
      "The bridge returned an invalid deposit address. Nothing was sent."
    );
  }
  const createdAt = Date.now();
  return {
    intent: { ...intent },
    fingerprint: fundingFingerprint(intent),
    recipient: result.data.address.evm as Address,
    quote,
    createdAt,
    expiresAt: createdAt + FUND_REVIEW_TTL_MS,
  };
}

async function requestFundingQuote(
  intent: FundingIntent,
  source: BridgeAsset,
  signal?: AbortSignal
): Promise<BridgeQuote> {
  // Whitelisted fields only: no note commitment, proof, seed, pool address or Hylsia identifier leaves the device.
  const quoteResult = quoteSchema.safeParse(
    await bridgeRequest(
      "/quote",
      {
        fromAmountBaseUnit: (intent.amountWei - intent.feeWei).toString(),
        fromChainId: String(intent.chainId),
        fromTokenAddress: source.token.address,
        recipientAddress: intent.wallet,
        toChainId: "137",
        toTokenAddress: POLYMARKET_COLLATERAL,
      },
      signal
    )
  );
  if (!quoteResult.success)
    throw new Error("The bridge returned an invalid quote. Nothing was sent.");
  const quote = quoteResult.data;
  if (quote.estInputUsd < source.minCheckoutUsd)
    throw new Error(
      `Bridge minimum is $${source.minCheckoutUsd}. Increase the amount after the relayer fee.`
    );
  return quote;
}

/** Called again after proving and any wallet network switch, immediately before submission. */
export function assertFundingPlan(
  plan: FundingPlan,
  currentFingerprint: string | null,
  submission: FundingSubmission,
  now = Date.now()
): void {
  requirePrivateFundingRelayer(plan.intent.via);
  requirePrivateFundingRelayer(submission.via);
  const i = plan.intent;
  if (
    now >= plan.expiresAt ||
    currentFingerprint !== plan.fingerprint ||
    fundingFingerprint(i) !== plan.fingerprint ||
    submission.chainId !== i.chainId ||
    !same(submission.pool, i.pool) ||
    !same(submission.recipient, plan.recipient) ||
    submission.amountWei !== i.amountWei ||
    submission.feeWei !== i.feeWei ||
    submission.via !== i.via
  ) {
    throw new Error(
      "Funding details changed or the review expired. Review funding again. Nothing was submitted."
    );
  }
}

export async function refreshFundingSupport(
  plan: FundingPlan,
  signal?: AbortSignal
): Promise<void> {
  requirePrivateFundEnabled();
  const source = supportedFundingAsset(
    await getFundingAssets(signal),
    plan.intent
  );
  if (plan.quote.estInputUsd < source.minCheckoutUsd)
    throw new Error("The bridge minimum changed. Review funding again.");
  // The source price can move while proving, even if the published USD minimum is unchanged.
  await requestFundingQuote(plan.intent, source, signal);
}

export async function getFundingActivity(
  recipient: Address,
  signal?: AbortSignal,
  since?: number
): Promise<BridgeActivity[]> {
  if (!usableAddress(recipient)) throw new Error("Invalid bridge address");
  const rows: BridgeActivity[] = [];
  const cursors = new Set<string>();
  let cursor: string | null | undefined;
  for (let page = 0; page < 10; page++) {
    const result = z
      .object({
        transactions: z.array(activitySchema).max(50),
        nextCursor: z.string().min(1).max(2048).nullable().optional(),
      })
      .safeParse(
        await bridgeRequest(
          `/status/${recipient}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          undefined,
          signal
        )
      );
    if (!result.success)
      throw new Error(
        "Bridge activity is unavailable. Check your source transaction and Polymarket balance before sending again."
      );
    rows.push(...result.data.transactions);
    cursor = result.data.nextCursor;
    if (!cursor || since === undefined) return rows;
    if (cursors.has(cursor))
      throw new Error(
        "Bridge returned a repeated history cursor. Check again later; do not resend funding."
      );
    cursors.add(cursor);
    // Pages may be empty or short even when older history exists: continue until the provider ends pagination.
  }
  throw new Error(
    "Bridge history exceeds this check’s limit. Use the bridge provider’s support to trace this transfer; do not resend it."
  );
}

/** Status has destination hashes, not origin hashes. A match is a candidate, never proof of this transfer's credit. */
export function matchingFundingActivity(
  rows: BridgeActivity[],
  plan: FundingPlan | FundingActivityRoute,
  submittedAt: number
): BridgeActivity[] {
  const route: FundingActivityRoute =
    "intent" in plan
      ? {
          chainId: plan.intent.chainId,
          token: plan.intent.token,
          netAmountWei: (plan.intent.amountWei - plan.intent.feeWei).toString(),
        }
      : plan;
  return rows.filter(
    row =>
      row.createdTimeMs !== undefined &&
      row.createdTimeMs >= submittedAt &&
      row.fromChainId === String(route.chainId) &&
      same(row.fromTokenAddress, route.token) &&
      BigInt(row.fromAmountBaseUnit) === BigInt(route.netAmountWei) &&
      row.toChainId === "137" &&
      same(row.toTokenAddress, POLYMARKET_COLLATERAL)
  );
}

export type SubmittedFunding = {
  plan: FundingPlan;
  txHash: Hex;
  submittedAt: number;
};
