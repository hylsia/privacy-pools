/** Public evidence in initial HTML, including for readers that do not execute the application. */
import { DOC_PAGES, type DocBlock } from "../../client/src/docs/content";
import { HYL_TOKEN, PROJECT_REPOSITORY } from "../../shared/projectIdentity";

const START = "<!-- hylsia:content:start -->";
const END = "<!-- hylsia:content:end -->";
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!
  );
const link = (href: string, title: string) =>
  `<a href="${escape(href)}">${escape(title)}</a>`;
const projectLinks = () =>
  `<footer><h2>Project links</h2><p>${link(PROJECT_REPOSITORY, "Source code on GitHub")} · ${link("/docs/deployment", "Contracts and deployments")}</p><p>$HYL contract address · ${escape(HYL_TOKEN.network)} · Chain ${HYL_TOKEN.chainId}</p><p>${link(HYL_TOKEN.explorer, HYL_TOKEN.address)}</p><p>The $HYL token address is separate from the privacy pool contracts.</p></footer>`;
const frame = (body: string) =>
  `<main style="max-width:68rem;margin:3rem auto;padding:1.5rem;font:1rem/1.7 system-ui;overflow-wrap:anywhere">${body}</main>`;

function blockHtml(block: DocBlock): string {
  if (block.kind === "flow") return "";
  if (block.kind === "table")
    return `<table><thead><tr>${block.headings.map(h => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${block.rows.map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  if (block.kind === "cards")
    return `<ul>${block.items.map(item => `<li>${link(item.href, item.title)}<p>${escape(item.text)}</p></li>`).join("")}</ul>`;
  if (block.kind === "list" || block.kind === "steps") {
    const tag = block.kind === "steps" ? "ol" : "ul";
    return `<${tag}>${block.items.map(item => `<li><strong>${escape(item.title)}</strong><p>${escape(item.text)}</p></li>`).join("")}</${tag}>`;
  }
  if (block.kind === "quote")
    return `<blockquote><p>${escape(block.text)}</p><cite>${escape(block.caption)}</cite></blockquote>`;
  if (block.kind === "callout")
    return `<aside><h3>${escape(block.title)}</h3><p>${escape(block.text)}</p></aside>`;
  if (block.kind === "text") return `<p>${escape(block.text)}</p>`;
  return "";
}

export function publicProjectHtml(pathname: string): string {
  if (pathname === "/")
    return frame(
      `<h1>Hylsia Privacy Pools</h1><p>Privacy pools on Ethereum and Robinhood Chain. Proofs are generated locally. Not independently audited.</p><p>${link("/pools", "Explore pools")} · ${link("/docs", "Documentation")}</p>${projectLinks()}`
    );
  if (pathname.replace(/\/+$/, "") !== "/docs/deployment") return "";
  const page = DOC_PAGES.find(page => page.slug === "deployment")!;
  return frame(
    `<nav>${link("/", "Hylsia")} · ${link("/docs", "Documentation")} · ${link(PROJECT_REPOSITORY, "GitHub")}</nav><h1>${escape(page.title)}</h1><p>${escape(page.description)}</p>${page.sections.map(section => `<section id="${escape(section.id)}"><h2>${escape(section.title)}</h2>${section.blocks.map(blockHtml).join("")}</section>`).join("")}`
  );
}

/** Replace only the marked initial content, leaving application scripts and metadata intact. */
export function applyInitialContent(html: string, content: string): string {
  const start = html.indexOf(START),
    end = html.indexOf(END);
  if (start >= 0 && end >= start)
    return html.slice(0, start + START.length) + content + html.slice(end);
  // Compatibility with empty entry templates used by static route fixtures.
  if (html.includes('<div id="root"></div>'))
    return html.replace(
      '<div id="root"></div>',
      `<div id="root">${START}${content}${END}</div>`
    );
  throw new Error("Initial content markers are missing");
}
