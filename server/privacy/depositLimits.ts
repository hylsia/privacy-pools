/** Read-only preflight on the API/relayer host. No signer and no deposit transaction. */
import { TRPCError } from "@trpc/server";
import { V2_ERC20_PROTOCOL } from "../../shared/privacy/protocols";
import {
  BETA_DEPOSIT_POLICY,
  BETA_DEPOSIT_POLICIES,
  type BetaDepositPolicy,
  type BetaCapacitiesAnswer,
  readBetaDepositCapacity,
} from "../../shared/privacy/depositLimits";
import { ensurePoolContract, withPoolDeadline } from "./asp";
import { getPublicClient } from "./chain";
import { chainConfig } from "./config";
import { withPoolAsset } from "./assetContext";

/** Fixed public pool for every visitor; even the request's asset header cannot select it. */
export async function getDepositCapacity(
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
) {
  return withPoolAsset(policy.assetId, async () => {
    const cfg = chainConfig(policy.chainId);
    if (
      !cfg.pool ||
      cfg.chainId !== policy.chainId ||
      cfg.pool.toLowerCase() !== policy.pool.toLowerCase() ||
      cfg.assetId !== policy.assetId ||
      cfg.protocol !== V2_ERC20_PROTOCOL ||
      cfg.asset?.toLowerCase() !== policy.asset.toLowerCase()
    )
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `The API does not serve the matching ${policy.chainId === 1 ? "Ethereum USDC" : "Robinhood USDG"} profile`,
      });
    try {
      return await withPoolDeadline(
        cfg,
        (async () => {
          await ensurePoolContract(policy.chainId);
          return readBetaDepositCapacity(
            getPublicClient(policy.chainId),
            policy
          );
        })()
      );
    } catch {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Beta capacity is unavailable. Retry when RPC reads recover.",
      });
    }
  });
}

/** Both fixed beta pools, even when one RPC is unavailable. The asset header never changes this scope. */
export async function getDepositCapacities(): Promise<BetaCapacitiesAnswer> {
  const results = await Promise.allSettled(
    BETA_DEPOSIT_POLICIES.map(policy => getDepositCapacity(policy))
  );
  const answer: BetaCapacitiesAnswer = { capacities: [], unavailable: [] };
  results.forEach((result, index) => {
    const policy = BETA_DEPOSIT_POLICIES[index];
    if (result.status === "fulfilled") answer.capacities.push(result.value);
    else
      answer.unavailable.push({
        chainId: policy.chainId,
        pool: policy.pool,
        assetId: policy.assetId,
      });
  });
  return answer;
}
