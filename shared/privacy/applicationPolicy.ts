/** Application deposit policy only. Deployed contracts and existing exit rules are unchanged. */
import { betaDepositPolicyFor } from "./depositLimits";
import { networkById } from "./networks";
import { PROTOCOL_VERSION } from "./constants";
import { V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL, V2_PROTOCOL } from "./protocols";
import type { PoolAssetId } from "./assets";

export const FLAGSHIP_PROFILE = "ethereum-mainnet" as const;
export const FLAGSHIP_ASSET = "usdc" as const;
export const LEGACY_DEPOSIT_DISABLED =
  "Legacy v1 deposits are disabled in this app because of the duplicate-note H-01 issue. Restore your original v1 backup to access existing notes. Withdrawals and public exit remain subject to their normal conditions.";
export const MAINTENANCE_DEPOSIT_DISABLED =
  "This pool is in maintenance. New deposits are disabled in this app while beta deposits are limited to Ethereum USDC and Robinhood Chain USDG. Existing notes, withdrawals and public exit remain accessible under their normal conditions.";

export interface ApplicationDepositPolicy {
  state: "beta" | "maintenance" | "development" | "unavailable";
  allowed: boolean;
  reason: string | null;
}

export interface ApplicationPoolTarget {
  chainId: number;
  pool: string | null;
  protocol: string;
  assetId?: PoolAssetId;
}

export function applicationDepositPolicy(ref: ApplicationPoolTarget | null | undefined): ApplicationDepositPolicy {
  if (!ref?.pool) return { state: "unavailable", allowed: false, reason: "No pool is selected." };
  if (ref.protocol === PROTOCOL_VERSION)
    return { state: "maintenance", allowed: false, reason: LEGACY_DEPOSIT_DISABLED };
  const beta = betaDepositPolicyFor(ref);
  if (beta && ref.assetId === beta.assetId && ref.protocol === V2_ERC20_PROTOCOL)
    return { state: "beta", allowed: true, reason: null };
  if (networkById(ref.chainId)?.kind === "local" &&
      [V2_PROTOCOL, V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL].some(protocol => protocol === ref.protocol))
    return { state: "development", allowed: true, reason: null };
  return { state: "maintenance", allowed: false, reason: MAINTENANCE_DEPOSIT_DISABLED };
}

/** Call before wallet access, note allocation or deposit preparation. Never used for an exit. */
export function requireApplicationDeposit(ref: ApplicationPoolTarget): void {
  const policy = applicationDepositPolicy(ref);
  if (!policy.allowed) throw new Error(policy.reason!);
}
