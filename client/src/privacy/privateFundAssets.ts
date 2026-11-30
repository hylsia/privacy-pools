import { POOL_ASSETS } from "@shared/privacy/assets";
import {
  applicationDeploymentsForAsset,
  applicationProfileAvailable,
  applicationProfileHref,
} from "@shared/privacy/applicationProfiles";

export const PRIVATE_FUND_ASSETS = ["usdc", "usdt"] as const;
export type PrivateFundAsset = (typeof PRIVATE_FUND_ASSETS)[number];

/** Pending tokens can show their pool status, but never borrow another token's deployment. */
export function privateFundAssetOption(asset: PrivateFundAsset) {
  const deployed = applicationProfileAvailable("ethereum-mainnet", asset);
  return {
    asset,
    token: POOL_ASSETS[asset],
    deployed,
    pool: deployed
      ? (applicationDeploymentsForAsset(asset)[1]?.pool ?? null)
      : null,
    href: applicationProfileHref(
      "/pools/private-fund",
      "ethereum-mainnet",
      asset
    ),
  };
}

/** Token changes need a full reload so API headers, proof scope and balances all use the same asset. */
export function selectPrivateFundAsset(options: {
  asset: PrivateFundAsset;
  current: boolean;
  busy: boolean;
  mainnetEnabled: boolean;
  lock: () => boolean;
  navigate: (href: string) => void;
}): boolean {
  if (options.current || options.busy || !options.mainnetEnabled) return false;
  if (!options.lock()) return false;
  options.navigate(privateFundAssetOption(options.asset).href);
  return true;
}
