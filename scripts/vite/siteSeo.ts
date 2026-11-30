/** Build-time public SEO documents and the user's original share artwork, without modifying the artwork. */
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { DOC_PAGES, DOCS_SCOPE, docHref } from "../../client/src/docs/content";
import {
  applySiteMetadata,
  NOT_FOUND_METADATA,
  NOT_FOUND_HTML,
  ORIGIN_EXPLAINER_HTML,
  shouldIndexPath,
  SITE_DESCRIPTION,
  SITE_ORIGIN,
  SITE_TITLE,
  SHARE_IMAGE,
  type PageMetadata,
} from "../../shared/siteMetadata";
import {
  isKnownSitePath,
  ORIGIN_EXPLAINER_PATH,
} from "../../shared/siteRoutes";
import { ORIGIN_CREATE_PATH, ORIGIN_VERIFY_PATH } from "../../client/src/areas";
import { applyInitialContent, publicProjectHtml } from "./publicProjectHtml";

/** Certificate pages have dedicated entry HTML, but never enter the public sitemap. */
export const CERTIFICATE_PAGES: PageMetadata[] = [
  {
    path: ORIGIN_CREATE_PATH,
    title: "Create Funds Origin Certificate | Hylsia",
    description:
      "Create a recipient-signed Ethereum USDC withdrawal certificate locally. Keep your selected deposit and note secrets private.",
    index: false,
  },
  {
    path: ORIGIN_VERIFY_PATH,
    title: "Verify Funds Origin Certificate | Hylsia",
    description:
      "Independently verify historical Ethereum USDC withdrawal evidence and a recipient signature using your chosen RPC.",
    index: false,
  },
  {
    path: "/create-origin",
    title: "Create Funds Origin Certificate | Hylsia",
    description:
      "Create a recipient-signed Ethereum USDC withdrawal certificate locally.",
    index: false,
  },
  {
    path: "/verify-origin",
    title: "Verify Funds Origin Certificate | Hylsia",
    description:
      "Verify a funds origin certificate independently without a vault or wallet connection.",
    index: false,
  },
];

export const PUBLIC_PAGES: PageMetadata[] = [
  { path: "/", title: SITE_TITLE, description: SITE_DESCRIPTION },
  {
    path: ORIGIN_EXPLAINER_PATH,
    title:
      "Funds Origin: Explain a Withdrawal, Keep Note Secrets Private | Hylsia",
    description:
      "Understand Ethereum USDC withdrawal certificates, their privacy boundaries, and the challenge/share/verify workflow. Try a wallet-free educational example.",
  },
  ...DOC_PAGES.map(page => ({
    path: docHref(page.slug),
    title: `${page.title} | Hylsia Docs`,
    description: `${page.description} ${DOCS_SCOPE}`,
  })),
  {
    path: "/pools",
    title: "Explore Privacy Pools | Hylsia",
    description:
      "Explore configured ETH and stablecoin pools, public contract data and privacy estimates on Ethereum and Robinhood Chain. Not independently audited.",
  },
  {
    path: "/pools/screening",
    title: "Screening Policy | Hylsia Privacy Pools",
    description:
      "Read Hylsia's association-set inclusion delays, exclusion policy and root requirements for mainnet and testnet pools. Not independently audited.",
  },
];
export const STEALTH_PAGES: PageMetadata[] = [
  {
    path: "/pools/stealth",
    title: "Hylsia Stealth | Ethereum USDC & Robinhood USDG",
    description:
      "Create a local stealth receive profile, recover Ethereum USDC or Robinhood USDG payments and review transfers with independent encrypted keys.",
    index: false,
  },
];
export const MONERO_PAGES: PageMetadata[] = [{
  path: "/pools/monero",
  title: "Monero | Hylsia Browser Wallet",
  description: "Create or restore an encrypted Monero wallet in your browser to receive XMR, synchronize and review native payments.",
  index: false,
}, { path: "/pools/monero/local", title: "Monero Local Wallet | Hylsia", description: "Advanced connection to your local Monero Wallet RPC.", index: false }];
export const metadataForPath = (pathname: string): PageMetadata =>
  [
    ...PUBLIC_PAGES,
    ...CERTIFICATE_PAGES,
    ...STEALTH_PAGES,
    ...MONERO_PAGES,
  ].find(
    page =>
      page.path ===
        (pathname.replace(/\/+$/, "") === "/docs/introduction"
          ? "/docs"
          : pathname.replace(/\/+$/, "")) || page.path === pathname
  ) ?? {
    path: pathname,
    title: isKnownSitePath(pathname)
      ? "Hylsia Privacy Workspace"
      : NOT_FOUND_METADATA.title,
    description: isKnownSitePath(pathname)
      ? "Manage privacy pool notes, deposits and withdrawals locally."
      : NOT_FOUND_METADATA.description,
    index: false,
  };
export const htmlFileForPath = (pathname: string) =>
  pathname === "/" ? "index.html" : `${pathname.replace(/^\//, "")}/index.html`;
export const robotsText = () =>
  `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /health/\nDisallow: /zk/\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
export const sitemapText = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PUBLIC_PAGES.map(page => `  <url><loc>${new URL(page.path, SITE_ORIGIN).href}</loc></url>`).join("\n")}\n</urlset>\n`;

export function siteSeoPlugin(root: string): Plugin {
  const imageFile = path.join(root, "public", "web-share.png");
  let outputDirectory = "";
  let building = false;
  return {
    name: "hylsia-site-seo",
    enforce: "post",
    configResolved(config) {
      building = config.command === "build";
      outputDirectory = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (!shouldIndexPath(pathname))
          res.setHeader("X-Robots-Tag", "noindex, nofollow");
        if (pathname === SHARE_IMAGE.path) {
          res.setHeader("Content-Type", "image/png");
          res.setHeader("Content-Length", fs.statSync(imageFile).size);
          res.setHeader("Cache-Control", "public, max-age=3600");
          fs.createReadStream(imageFile).pipe(res);
          return;
        }
        if (pathname === "/robots.txt" || pathname === "/sitemap.xml") {
          res.setHeader(
            "Content-Type",
            pathname.endsWith(".xml")
              ? "application/xml; charset=utf-8"
              : "text/plain; charset=utf-8"
          );
          res.end(pathname.endsWith(".xml") ? sitemapText() : robotsText());
          return;
        }
        next();
      });
    },
    transformIndexHtml: {
      order: "post",
      handler(html, context) {
        const pathname = context.server
          ? new URL(context.originalUrl ?? context.path, "http://localhost")
              .pathname
          : "/";
        const content =
          pathname === ORIGIN_EXPLAINER_PATH
            ? ORIGIN_EXPLAINER_HTML
            : !isKnownSitePath(pathname)
              ? NOT_FOUND_HTML
              : publicProjectHtml(pathname);
        return applySiteMetadata(
          applyInitialContent(html, content),
          metadataForPath(pathname)
        );
      },
    },
    generateBundle() {
      const image = fs.readFileSync(imageFile);
      if (
        !image
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        image.readUInt32BE(16) !== SHARE_IMAGE.width ||
        image.readUInt32BE(20) !== SHARE_IMAGE.height
      )
        throw new Error(
          "Share PNG changed size/format; update its metadata to match"
        );
      this.emitFile({
        type: "asset",
        fileName: "web-share.png",
        source: image,
      });
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: robotsText(),
      });
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: sitemapText(),
      });
    },
    closeBundle() {
      if (!building) return;
      const file = path.join(outputDirectory, "index.html");
      if (!fs.existsSync(file)) return;
      const html = fs.readFileSync(file, "utf8");
      fs.writeFileSync(
        file,
        applySiteMetadata(
          applyInitialContent(html, publicProjectHtml("/")),
          metadataForPath("/")
        )
      );
      for (const page of [
        ...PUBLIC_PAGES,
        ...CERTIFICATE_PAGES,
        ...STEALTH_PAGES,
        ...MONERO_PAGES,
      ].filter(page => page.path !== "/")) {
        const destination = path.join(
          outputDirectory,
          htmlFileForPath(page.path)
        );
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const content =
          page.path === ORIGIN_EXPLAINER_PATH
            ? ORIGIN_EXPLAINER_HTML
            : publicProjectHtml(page.path);
        fs.writeFileSync(
          destination,
          applySiteMetadata(applyInitialContent(html, content), page)
        );
      }
      const introduction = path.join(
        outputDirectory,
        "docs/introduction/index.html"
      );
      fs.mkdirSync(path.dirname(introduction), { recursive: true });
      fs.writeFileSync(
        introduction,
        applySiteMetadata(
          applyInitialContent(html, ""),
          metadataForPath("/docs")
        )
      );
      const notFound = applySiteMetadata(
        applyInitialContent(html, NOT_FOUND_HTML),
        NOT_FOUND_METADATA
      ).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
      fs.writeFileSync(path.join(outputDirectory, "404.html"), notFound);
    },
  };
}
