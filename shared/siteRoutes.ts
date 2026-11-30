/** Shared document-route allowlist. Static assets and API routes are handled before this classifier. */
import { docForPath } from "../client/src/docs/content";

export const ORIGIN_EXPLAINER_PATH = "/funds-origin";
export const APP_DOCUMENT_PATHS = [
  "/privacy",
  "/pools",
  "/pools/vault",
  "/pools/portfolio",
  "/pools/simulator",
  "/pools/private-fund",
  "/pools/screening",
  "/pools/stealth",
  "/pools/monero",
  "/pools/monero/local",
];
export const CERTIFICATE_DOCUMENT_PATHS = [
  "/pools/funds-origin",
  "/pools/funds-origin/create",
  "/create-origin",
  "/verify-origin",
];
// Canonical network slugs and the legacy numeric chain-id form. Pool identity is checked by the pool page/RPC.
export const POOL_NETWORK_SEGMENT =
  "ethereum-mainnet|robinhood-mainnet|robinhood-testnet|local-a|local-b|1|4663|46630|31337|31338";
export const POOL_ADDRESS_SEGMENT = "0x[0-9a-fA-F]{40}";
const poolPath = new RegExp(
  `^/pools/(?:(?:${POOL_NETWORK_SEGMENT})/)?${POOL_ADDRESS_SEGMENT}$`
);
export const documentPath = (path: string) =>
  path.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
export function isKnownSitePath(path: string): boolean {
  const p = documentPath(path);
  return (
    p === "/" ||
    p === ORIGIN_EXPLAINER_PATH ||
    !!docForPath(p) ||
    APP_DOCUMENT_PATHS.includes(p) ||
    CERTIFICATE_DOCUMENT_PATHS.includes(p) ||
    poolPath.test(p)
  );
}
