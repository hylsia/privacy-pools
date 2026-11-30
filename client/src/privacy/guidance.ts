/** The shared privacy model in the selected pool asset's integer units. */
export * from "@shared/privacy/guidance";
import * as base from "@shared/privacy/guidance";
import { standardAmountsForAsset } from "@shared/privacy/assets";
import { POOL_ASSET, POOL_ASSET_ID } from "./config";
import { formatPoolAmount } from "./format";
export const STANDARD_AMOUNTS = standardAmountsForAsset(POOL_ASSET_ID);
export const eth = (value: bigint) => formatPoolAmount(value, POOL_ASSET.decimals);
export const STANDARD_LADDER = `${STANDARD_AMOUNTS.map(eth).join(" · ")} ${POOL_ASSET.symbol}`;
export const isStandardAmount = (value: bigint) => base.isStandardAmount(value, STANDARD_AMOUNTS);
export const standardAmounts = (deposits: readonly base.AmountDeposit[], minimum = 0n) => base.standardAmounts(deposits, minimum, STANDARD_AMOUNTS);
export const depositAdvice = (value: bigint, deposits: readonly base.AmountDeposit[], minimum = 0n) => base.depositAdvice(value, deposits, minimum, { amounts: STANDARD_AMOUNTS, formatAmount: eth, symbol: POOL_ASSET.symbol });

/** Proof validity does not imply anonymity, especially with only one candidate deposit. */
export function withdrawalPrivacySummary(size: number): string {
  if (size < 1) return "No eligible deposit provides a verified anonymity set for this withdrawal.";
  if (size === 1) return "Only one eligible deposit is in this set, so the withdrawal can be linked to that deposit. A valid proof does not provide sender anonymity in this set.";
  return "The proof does not explicitly identify which eligible note is spent. Amounts, timing and the submitting wallet can still link the withdrawal to its source.";
}
