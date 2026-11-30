/** ERC-20 records are kept separately because several assets may share one chain. */
import records from "../../config/erc20-deployments.json";
import pins from "../../config/erc20-application-releases.json";
import { assetAddress, isPoolAssetId, POOL_ASSETS, type PoolAssetId } from "./assets";
import { computeScope } from "./context";
import type { PoolDeployment } from "./deploymentTypes";
import { V2_ERC20_PROTOCOL } from "./protocols";

export const ERC20_DEPLOYMENTS = Object.freeze(records as PoolDeployment[]);
type ApplicationPin = Pick<PoolDeployment, "chainId" | "pool" | "deployBlock" | "releaseId" | "artifactManifestSha256" | "asset" | "assetId" | "assetDecimals" | "vkeySha256" | "withdrawVerifier" | "commitmentVerifier">;
const APPLICATION_PINS = pins as ApplicationPin[];

export function isAuthorizedERC20Deployment(record: PoolDeployment): boolean {
  if (record.protocol !== V2_ERC20_PROTOCOL || !isPoolAssetId(record.assetId) || record.assetId === "eth" || !record.asset) return false;
  if (!/^[0-9a-f]{64}$/.test(record.releaseId ?? "") || !/^[0-9a-f]{64}$/.test(record.artifactManifestSha256 ?? "") || !/^[0-9a-f]{64}$/.test(record.vkeySha256?.withdraw ?? "") || !/^[0-9a-f]{64}$/.test(record.vkeySha256?.commitment ?? "")) return false;
  const token = assetAddress(record.assetId, record.chainId);
  if (!token || token.toLowerCase() !== record.asset.toLowerCase() || record.assetDecimals !== POOL_ASSETS[record.assetId].decimals) return false;
  try { if (BigInt(record.scope) !== computeScope(record.pool, record.chainId, token)) return false; } catch { return false; }
  return APPLICATION_PINS.some(pin =>
    pin.chainId === record.chainId && pin.assetId === record.assetId && pin.asset?.toLowerCase() === record.asset?.toLowerCase()
    && pin.assetDecimals === record.assetDecimals && pin.pool.toLowerCase() === record.pool.toLowerCase()
    && pin.deployBlock === record.deployBlock && pin.releaseId === record.releaseId && pin.artifactManifestSha256 === record.artifactManifestSha256
    && pin.vkeySha256?.withdraw === record.vkeySha256?.withdraw && pin.vkeySha256?.commitment === record.vkeySha256?.commitment
    && pin.withdrawVerifier.toLowerCase() === record.withdrawVerifier.toLowerCase() && pin.commitmentVerifier.toLowerCase() === record.commitmentVerifier.toLowerCase());
}

export function erc20DeploymentsForAsset(asset: PoolAssetId): Readonly<Record<number, PoolDeployment>> {
  return Object.fromEntries(ERC20_DEPLOYMENTS.filter(record => record.assetId === asset).map(record => [record.chainId, record]));
}
