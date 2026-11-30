import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  op: {
    kind: "withdraw",
    stage: "confirmed",
    chainId: 1,
    txHash: "0x" + "11".repeat(32),
    crowd: 1,
    announcedOut: 0,
    message: "Withdrawal confirmed on Ethereum",
    error: "Withdrawal failed",
  },
  reset: vi.fn(),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({ op: state.op, resetOp: state.reset }),
}));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({
  useActivePool: () => ({ chainId: 1 }),
}));
import OpStatus from "../../client/src/components/privacy/OpStatus";
import { withdrawalPrivacySummary } from "../../client/src/privacy/guidance";

const render = () => renderToStaticMarkup(createElement(OpStatus, { kind: "withdraw" }));
beforeEach(() => {
  state.op.stage = "confirmed";
  state.op.crowd = 1;
  state.op.announcedOut = 0;
  vi.clearAllMocks();
});

describe("withdrawal confirmation privacy claims", () => {
  it("distinguishes a confirmed proof from sender anonymity when the set has one deposit", () => {
    const html = render();
    expect(html).toContain("Withdrawal confirmed on Ethereum");
    expect(html).toContain("Only one eligible deposit");
    expect(html).toContain("does not provide sender anonymity");
    expect(html).not.toContain("not which one");
  });
  it("retains the one-candidate warning when other members are excluded from effective cover", () => {
    state.op.announcedOut = 2;
    expect(render()).toContain("does not provide sender anonymity");
  });
  it("describes larger sets without promising that amounts, timing or a submitting wallet are hidden", () => {
    state.op.crowd = 10;
    const html = render();
    expect(html).toContain("does not explicitly identify which eligible note is spent");
    expect(html).toContain("submitting wallet can still link");
    expect(html).not.toContain("does not provide sender anonymity in this set");
  });
  it("does not show a successful privacy summary for failed transactions or an empty set", () => {
    state.op.stage = "failed";
    expect(render()).not.toContain("Association set:");
    expect(withdrawalPrivacySummary(0)).toContain("No eligible deposit");
  });
});
