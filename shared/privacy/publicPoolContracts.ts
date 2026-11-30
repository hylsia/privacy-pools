import {
  APPLICATION_PROFILES,
  applicationDeploymentsForAsset,
  applicationProfileAvailable,
  type ApplicationProfile,
} from "./applicationProfiles";
import { applicationDepositPolicy } from "./applicationPolicy";
import { POOL_ASSETS, POOL_ASSET_IDS } from "./assets";
import { networkById } from "./networks";
import { readPrivacyProtocol } from "./protocols";

export const PUBLIC_POOL_PROFILES: readonly ApplicationProfile[] = [
  "ethereum-mainnet",
  "robinhood-mainnet",
  "robinhood-testnet",
];

/** Publish the same chain/asset releases offered by the application, including pools in maintenance. */
export const PUBLIC_POOL_CONTRACTS = PUBLIC_POOL_PROFILES.flatMap(profile => {
  const { chainId, label } = APPLICATION_PROFILES[profile];
  const network = networkById(chainId)!;
  // Ethereum source publication is recorded on Blockscout. Its contract tab uses the same URL format as Robinhood.
  const sourceExplorer =
    chainId === 1 ? "https://eth.blockscout.com" : network.explorer!.url;
  return POOL_ASSET_IDS.filter(assetId =>
    applicationProfileAvailable(profile, assetId)
  ).map(assetId => {
    const deployment = applicationDeploymentsForAsset(assetId)[chainId];
    const protocol = readPrivacyProtocol(deployment.protocol);
    return {
      profile,
      label,
      network,
      asset: POOL_ASSETS[assetId],
      deployment,
      protocol,
      sourceExplorer,
      contractUrl: `${sourceExplorer}/address/${deployment.pool}?tab=contract`,
      depositPolicy: applicationDepositPolicy({
        chainId,
        pool: deployment.pool,
        protocol,
        assetId,
      }),
    };
  });
});

export const BETA_POOL_CONTRACTS = PUBLIC_POOL_CONTRACTS.filter(
  pool => pool.depositPolicy.state === "beta"
);
