/** Asset metadata comes from issuer registries; balances and proofs use integer base units. */
import { formatUnits, parseUnits, type Address } from "viem";
import { NATIVE_ASSET } from "./constants";

export const POOL_ASSETS = Object.freeze({
  eth: Object.freeze({
    id: "eth", symbol: "ETH", name: "Ether", decimals: 18, kind: "native", logo: "/crypto-icons/eth.svg",
    tokens: {}, source: "https://docs.robinhood.com/chain/connecting/",
  }),
  usdg: Object.freeze({
    id: "usdg", symbol: "USDG", name: "Global Dollar", decimals: 6, kind: "erc20", logo: "/crypto-icons/usdg.png",
    tokens: {
      1: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
      4663: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    },
    source: "https://docs.paxos.com/guides/stablecoin/usdg/mainnet",
  }),
  usdc: Object.freeze({
    id: "usdc", symbol: "USDC", name: "USD Coin", decimals: 6, kind: "erc20", logo: "/crypto-icons/usdc.svg",
    tokens: { 1: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    source: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
  }),
  usdt: Object.freeze({
    id: "usdt", symbol: "USDT", name: "Tether USD", decimals: 6, kind: "erc20", logo: "/crypto-icons/usdt.svg",
    tokens: { 1: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
    source: "https://tether.to/en/supported-protocols/",
  }),
} as const);

export type PoolAssetId = keyof typeof POOL_ASSETS;
export type PoolAsset = (typeof POOL_ASSETS)[PoolAssetId];
export const POOL_ASSET_IDS = Object.freeze(Object.keys(POOL_ASSETS) as PoolAssetId[]);
export const isPoolAssetId = (value: unknown): value is PoolAssetId =>
  typeof value === "string" && Object.hasOwn(POOL_ASSETS, value);

export function readPoolAsset(value: string | undefined): PoolAssetId {
  const asset = value?.trim() || "eth";
  if (!isPoolAssetId(asset)) throw new Error("Unsupported privacy pool asset");
  return asset;
}

export function selectedPoolAsset(search: string, fallback: PoolAssetId = "eth"): PoolAssetId {
  const values = new URLSearchParams(search).getAll("asset");
  if (values.length === 0) return fallback;
  if (values.length !== 1 || !isPoolAssetId(values[0])) throw new Error("Unsupported or ambiguous pool asset selection");
  return values[0];
}

export function assetAddress(asset: PoolAssetId, chainId: number): Address | null {
  const definition = POOL_ASSETS[asset];
  if (definition.kind === "native") return NATIVE_ASSET;
  return (definition.tokens as Partial<Record<number, Address>>)[chainId] ?? null;
}

export function formatAssetAmount(value: bigint, asset: PoolAssetId, maximumFraction = 6): string {
  const [integer, fraction = ""] = formatUnits(value, POOL_ASSETS[asset].decimals).split(".");
  const shown = fraction.slice(0, maximumFraction).replace(/0+$/, "");
  return shown ? `${integer}.${shown}` : integer;
}

export function standardAmountsForAsset(asset: PoolAssetId): readonly bigint[] {
  const unit = 10n ** BigInt(POOL_ASSETS[asset].decimals);
  return asset === "eth" ? [unit / 100n, unit / 20n, unit / 10n, unit / 2n, unit, 5n * unit]
    : [10n, 50n, 100n, 500n, 1000n].map(value => value * unit);
}

/** Refuse excess decimal places rather than silently rounding a deposit or withdrawal amount. */
export function parseAssetAmount(text: string, asset: PoolAssetId): bigint | null {
  const value = text.trim();
  if (!/^\d*(\.\d*)?$/.test(value) || value === "" || value === ".") return null;
  if ((value.split(".")[1]?.length ?? 0) > POOL_ASSETS[asset].decimals) return null;
  try { return parseUnits(value, POOL_ASSETS[asset].decimals); } catch { return null; }
}
