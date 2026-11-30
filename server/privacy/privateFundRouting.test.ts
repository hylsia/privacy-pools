import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const view = vi.hoisted(() => ({ path: "/", provider: vi.fn() }));
vi.mock("wouter", async importOriginal => {
  const actual = await importOriginal<typeof import("wouter")>();
  return {
    ...actual,
    Router: ({ children }: { children?: ReactNode }) =>
      createElement(actual.Router, { ssrPath: view.path, children }),
  };
});
vi.mock("../../client/src/providers/OnchainProvider", async importOriginal => {
  const actual =
    await importOriginal<
      typeof import("../../client/src/providers/OnchainProvider")
    >();
  return {
    OnchainProvider: (props: Parameters<typeof actual.OnchainProvider>[0]) => {
      view.provider(props.config);
      return createElement(actual.OnchainProvider, props);
    },
  };
});
import App from "../../client/src/App";
import { privacyWagmiConfig } from "../../client/src/privacy/wagmi";

afterEach(() => vi.unstubAllGlobals());
describe("Hylsia wallet routing", () => {
  it.each([
    "/pools/private-fund",
    "/",
    "/pools",
    "/pools/vault",
    "/pools/portfolio",
    "/pools/screening",
    "/docs",
    "/pools/stealth",
    "/pools/funds-origin",
    "/pools/monero",
  ])(
    "renders %s under the same app-level EVM provider without network reads",
    path => {
      view.path = path;
      view.provider.mockClear();
      const fetch = vi.fn(() => {
        throw new Error("Rendering must not read the network");
      });
      vi.stubGlobal("fetch", fetch);
      vi.stubGlobal("localStorage", { getItem: () => null });
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      try {
        const html = renderToStaticMarkup(
          createElement(QueryClientProvider, {
            client,
            children: createElement(App),
          })
        );
        expect(html).not.toContain("Connect Aztec wallet");
        expect(view.provider).toHaveBeenCalledTimes(1);
        expect(view.provider).toHaveBeenCalledWith(privacyWagmiConfig);
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        client.clear();
      }
    }
  );
});
