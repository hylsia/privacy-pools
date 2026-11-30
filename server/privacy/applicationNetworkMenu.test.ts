import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const view = vi.hoisted(() => ({
  chainId: 46630,
  busy: false,
  lock: vi.fn(() => true),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({
    activePool: { chainId: view.chainId },
    busy: view.busy,
    lock: view.lock,
  }),
}));
vi.mock("../../client/src/privacy/applicationProfile", () => ({
  APPLICATION_PROFILE: null,
  APPLICATION_ASSET: "eth",
  MAINNET_APPLICATION_ENABLED: true,
}));
vi.mock("wagmi", () => ({
  useAccount: () => ({ status: "disconnected" }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn(), isPending: false }),
}));
vi.mock("../../client/src/components/ui/popover", () => ({
  Popover: ({ children }: { children: ReactNode }) =>
    createElement(Fragment, null, children),
  PopoverTrigger: ({ children }: { children: ReactNode }) =>
    createElement(Fragment, null, children),
  PopoverContent: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
}));
import ApplicationAssetMenu from "../../client/src/components/pools/ApplicationAssetMenu";
import ApplicationNetworkMenu from "../../client/src/components/pools/ApplicationNetworkMenu";

beforeEach(() => {
  view.chainId = 46630;
  view.busy = false;
  vi.clearAllMocks();
});
describe("upper-right application network selector", () => {
  it("offers testnet and both deployed mainnets independently of wallet connection, without changing a vault on render", () => {
    const html = renderToStaticMarkup(createElement(ApplicationNetworkMenu));
    expect(html).toContain(
      'aria-label="Application network: Robinhood Chain Testnet"'
    );
    expect(html).toContain("Ethereum Mainnet");
    expect(html).toContain("ETH · Chain 1");
    expect(html).toContain("separate backup formats");
    expect(html).toContain("Funds stay on their original chain");
    expect(html).toContain("Robinhood Chain Mainnet");
    expect(html).toContain("ETH · Chain 4663");
    expect(html).toContain("Maintenance: deposits disabled");
    expect(html).not.toContain("Deployment pending");
    expect(html).not.toContain('disabled=""');
    expect(view.lock).not.toHaveBeenCalled();
  });
  it("identifies Robinhood mainnet without selecting Ethereum's same-address pool", () => {
    view.chainId = 4663;
    const html = renderToStaticMarkup(createElement(ApplicationNetworkMenu));
    expect(html).toContain(
      'aria-label="Application network: Robinhood Chain Mainnet"'
    );
    expect(html).not.toContain(
      'aria-label="Application network: Ethereum Mainnet"'
    );
    expect(view.lock).not.toHaveBeenCalled();
  });
  it("shows the selected mainnet profile and blocks switching during an operation", () => {
    view.chainId = 1;
    view.busy = true;
    const html = renderToStaticMarkup(createElement(ApplicationNetworkMenu));
    expect(html).toContain(
      'aria-label="Application network: Ethereum Mainnet"'
    );
    expect(html.match(/disabled=""/g)).toHaveLength(4);
    expect(view.lock).not.toHaveBeenCalled();
  });
});

describe("header asset selector", () => {
  it("shows the deployed token choices and official 32px logos without unlocking or changing a vault", () => {
    view.chainId = 4663;
    const html = renderToStaticMarkup(createElement(ApplicationAssetMenu));
    expect(html).toContain('aria-label="Pool asset: ETH"');
    expect(html).toContain("/crypto-icons/eth.svg");
    expect(html).toContain("/crypto-icons/usdg.png");
    expect(html).toContain("/crypto-icons/usdc.svg");
    expect(html).toContain("/crypto-icons/usdt.svg");
    expect(html).toContain("Pool unavailable");
    expect(html.match(/width="32" height="32"/g)).toHaveLength(5);
    expect(html).toContain("Available on Ethereum Mainnet");
    expect(view.lock).not.toHaveBeenCalled();
  });
  it("disables token switching while an operation is active", () => {
    view.busy = true;
    const html = renderToStaticMarkup(createElement(ApplicationAssetMenu));
    expect(html.match(/disabled=""/g)).toHaveLength(4);
    expect(view.lock).not.toHaveBeenCalled();
  });
});
