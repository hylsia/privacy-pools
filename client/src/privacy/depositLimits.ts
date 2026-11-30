import type { PublicClient } from "viem";
import {
  BETA_DEPOSIT_POLICY,
  assertBetaDepositAmount,
  assertBetaDepositCapacity,
  readBetaDepositCapacity,
  betaDepositPolicyFor,
  checkedBetaCapacity,
  selectBetaCapacity,
  type BetaDepositCapacity,
  type BetaDepositPolicy,
  type BetaCapacitiesAnswer,
} from "@shared/privacy/depositLimits";
import type { PoolRef } from "./config";

/** A visitor-wide scheduled answer, never fetched by the deposit action. */
export interface BetaCapacityComparison {
  data?: BetaDepositCapacity;
  failed: boolean;
  fetchedAt: number;
}

export const BETA_CAPACITY_SCHEDULE = Object.freeze({
  refetchInterval: BETA_DEPOSIT_POLICY.refreshIntervalMs,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  retry: false,
});

export function requireBetaCapacityComparison(
  snapshot: BetaCapacityComparison,
  now = Date.now(),
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): BetaDepositCapacity {
  if (
    snapshot.failed ||
    !snapshot.data ||
    !Number.isFinite(snapshot.fetchedAt) ||
    snapshot.fetchedAt <= 0 ||
    now < snapshot.fetchedAt ||
    now - snapshot.fetchedAt > policy.comparisonMaxAgeMs
  )
    throw new Error(
      "Beta API capacity comparison is unavailable or stale. Wait for the next scheduled update."
    );
  return checkedBetaCapacity(snapshot.data, policy);
}

/** Run only in the deposit action, before approval and again before asking the wallet to deposit. */
export async function checkDepositLimits(options: {
  ref: PoolRef;
  amount: bigint;
  client: PublicClient;
  comparison: BetaCapacityComparison;
  now?: number;
}): Promise<void> {
  const policy = betaDepositPolicyFor(options.ref);
  if (!policy) return;
  assertBetaDepositAmount(options.amount, policy);
  const local = await readBetaDepositCapacity(options.client, policy);
  assertBetaDepositCapacity(options.amount, local, policy);
  // The local RPC is primary. API data cannot authorize or override a rejected local check.
  // Comparing the selected amount happens only here, never in a server request.
  assertBetaDepositCapacity(
    options.amount,
    requireBetaCapacityComparison(options.comparison, options.now, policy),
    policy
  );
}

export interface BetaCapacitySnapshot {
  data?: BetaCapacitiesAnswer;
  failed: boolean;
  fetchedAt: number;
}
/** Selects on the device from the same public all-pool answer; no API request is made here. */
export function capacityComparisonFor(
  ref: PoolRef | null,
  snapshot: BetaCapacitySnapshot
): BetaCapacityComparison {
  try {
    const data = selectBetaCapacity(snapshot.data, ref);
    return {
      data,
      failed: snapshot.failed || (!!snapshot.data && !data),
      fetchedAt: snapshot.fetchedAt,
    };
  } catch {
    return { failed: true, fetchedAt: snapshot.fetchedAt };
  }
}
