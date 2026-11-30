import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PrivateFundState } from "../../client/src/privacy/usePrivateFund";

vi.mock("../../client/src/privacy/config", () => ({
  POOL_ASSET_ID: "usdc",
  POOL_ASSET: { symbol: "USDC", decimals: 6 },
}));
import PrivateFundDestination from "../../client/src/components/privacy/PrivateFundDestination";

function fixture() {
  return {
    wallet: "0x2222222222222222222222222222222222222222",
    consent: true,
    acknowledged: false,
    support: { loading: false, asset: { minCheckoutUsd: 3 } },
    plan: null,
    submitted: null,
    reviewing: false,
    expired: false,
    error: null,
    ready: false,
    review: vi.fn(),
    setWallet: vi.fn(),
    setConsent: vi.fn(),
    setAcknowledged: vi.fn(),
  } as unknown as PrivateFundState;
}
function render(fund: PrivateFundState, canReview = true, busy = false) {
  const html = renderToStaticMarkup(createElement(PrivateFundDestination, {
    fund, canReview, busy, fundingBlocked: true,
  }));
  const button = html.match(/<button\b([^>]*)>Review funding<\/button>/);
  expect(button).not.toBeNull();
  return { html, disabled: button![1].includes('disabled=""') };
}

describe("early Private Fund quote review", () => {
  it("allows a consented quote while funding is blocked and discloses expiry and remaining conditions", () => {
    const fund = fixture();
    const { html, disabled } = render(fund);
    expect(disabled).toBe(false);
    expect(html).toContain("You can review the current route and fees while waiting");
    expect(html).toContain("screening, ASP root, cover and time conditions");
    expect(html).toContain("expires after 5 minutes");
    expect(fund.review).not.toHaveBeenCalled();
    expect(fund.ready).toBe(false);
  });
  it("still requires explicit bridge consent and a valid destination for early review", () => {
    expect(render({ ...fixture(), consent: false }).disabled).toBe(true);
    expect(render({ ...fixture(), wallet: "invalid" }).disabled).toBe(true);
  });
  it("still blocks review for invalid source details, a busy operation or unavailable bridge support", () => {
    expect(render(fixture(), false).disabled).toBe(true);
    expect(render(fixture(), true, true).disabled).toBe(true);
    expect(render({ ...fixture(), support: { loading: true } }).disabled).toBe(true);
    expect(render({ ...fixture(), support: { loading: false, error: "Bridge unavailable" } }).disabled).toBe(true);
  });
});
