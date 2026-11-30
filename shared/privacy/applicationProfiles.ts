/** Explicit application activation, separate from independent release approval and deployment signing. */
import type { PoolDeployment } from "./deploymentTypes";
import { DEPLOYMENTS } from "./deployments";
import ethereumDeployment from "../../contracts/deployments/1.json";
import robinhoodDeployment from "../../contracts/deployments/4663.json";
import { V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL } from "./protocols";
import { readPoolAsset, selectedPoolAsset, POOL_ASSET_IDS, type PoolAssetId } from "./assets";
import { FLAGSHIP_ASSET, FLAGSHIP_PROFILE } from "./applicationPolicy";
import { erc20DeploymentsForAsset, isAuthorizedERC20Deployment } from "./erc20Deployments";
import { networkById, resolveNetworks, type EnvReader } from "./networks";

export const APPLICATION_PROFILES = Object.freeze({
  "robinhood-testnet": Object.freeze({
    chainId: 46630, label: "Robinhood Chain Testnet", short: "Testnet",
    detail: "Testnet ETH · Chain 46630", protocol: "hylsia-pp-v1" as const,
  }),
  "robinhood-mainnet": Object.freeze({
    chainId: 4663, label: "Robinhood Chain Mainnet", short: "Robinhood",
    detail: "Native ETH · Chain 4663", protocol: V2_ETH_PROTOCOL,
  }),
  "ethereum-mainnet": Object.freeze({
    chainId: 1, label: "Ethereum Mainnet", short: "Ethereum",
    detail: "Native ETH · Chain 1", protocol: V2_ETH_PROTOCOL,
  }),
});
export type ApplicationProfile = keyof typeof APPLICATION_PROFILES;
export const APPLICATION_PROFILE_NAMES = Object.freeze(
  Object.keys(APPLICATION_PROFILES) as ApplicationProfile[]
);
export function mainnetApplicationEnabled(
  value: string | undefined,
  production: boolean
): boolean {
  const setting = value?.trim();
  return setting === "true" || (!setting && production);
}
export const ETHEREUM_APPLICATION_RELEASE = Object.freeze(
  ethereumDeployment as PoolDeployment
);
export const ROBINHOOD_APPLICATION_RELEASE = Object.freeze(
  robinhoodDeployment as PoolDeployment
);
const APPLICATION_RELEASE_PINS = Object.freeze({
  1: Object.freeze({
    pool: "0xac84cfac0a7c55760197b0681576cd27837ccfea",
    deployBlock: "26465235",
    releaseId: "23f30ccaa7c30be08724c67b226d37d51b6d4a0310866807f4c73637e54031ef",
    artifactManifestSha256: "546ae336183d51bf580d7118b5a945581d6d2bdbb988b12d305e338350e55c32",
  }),
  4663: Object.freeze({
    pool: "0xac84cfac0a7c55760197b0681576cd27837ccfea",
    deployBlock: "120668703",
    releaseId: "dfae896b8433c612d8da5dcde8dfcc2c402a3dd63dab8134d1304409b947be4a",
    artifactManifestSha256: "835e3fef5f0c114830e2f39b6120806db02691588bab9a75f34a1a5a55568b71",
  }),
});
export function isAuthorizedApplicationRelease(
  record: PoolDeployment
): boolean {
  if (record.protocol === V2_ERC20_PROTOCOL) return isAuthorizedERC20Deployment(record);
  if (record.chainId !== 1 && record.chainId !== 4663) return false;
  const pin = APPLICATION_RELEASE_PINS[record.chainId];
  return (
    record.protocol === V2_ETH_PROTOCOL &&
    record.pool.toLowerCase() === pin.pool &&
    record.deployBlock === pin.deployBlock &&
    record.releaseId === pin.releaseId &&
    record.artifactManifestSha256 === pin.artifactManifestSha256 &&
    record.vkeySha256?.withdraw ===
      "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501" &&
    record.vkeySha256?.commitment ===
      "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
  );
}
export const APPLICATION_DEPLOYMENTS: Readonly<Record<number, PoolDeployment>> =
  Object.freeze({
    ...DEPLOYMENTS,
    1: ETHEREUM_APPLICATION_RELEASE,
    4663: ROBINHOOD_APPLICATION_RELEASE,
  });

export function applicationDeploymentsForAsset(asset: PoolAssetId): Readonly<Record<number, PoolDeployment>> {
  return asset === "eth" ? APPLICATION_DEPLOYMENTS : erc20DeploymentsForAsset(asset);
}

/** Pending mainnets remain unavailable until an exact deployed release is authorized. */
export function applicationProfileAvailable(profile: ApplicationProfile, asset: PoolAssetId = "eth"): boolean {
  if (profile === "robinhood-testnet") return asset === "eth";
  const record = applicationDeploymentsForAsset(asset)[APPLICATION_PROFILES[profile].chainId];
  return !!record && isAuthorizedApplicationRelease(record);
}

export function applicationProfileForChain(chainId: number): ApplicationProfile | null {
  return APPLICATION_PROFILE_NAMES.find(profile => APPLICATION_PROFILES[profile].chainId === chainId) ?? null;
}

export function selectedApplicationProfile(
  search: string,
  pathname = ""
): ApplicationProfile | null {
  const values = new URLSearchParams(search).getAll("environment");
  if (values.length === 0) {
    if (/^\/pools\/(?:robinhood-mainnet|4663)(?:\/|$)/.test(pathname))
      return "robinhood-mainnet";
    if (/^\/pools\/(?:ethereum-mainnet|1)(?:\/|$)/.test(pathname))
      return "ethereum-mainnet";
    if (/^\/pools\/(?:robinhood-testnet|46630)(?:\/|$)/.test(pathname))
      return "robinhood-testnet";
  }
  return values.length === 1 && Object.hasOwn(APPLICATION_PROFILES, values[0])
    ? values[0] as ApplicationProfile
    : null;
}

/** Public default; explicit URLs/build selections and local or test-only builds retain their own vault scope. */
export function applicationSelection(options: {
  search: string;
  pathname?: string;
  mainnetEnabled: boolean;
  configuredAsset?: string;
  configuredChainIds?: string;
}): { asset: PoolAssetId; profile: ApplicationProfile | null } {
  const { search, pathname = "", mainnetEnabled, configuredAsset, configuredChainIds } = options;
  const chainIds = configuredChainIds?.split(",").map(value => Number(value.trim())).filter(Boolean) ?? [];
  const local = chainIds.some(chainId => networkById(chainId)?.kind === "local");
  if (!mainnetEnabled || local)
    return { asset: selectedPoolAsset(search, readPoolAsset(configuredAsset)), profile: null };
  let explicit = selectedApplicationProfile(search, pathname);
  // Old native-asset pool links must still open the original pool and backup format.
  const address = pathname.match(/^\/pools\/(?:[^/]+\/)?(0x[0-9a-fA-F]{40})\/?$/)?.[1];
  if (!explicit && address && !new URLSearchParams(search).has("environment")) {
    explicit = [FLAGSHIP_PROFILE, ...APPLICATION_PROFILE_NAMES.filter(profile => profile !== FLAGSHIP_PROFILE)]
      .find(profile => POOL_ASSET_IDS.some(asset => applicationDeploymentsForAsset(asset)[APPLICATION_PROFILES[profile].chainId]?.pool.toLowerCase() === address.toLowerCase())) ?? null;
  }
  const pathAsset = explicit && address ? POOL_ASSET_IDS.find(asset =>
    applicationDeploymentsForAsset(asset)[APPLICATION_PROFILES[explicit].chainId]?.pool.toLowerCase() === address.toLowerCase()) : undefined;
  const configuredProfile = chainIds.length === 1 ? applicationProfileForChain(chainIds[0]) : null;
  const configured = !!configuredAsset?.trim();
  const asset = selectedPoolAsset(search, pathAsset ?? (explicit ? "eth" : configured ? readPoolAsset(configuredAsset) : FLAGSHIP_ASSET));
  return { asset, profile: explicit ?? (configured ? configuredProfile : null) ?? FLAGSHIP_PROFILE };
}

/** Same-origin navigation only. A profile selects a fixed deployment, never an arbitrary pool or key. */
export function applicationProfileHref(
  href: string,
  profile: ApplicationProfile | null,
  asset: PoolAssetId = "eth"
): string {
  if (!profile || !href.startsWith("/") || href.startsWith("//")) return href;
  const url = new URL(href, "https://hylsia.invalid");
  if (url.pathname === "/pools/stealth") {
    // The isolated workspace's explicit selection must survive the global pool navigation wrapper.
    if (["stealthScope", "environment", "asset"].some(key => url.searchParams.has(key))) return url.pathname + url.search + url.hash;
    url.searchParams.delete("environment"); url.searchParams.delete("asset");
    url.searchParams.set("stealthScope", profile === "robinhood-mainnet" ? "robinhood-usdg" : "ethereum-usdc");
    return url.pathname + url.search + url.hash;
  }
  if (["/pools/monero", "/pools/monero/local", "/docs/monero"].includes(url.pathname)) {
    url.searchParams.delete("environment");
    url.searchParams.delete("asset");
    return url.pathname + url.search + url.hash;
  }
  url.searchParams.set("environment", profile);
  if (asset !== "eth") url.searchParams.set("asset", asset);
  else url.searchParams.delete("asset");
  return url.pathname + url.search + url.hash;
}

export function applicationProfileReader(
  read: EnvReader,
  profile: ApplicationProfile,
  asset: PoolAssetId = readPoolAsset(read("PRIVACY_ASSET"))
): EnvReader {
  const selected = APPLICATION_PROFILES[profile];
  const record = applicationDeploymentsForAsset(asset)[selected.chainId];
  return name => {
    if (name === "PRIVACY_ASSET") return asset;
    if (name === "PRIVACY_CHAIN_IDS")
      return String(selected.chainId);
    if (name === "PRIVACY_CHAIN_ID") return undefined;
    if (name === "PRIVACY_PROTOCOL")
      return asset === "eth" ? selected.protocol : V2_ERC20_PROTOCOL;
    if (asset !== "eth") {
      if (name === `PRIVACY_POOL_ADDRESS_${selected.chainId}`) return record?.pool;
      if (name === `PRIVACY_POOL_DEPLOY_BLOCK_${selected.chainId}`) return record?.deployBlock;
      if (/^PRIVACY_RELAYER_MIN_FEE_WEI(?:_\d+)?$/.test(name)) return read(`${name}_${asset.toUpperCase()}`);
      // A native-asset service signer is not implicitly authorized for another pool.
      if (/^PRIVACY_(?:ASP_POSTMAN|RELAYER)_PRIVATE_KEY(?:_\d+)?(?:_FILE)?$/.test(name)) {
        const file = name.endsWith("_FILE");
        const base = file ? name.slice(0, -5) : name;
        return read(`${base}_${asset.toUpperCase()}${file ? "_FILE" : ""}`);
      }
    }
    // The default testnet service key must never silently acquire mainnet authority.
    if (
      profile !== "robinhood-testnet" &&
      /^PRIVACY_(?:ASP_POSTMAN|RELAYER)_PRIVATE_KEY(?:_FILE)?$/.test(name)
    )
      return undefined;
    return read(name);
  };
}

/** Owner-authorized activation for exact deployed single-operator packages; no independent audit is claimed. */
export function resolveApplicationNetworks(read: EnvReader) {
  const asset = readPoolAsset(read("PRIVACY_ASSET"));
  const enabled = mainnetApplicationEnabled(
    read("PRIVACY_ENABLE_MAINNET_APP"),
    read("NODE_ENV") === "production"
  );
  const deployments = enabled ? applicationDeploymentsForAsset(asset) : asset === "eth" ? DEPLOYMENTS : {};
  const resolved = resolveNetworks(read, deployments);
  if (!enabled) return resolved;
  for (const item of resolved.networks) {
    const release = deployments[item.network.chainId];
    if (
      !release || !isAuthorizedApplicationRelease(release) ||
      item.network.chainId !== release.chainId ||
      item.protocol !== release.protocol ||
      item.pool?.toLowerCase() !== release.pool.toLowerCase() ||
      item.deployBlock !== BigInt(release.deployBlock)
    )
      continue;
    // Preserve all address, scope, protocol and final-artifact binding errors. The generic reviewed route stays closed.
    item.problems = item.problems.filter(
      problem => problem !== "mainnet_release_blocked"
    );
    item.warnings = item.warnings.filter(
      message => !message.startsWith("Mainnet release blocked:")
    );
    item.warnings.push(
      `Owner-authorized single-operator ${item.network.name} release; not independently audited. Publisher signatures are approved in its wallet.`
    );
  }
  return resolved;
}
