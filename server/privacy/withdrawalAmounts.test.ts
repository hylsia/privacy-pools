import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { withdrawalAmountWarnings } from "../../client/src/privacy/withdrawalAmounts";
import WithdrawalAmountPrivacy from "../../client/src/components/privacy/WithdrawalAmountPrivacy";
import { readFileSync } from "node:fs";

const usdc = (amount: number) => BigInt(amount) * 10n ** 6n;
const warnings = (note: number, amount: number) => withdrawalAmountWarnings(usdc(note), usdc(amount));
const render = (note: number, amount: number, disabled = false) => renderToStaticMarkup(createElement(WithdrawalAmountPrivacy, {
  noteValue: usdc(note), amount: usdc(amount), onPick: vi.fn(), disabled,
}));

describe("local withdrawal and change amount advice", () => {
  it("warns separately for a non-standard withdrawal and non-standard change", () => {
    const advice = warnings(100, 60);
    expect(advice).toHaveLength(2);
    expect(advice[0]).toContain("Non-standard withdrawal amount: 60 USDC");
    expect(advice[1]).toContain("Non-standard change amount: 40 USDC");
  });
  it("warns when only change is unusual, even if the withdrawal is standard", () => {
    const advice = warnings(125, 50);
    expect(advice).toHaveLength(1);
    expect(advice[0]).toContain("Non-standard change amount: 75 USDC");
  });
  it("warns when only the withdrawal is unusual", () => {
    const advice = warnings(125, 75);
    expect(advice).toHaveLength(1);
    expect(advice[0]).toContain("Non-standard withdrawal amount: 75 USDC");
  });
  it.each([[100, 50], [150, 100], [150, 50], [75, 75], [175, 175]])(
    "accepts standard pairs or full-note choice %s / %s without this advisory", (note, amount) => {
      expect(warnings(note, amount)).toEqual([]);
    });
  it("does not compute change advice for missing or invalid amounts", () => {
    expect(withdrawalAmountWarnings(null, usdc(50))).toEqual([]);
    expect(withdrawalAmountWarnings(usdc(100), null)).toEqual([]);
    expect(warnings(100, 0)).toEqual([]);
    expect(warnings(100, 101)).toEqual([]);
  });
  it("shows warnings and enabled shortcuts for an unusual amount, without a blocking control", () => {
    const html = render(100, 60);
    expect(html).toContain("Non-standard withdrawal amount");
    expect(html).toContain("Non-standard change amount");
    expect(html).toContain("any otherwise valid withdrawal amount remains available");
    expect(html).toContain("50 USDC");
    expect(html).toContain("100 USDC");
    expect(html).toContain(">Full<");
    expect(html).not.toMatch(/\sdisabled(?:=|\s|>)/);
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain("<input");
  });
  it("the quick handlers select 50, 100 or the entire note, including full notes above 100", () => {
    const onPick = vi.fn();
    const tree = WithdrawalAmountPrivacy({ noteValue: usdc(175), amount: usdc(75), onPick, disabled: false });
    const group = tree.props.children[1];
    const [choices, full] = group.props.children;
    for (const choice of choices) choice.props.onClick();
    full.props.onClick();
    expect(onPick.mock.calls.map(([amount]) => amount)).toEqual([usdc(50), usdc(100), usdc(175)]);
    expect(full.props.disabled).toBe(false);
  });
  it("disables only impossible choices or busy controls, not unusual valid amounts", () => {
    const tree = WithdrawalAmountPrivacy({ noteValue: usdc(75), amount: usdc(60), onPick: vi.fn(), disabled: false });
    const [choices, full] = tree.props.children[1].props.children;
    expect(choices.map((choice: any) => choice.props.disabled)).toEqual([false, true]);
    expect(full.props.disabled).toBe(false);
    expect(render(100, 60, true)).toContain('disabled=""');
  });
  it("mounts the advisory inside the privacy check without adding it to submit blockers", () => {
    const panel = readFileSync("client/src/components/privacy/WithdrawPanel.tsx", "utf8");
    const check = readFileSync("client/src/components/privacy/PrivacyCheck.tsx", "utf8");
    expect(panel).toContain("amountGuidance={amountGuidance}");
    expect(panel).toContain("usesBetaDepositLimits(ref) ? (");
    expect(check).toContain("{amountGuidance}");
    const blockers = panel.slice(panel.indexOf("  const blockers: string[] = []"), panel.indexOf("  const submit = async"));
    expect(blockers).not.toMatch(/withdrawalAmountWarnings|amountGuidance|Non-standard/);
  });
});
