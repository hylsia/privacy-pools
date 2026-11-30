/** Explicit, fixed chain/token pairs. Receive links, backups and signed journals bind to one scope. */
import type { Address } from "viem";
export const STEALTH_SCOPES = Object.freeze({
  "ethereum-usdc": Object.freeze({
    id: "ethereum-usdc",
    chainId: 1,
    asset: "usdc",
    symbol: "USDC",
    decimals: 6,
    label: "Ethereum Mainnet",
    short: "Ethereum",
    environment: "ethereum-mainnet",
    token: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as Address,
    rpc: "https://ethereum-rpc.publicnode.com",
  }),
  "robinhood-usdg": Object.freeze({
    id: "robinhood-usdg",
    chainId: 4663,
    asset: "usdg",
    symbol: "USDG",
    decimals: 6,
    label: "Robinhood Chain Mainnet",
    short: "Robinhood",
    environment: "robinhood-mainnet",
    token: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as Address,
    rpc: "https://robinhood.drpc.org",
  }),
} as const);
export type StealthScopeId = keyof typeof STEALTH_SCOPES;
export type StealthScope = (typeof STEALTH_SCOPES)[StealthScopeId];
export const DEFAULT_STEALTH_SCOPE: StealthScopeId = "ethereum-usdc";
export function stealthScope(id: string = DEFAULT_STEALTH_SCOPE): StealthScope {
  if (!Object.hasOwn(STEALTH_SCOPES, id))
    throw new Error("Unsupported stealth network and asset");
  return STEALTH_SCOPES[id as StealthScopeId];
}
export function stealthScopeForPayment(
  chainId: number,
  token: string
): StealthScope {
  const scope = Object.values(STEALTH_SCOPES).find(
    scope =>
      scope.chainId === chainId &&
      scope.token.toLowerCase() === token.toLowerCase()
  );
  if (!scope) throw new Error("Unsupported stealth chain or token");
  return scope;
}
export function stealthScopeFromSearch(search: string): StealthScopeId {
  const params = new URLSearchParams(search);
  const scope = params.getAll("stealthScope"),
    environment = params.getAll("environment"),
    asset = params.getAll("asset");
  if (scope.length > 1 || environment.length > 1 || asset.length > 1)
    throw new Error("Ambiguous stealth network selection");
  if (scope.length) {
    const selected = stealthScope(scope[0]);
    if (
      (environment.length && environment[0] !== selected.environment) ||
      (asset.length && asset[0] !== selected.asset)
    )
      throw new Error("Conflicting stealth network or asset selection");
    return selected.id;
  }
  if (
    environment[0] === "robinhood-mainnet" &&
    (!asset.length || asset[0] === "usdg")
  )
    return "robinhood-usdg";
  if (
    (!environment.length || environment[0] === "ethereum-mainnet") &&
    (!asset.length || asset[0] === "usdc")
  )
    return DEFAULT_STEALTH_SCOPE;
  throw new Error("Stealth supports Ethereum USDC and Robinhood USDG");
}
export function stealthScopeQuery(id: StealthScopeId) {
  return `?stealthScope=${encodeURIComponent(id)}`;
}
