import { Children, createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BETA_DEPOSIT_POLICY, betaDepositCapacity } from "../../shared/privacy/depositLimits";

const fixture = vi.hoisted(() => ({
  ref: {} as any,
  capacity: {} as any,
  failed: false,
  balance: 1000_000_000n,
  pool: { status: "ready", minDeposit: 0n, dead: false, events: [] },
  deposit: vi.fn(),
}));
vi.mock("wagmi", () => ({ useAccount: () => ({ address: "0x1111111111111111111111111111111111111111", isConnected: true }) }));
vi.mock("../../client/src/privacy/config", () => ({
  MULTI_NETWORK: false, POOL_ASSET_ID: "usdc", POOL_ASSET: { kind: "erc20", decimals: 6, symbol: "USDC", logo: "/crypto-icons/usdc.svg" },
}));
vi.mock("../../client/src/privacy/usePoolWalletBalance", () => ({
  usePoolWalletBalance: () => ({ assetBalance: { value: fixture.balance }, gasBalance: { value: 1n } }),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({ vault: { status: "unlocked", backupVerified: true }, pool: fixture.pool, deposit: fixture.deposit, op: { kind: null, stage: "idle" } }),
}));
vi.mock("../../client/src/privacy/useBetaDepositCapacity", () => ({
  useBetaDepositCapacity: () => ({ data: fixture.capacity, isError: fixture.failed, refetch: vi.fn() }),
}));
vi.mock("../../client/src/privacy/guidance", () => ({
  depositAdvice: () => null, eth: (amount: bigint) => String(amount / 10n ** 6n), poolDeposits: () => [], standardAmounts: () => [],
}));
vi.mock("../../client/src/privacy/publicData", () => ({ inclusionDelay: () => 3600 }));
vi.mock("../../client/src/components/privacy/OpStatus", () => ({ default: () => null }));
vi.mock("../../client/src/components/privacy/Screening", () => ({
  useASPStatusOf: () => ({ status: "ready", screening: { walletPublishable: true, confirmations: 12 } }),
  publisherDownClause: () => "", PolicyLink: ({ children }: any) => children,
}));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({
  useActivePool: () => fixture.ref,
  useOwnAndWallet: () => ({}), usePoolSize: () => ({}),
  usePoolServices: () => ({ status: "ready", aspCanPublish: true }),
  Caution: ({ children }: any) => children, SoftNote: ({ children }: any) => children,
  PoolSizeNote: () => null, StandardAmountChips: () => null, UseAmount: () => null,
}));
vi.mock("../../client/src/components/privacy/ui", () => ({
  CTA: "", FIELD_BOX: "", FIELD_INPUT: "", HINT: "", TOOL_BTN: "",
  FieldLabel: ({ label }: any) => label,
  InfoNote: ({ children }: any) => children,
  Checklist: ({ items }: any) => createElement("ul", null, items.map((text: string) => createElement("li", { key: text }, text))),
  faucetLinkLabel: () => "",
}));
import DepositPanel from "../../client/src/components/privacy/DepositPanel";
import BetaDepositAmounts from "../../client/src/components/privacy/BetaDepositAmounts";

const usdc = (amount: number) => BigInt(amount) * 10n ** 6n;
const render = () => renderToStaticMarkup(createElement(DepositPanel));
function button(html: string, text: string): string {
  const found = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(match => match[2] === text);
  expect(found, `button ${text}`).toBeDefined();
  return found![1];
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.ref = { chainId: BETA_DEPOSIT_POLICY.chainId, pool: BETA_DEPOSIT_POLICY.pool, protocol: "hylsia-pp-v2-erc20", assetId: "usdc", key: "fixture", network: { name: "Ethereum Mainnet", shortName: "Ethereum", aspConfirmations: 12 } };
  fixture.capacity = betaDepositCapacity(0n, 42n);
  fixture.failed = false;
  fixture.balance = usdc(1000);
  fixture.pool.minDeposit = 0n;
});

describe("flagship deposit UI", () => {
  it("blocks legacy and maintenance pools even when the wallet, backup, capacity and ASP are ready", () => {
    for (const patch of [{ protocol: "hylsia-pp-v1", chainId: 46630 }, { chainId: 4663 }]) {
      fixture.ref = { ...fixture.ref, ...patch };
      const html = render();
      expect(html).toContain("Pool deposits: Maintenance");
      expect(button(html, "Deposit on Ethereum")).toMatch(/\sdisabled(?:=|\s|$)/);
      expect(html).not.toContain("Any amount is accepted");
    }
    expect(fixture.deposit).not.toHaveBeenCalled();
  });
  it("offers a labeled decimal input, quick choices, Max and a soft-limit disclosure", () => {
    const html = render();
    expect(html).toContain('for="dep-amount"');
    expect(html).toMatch(/<input[^>]*id="dep-amount"[^>]*inputMode="decimal"/);
    expect(button(html, "Max")).not.toMatch(/\sdisabled(?:=|\s|$)/);
    expect(html).toContain("Enter any amount up to 100 USDC. Up to 6 decimal places.");
    expect(button(html, "50 USDC")).not.toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "100 USDC")).not.toMatch(/\sdisabled(?:=|\s|$)/);
    expect(html).toContain("100 USDC per deposit");
    expect(html).toContain("1000 USDC total pool balance");
    expect(html).toContain("Direct contract calls and concurrent deposits can exceed them");
  });
  it("at balance 950 enables 50 but disables 100", () => {
    fixture.capacity = betaDepositCapacity(usdc(950), 42n);
    const html = render();
    expect(button(html, "50 USDC")).not.toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "100 USDC")).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(html).toContain("<dt>Maximum deposit now</dt><dd>50 USDC</dd>");
  });
  it("disables deposits and shows kapasitas beta penuh at full balance", () => {
    fixture.capacity = betaDepositCapacity(usdc(1000), 42n);
    const html = render();
    expect(html).toContain("kapasitas beta penuh");
    for (const label of ["50 USDC", "100 USDC", "Max", "Deposit on Ethereum"])
      expect(button(html, label)).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(html).toContain("Withdrawals and ragequit remain available under their normal conditions");
    expect(fixture.deposit).not.toHaveBeenCalled();
  });
  it("fails closed on capacity read errors even when old capacity data exists", () => {
    fixture.failed = true;
    const html = render();
    expect(html).toContain("Beta capacity is unavailable");
    for (const label of ["50 USDC", "100 USDC", "Max", "Deposit on Ethereum"])
      expect(button(html, label)).toMatch(/\sdisabled(?:=|\s|$)/);
  });
  it("keeps custom entry and Max available below the smallest quick choice", () => {
    fixture.capacity = betaDepositCapacity(usdc(951), 42n);
    const html = render();
    expect(html).toContain("<input");
    expect(button(html, "50 USDC")).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "100 USDC")).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "Max")).not.toMatch(/\sdisabled(?:=|\s|$)/);
    expect(html).toContain("<dt>Maximum deposit now</dt><dd>49 USDC</dd>");
    expect(html).not.toContain("Remaining beta capacity is below the minimum deposit");
  });
  it("disables unaffordable quick choices while allowing a smaller wallet balance", () => {
    fixture.balance = 10_119_762n;
    const html = render();
    expect(html).toContain("10.119762 USDC");
    for (const label of ["50 USDC", "100 USDC"]) expect(button(html, label)).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "Max")).not.toMatch(/\sdisabled(?:=|\s|$)/);
  });
  it("holds deposits and Max when capacity is below the contract minimum", () => {
    fixture.pool.minDeposit = usdc(10);
    fixture.capacity = betaDepositCapacity(usdc(995), 42n);
    const html = render();
    expect(html).toContain("Remaining beta capacity is below the minimum deposit");
    expect(button(html, "Max")).toMatch(/\sdisabled(?:=|\s|$)/);
    expect(button(html, "Deposit on Ethereum")).toMatch(/\sdisabled(?:=|\s|$)/);
  });
});

function findControl(node: ReactNode, predicate: (props: any) => boolean): any {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (predicate(child.props)) return child.props;
    const found = findControl(child.props.children, predicate);
    if (found) return found;
  }
}
describe("custom deposit controls", () => {
  const props = () => ({ capacity: betaDepositCapacity(0n, 42n), unavailable: false, value: 10_119_762n,
    text: "10.119762", onChange: vi.fn(), onPick: vi.fn(), disabled: false, minimum: 0n, balance: usdc(1000) });
  it.each([
    [0n, 10_119_762n, 10_119_762n],
    [0n, usdc(500), usdc(100)],
    [usdc(951), usdc(100), usdc(49)],
    [usdc(1000) - 1n, usdc(100), 1n],
  ])("Max respects pool balance %s and wallet balance %s without rounding", (poolBalance, balance, expected) => {
    const input = { ...props(), capacity: betaDepositCapacity(poolBalance, 42n), balance };
    const max = findControl(BetaDepositAmounts(input), props => props.children === "Max");
    expect(max.disabled).toBe(false);
    max.onClick();
    expect(input.onPick).toHaveBeenCalledWith(expected);
  });
  it("preserves the typed decimal string and exposes local validation accessibly", () => {
    const input = props();
    const tree = BetaDepositAmounts({ ...input, error: "Insufficient USDC balance on Ethereum" });
    const field = findControl(tree, props => props.id === "dep-amount");
    expect(field.value).toBe("10.119762");
    field.onChange({ target: { value: "7.123456" } });
    expect(input.onChange).toHaveBeenCalledWith("7.123456");
    expect(input.onPick).not.toHaveBeenCalled();
    expect(field["aria-invalid"]).toBe(true);
    expect(field["aria-describedby"]).toContain("dep-amount-error");
    expect(renderToStaticMarkup(tree)).toContain('id="dep-amount-error" role="alert"');
  });
});
