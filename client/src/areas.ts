/**
 * The app areas, by path. Hylsia pages, including Private Fund, share their wallet and encrypted vault provider.
 *
 *   origin   /pools/funds-origin and /pools/funds-origin/create: the shared dashboard frame, with local controls
 *            and the shared EVM session, without a pool vault/API provider. /verify-origin and /create-origin remain aliases.
 *   privacy  other /pools, /pools/* and /privacy (the old vault page): the vault, My notes and the pool pages. One
 *            PrivacyProvider, cookie-free API calls, no page-view analytics (client/src/analytics.ts).
 *   docs     /docs and /docs/*: static documentation, no vault initialization or page-view tracking.
 *   site     /: landing; /funds-origin: public education/demo without a pool vault or wallet prompts. Unknown paths show 404.
 *
 * A wallet that already trusts the site reconnects on the landing as it does on /pools, and nothing there reads its
 * address on another network.
 *
 * Pure: tested from server/privacy/areas.test.ts.
 */

/** All privacy paths, including Private Fund: used to suppress page-view analytics. */
export function isPrivacyArea(path: string): boolean {
  return isOriginArea(path) || path === "/privacy" || path === "/pools" || path.startsWith("/pools/");
}

export const ORIGIN_VERIFY_PATH = "/pools/funds-origin";
export const ORIGIN_CREATE_PATH = "/pools/funds-origin/create";

export function isOriginCreateArea(path: string): boolean {
  return [ORIGIN_CREATE_PATH, `${ORIGIN_CREATE_PATH}/`, "/create-origin", "/create-origin/"].includes(path);
}

/** Dashboard certificate pages share the shell, without pool-vault/API providers. Old public links remain valid. */
export function isOriginArea(path: string): boolean {
  return isOriginCreateArea(path) || [ORIGIN_VERIFY_PATH, `${ORIGIN_VERIFY_PATH}/`, "/verify-origin", "/verify-origin/"].includes(path);
}

/** Documentation has a standalone, read-only router without vault initialization or page-view tracking. */
export function isDocsArea(path: string): boolean {
  return path === "/docs" || path.startsWith("/docs/");
}

/** Exact Private Fund page, for its scoped shell layout and title. */
export function isPrivateFundArea(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0];
  return pathname === "/pools/private-fund" || pathname === "/pools/private-fund/";
}
