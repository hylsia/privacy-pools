import { useQuery } from "@tanstack/react-query";
import {
  BETA_DEPOSIT_POLICY,
  readBetaDepositCapacity,
  betaDepositPolicyFor,
} from "@shared/privacy/depositLimits";
import { publicClientFor, type PoolRef } from "./config";
import { trpc } from "@/lib/trpc";
import {
  requireBetaCapacityComparison,
  capacityComparisonFor,
} from "./depositLimits";

/** Public pool balance only. No wallet, note, selected amount or deposit secret is requested. */
export function useBetaDepositCapacity(ref: PoolRef | null) {
  const policy = betaDepositPolicyFor(ref);
  // Observe the provider's scheduled public snapshot; this form never fetches API data.
  const api = trpc.privacy.deposit.capacities.useQuery(undefined, {
    enabled: false,
  });
  const local = useQuery({
    queryKey: ["beta-deposit-capacity", ref?.chainId, ref?.pool.toLowerCase()],
    queryFn: () =>
      readBetaDepositCapacity(publicClientFor(ref!.chainId), policy!),
    enabled: !!policy,
    refetchInterval:
      policy?.refreshIntervalMs ?? BETA_DEPOSIT_POLICY.refreshIntervalMs,
    staleTime: 0,
    retry: false,
  });
  let comparisonUnavailable = false;
  if (!api.isPending) {
    try {
      requireBetaCapacityComparison(
        capacityComparisonFor(ref, {
          data: api.data,
          failed: api.isError,
          fetchedAt: api.dataUpdatedAt,
        }),
        Date.now(),
        policy ?? BETA_DEPOSIT_POLICY
      );
    } catch {
      comparisonUnavailable = true;
    }
  }
  return {
    ...local,
    data: api.isPending ? undefined : local.data,
    isError: local.isError || comparisonUnavailable,
  };
}
