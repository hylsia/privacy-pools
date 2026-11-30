import {
  CERTIFICATE_DOCUMENT_PATHS,
  documentPath,
  isKnownSitePath,
} from "./siteRoutes";
/** Public site identity and US-English search/social metadata. No account, vault or request data is used. */
export const SITE_ORIGIN = "https://www.hylsiapools.tech";
export const SITE_TITLE = "Hylsia Privacy Pools | Privacy for Your Next Move";
export const SITE_DESCRIPTION =
  "Explore ETH, USDG and USDC privacy pools on Ethereum and Robinhood Chain. Local proofs, partial withdrawals and encrypted backups. Not independently audited.";
export const SHARE_IMAGE = {
  path: "/web-share.png",
  width: 1774,
  height: 887,
  alt: "Hylsia Privacy Pools: a white fox in a violet outfit beside a glowing purple pool, with Robinhood branding.",
};
export interface PageMetadata {
  path: string;
  title: string;
  description: string;
  index?: boolean;
}
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    character =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!
  );

export function renderSiteMetadata(page: PageMetadata): string {
  const url = new URL(page.path, SITE_ORIGIN);
  if (url.origin !== SITE_ORIGIN)
    throw new Error("Metadata must use the Hylsia site origin");
  url.search = "";
  url.hash = "";
  const image = `${SITE_ORIGIN}${SHARE_IMAGE.path}`;
  const title = escapeHtml(page.title),
    description = escapeHtml(page.description);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    '<meta http-equiv="content-language" content="en-US" />',
    '<meta name="language" content="English (United States)" />',
    // A legacy geographic hint, not a guarantee of Google country targeting or rankings.
    '<meta name="geo.region" content="US" />',
    `<meta name="robots" content="${page.index === false ? "noindex, nofollow" : "index, follow, max-image-preview:large"}" />`,
    `<link rel="canonical" href="${escapeHtml(url.href)}" />`,
    `<link rel="alternate" hreflang="en-US" href="${escapeHtml(url.href)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Hylsia Privacy Pools" />',
    '<meta property="og:locale" content="en_US" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${escapeHtml(url.href)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:secure_url" content="${image}" />`,
    '<meta property="og:image:type" content="image/png" />',
    `<meta property="og:image:width" content="${SHARE_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${SHARE_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(SHARE_IMAGE.alt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:site" content="@hylsiapools" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(SHARE_IMAGE.alt)}" />`,
  ].join("\n    ");
}

export const METADATA_START = "<!-- hylsia:metadata:start -->";
export const METADATA_END = "<!-- hylsia:metadata:end -->";
export function applySiteMetadata(html: string, page: PageMetadata): string {
  const start = html.indexOf(METADATA_START),
    end = html.indexOf(METADATA_END);
  if (start < 0 || end < start)
    throw new Error("HTML metadata markers are missing");
  return (
    html.slice(0, start + METADATA_START.length) +
    "\n    " +
    renderSiteMetadata(page) +
    "\n    " +
    html.slice(end)
  );
}
export function shouldIndexPath(path: string): boolean {
  if (
    !isKnownSitePath(path) ||
    CERTIFICATE_DOCUMENT_PATHS.includes(documentPath(path))
  )
    return false;
  return !/^\/(?:api|health|zk)(?:\/|$)|^\/(?:privacy(?:\/|$)|pools\/(?:vault|portfolio|private-fund|stealth|monero)(?:\/|$))/.test(
    path
  );
}

export const NOT_FOUND_METADATA: PageMetadata = {
  path: "/404.html",
  title: "404 — Page not found | Hylsia",
  description:
    "This page does not exist. Check the address or return to Hylsia.",
  index: false,
};
/** Static, useful fallback before JS starts (and on hosts serving the 404 page without JS). */
export const NOT_FOUND_HTML =
  '<main style="max-width:42rem;margin:15vh auto;padding:2rem;font:1.1rem/1.6 system-ui;color:#f3f2f8;background:#101115"><p>Hylsia · 404</p><h1>Page not found</h1><p>This page does not exist. Check the address or return to Hylsia.</p><a style="color:#b9a4ff" href="/">Go home</a> · <a style="color:#b9a4ff" href="/docs">Read the docs</a></main>';
export const ORIGIN_EXPLAINER_HTML =
  '<main style="max-width:60rem;margin:4rem auto;padding:2rem;font:1.1rem/1.6 system-ui"><p>Hylsia · Ethereum USDC</p><h1>Funds Origin: explain a withdrawal, keep note secrets private</h1><p>A real certificate checks a historical Hylsia private withdrawal, its association-set acceptance and a recipient signature bound to a fresh verifier challenge. The selected deposit and note secrets are not exported.</p><h2>Create a challenge. Share it. Verify the certificate.</h2><p>Recipient, amount, fee and transaction time remain public. Amounts, timing and small pools can still suggest a deposit connection. This does not guarantee clean or legal funds, or prove external income.</p><p>Enable JavaScript to try the wallet-free educational example. The example has no transaction, signature or on-chain evidence.</p><a href="/docs/funds-origin">Read the guide</a> · <a href="/pools/funds-origin">Open the real verifier</a></main>';
