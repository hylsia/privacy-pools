import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import Stealth from "../../client/src/pages/Stealth";
import { WalletAreas } from "../../client/src/App";
import { ThemeProvider } from "../../client/src/contexts/ThemeContext";
import { docForPath, DOC_PAGES } from "../../client/src/docs/content";

vi.mock("../../client/src/providers/OnchainProvider", () => ({
  OnchainProvider: () => {
    throw new Error("Stealth must not mount the wallet provider");
  },
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  PrivacyProvider: () => {
    throw new Error("Stealth must not mount the pool vault");
  },
}));
afterEach(() => vi.unstubAllGlobals());
describe("isolated Hylsia Stealth workspace", () => {
  it("renders Robinhood USDG from its URL without a wallet provider or initial network request", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const html = renderToStaticMarkup(
      createElement(ThemeProvider, {
        defaultTheme: "dark",
        children: createElement(
          Router,
          { ssrPath: "/pools/stealth?stealthScope=robinhood-usdg" },
          createElement(WalletAreas)
        ),
      })
    );
    expect(html).toContain('value="robinhood-usdg" selected=""');
    expect(html).toContain("Robinhood RPC");
    expect(html).toContain("https://robinhood.drpc.org");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("renders its actual route without the pool vault, wallet provider or any RPC/API read", () => {
    const fetch = vi.fn(() => {
      throw new Error("Unexpected network request");
    });
    vi.stubGlobal("fetch", fetch);
    const html = renderToStaticMarkup(
      createElement(ThemeProvider, {
        defaultTheme: "dark",
        children: createElement(
          Router,
          { ssrPath: "/pools/stealth" },
          createElement(WalletAreas)
        ),
      })
    );
    expect(html).toContain("A fresh address for each payment.");
    expect(html).toContain("Create stealth profile");
    expect(html).toContain("Allow this RPC");
    expect(html).toContain("Your stealth backup is separate");
    expect(html).not.toContain(
      'aria-label="Hylsia Stealth public receive link QR code"'
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("keeps profile creation disabled before explicit consent and a sufficient password", () => {
    const html = renderToStaticMarkup(
      createElement(ThemeProvider, {
        defaultTheme: "dark",
        children: createElement(
          Router,
          { ssrPath: "/pools/stealth" },
          createElement(Stealth)
        ),
      })
    );
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>Create stealth profile<\/button>/
    );
    expect(html).toContain("export and verify");
  });
  it("documents recovery, separate announcements, gas requirements and privacy limits without replacing the introduction", () => {
    expect(DOC_PAGES[0].slug).toBe("introduction");
    const doc = JSON.stringify(docForPath("/docs/stealth"));
    for (const text of [
      "ERC-5564",
      "600,000",
      "separate public transaction",
      "requires ETH",
      "Monero-equivalent",
      "not been independently audited",
    ])
      expect(doc).toContain(text);
    const page = readFileSync("client/src/pages/Stealth.tsx", "utf8");
    expect(page).not.toMatch(
      /trpc\.|usePrivacy\(|useAccount\(|trackPageView\(|setInterval\(/
    );
    expect(page).toContain("asset=${scope.asset}&action=withdraw#stealth=");
  });
});
