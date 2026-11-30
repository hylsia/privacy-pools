import { PRIVACY_NETWORKS, POOL_ASSET } from "./config";
import { isMainnetChainId } from "@shared/privacy/mainnetTargets";
import { APPLICATION_PROFILES, applicationProfileForChain } from "@shared/privacy/applicationProfiles";

const mainnet = PRIVACY_NETWORKS.find(
  entry => isMainnetChainId(entry.network.chainId)
);
export const IS_MAINNET = !!mainnet;
const profile = mainnet ? applicationProfileForChain(mainnet.network.chainId) : null;
export const MAINNET_LABEL = profile ? APPLICATION_PROFILES[profile].label : "Mainnet";
export const ETH_ASSET_LABEL = POOL_ASSET.kind === "erc20" ? POOL_ASSET.symbol : IS_MAINNET
  ? "native ETH"
  : "testnet ETH";
export const ENVIRONMENT_NOTICE = IS_MAINNET
  ? `${MAINNET_LABEL} · single-operator trusted setup · not independently audited.`
  : "Testnet only. Not audited. Development trusted setup. Do not use real funds.";
