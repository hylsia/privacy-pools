import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Exercise the retained workspace explicitly; default-off behavior has its own regression suite.
vi.mock("../../config/features.json", () => ({ default: { privateFund: true } }));

const fixture = vi.hoisted(() => ({
  current: {
    configured: true,
    activePool: { key: "fixture", network: { name: "Fixture" } },
    vault: { status: "unlocked", backupVerified: true },
    notes: { list: [] as { spent: boolean }[] },
    busy: false,
    balance: 0n,
    spendable: [],
  },
  deposit: vi.fn(() => "Deposit form"),
  withdraw: vi.fn(() => "Private proof funding form"),
  backup: vi.fn(() => "Verify encrypted backup"),
  setup: vi.fn(() => "Hylsia vault unlock"),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => fixture.current,
}));
vi.mock("../../client/src/components/pools/PoolsShell", () => ({
  default: ({ children }: any) => children,
}));
vi.mock("../../client/src/components/privacy/PoolHeader", () => ({
  default: () => "Pool summary",
}));
vi.mock("../../client/src/components/privacy/PrivateFundReadiness", () => ({
  default: () => "Live Hylsia service checks",
}));
vi.mock("../../client/src/components/privacy/PrivateFundHistory", () => ({
  default: () => "Encrypted funding history",
}));
vi.mock("../../client/src/components/privacy/WalletPublisher", () => ({
  default: () => null,
}));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({
  useVaultPoolActivity: () => {},
}));
vi.mock("../../client/src/components/privacy/DepositPanel", () => ({
  default: fixture.deposit,
}));
vi.mock("../../client/src/components/privacy/WithdrawPanel", () => ({
  default: fixture.withdraw,
}));
vi.mock("../../client/src/components/privacy/VaultPanel", () => ({
  BackupStep: fixture.backup,
  VaultSetup: fixture.setup,
}));
import PrivateFund from "../../client/src/pages/PrivateFund";
const render = () =>
  renderToStaticMarkup(
    createElement(Router, {
      ssrPath: "/pools/private-fund",
      children: createElement(PrivateFund),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  fixture.current.configured = true;
  fixture.current.vault = { status: "unlocked", backupVerified: true };
  fixture.current.notes.list = [];
});
describe("Private Fund Hylsia workspace", () => {
  it("requires vault unlock before mounting deposit or withdrawal actions", () => {
    fixture.current.vault.status = "locked";
    const html = render();
    expect(html).toContain("Hylsia vault unlock");
    expect(html).toContain("Hylsia Privacy Pools");
    expect(html).not.toContain("Aztec");
    expect(fixture.deposit).not.toHaveBeenCalled();
    expect(fixture.withdraw).not.toHaveBeenCalled();
  });
  it("retains the verified-backup gate before a new deposit", () => {
    fixture.current.vault.backupVerified = false;
    expect(render()).toContain("Verify encrypted backup");
    expect(fixture.deposit).not.toHaveBeenCalled();
    expect(fixture.withdraw).not.toHaveBeenCalled();
  });
  it("uses an existing note without forcing another deposit or backup export", () => {
    fixture.current.vault.backupVerified = false;
    fixture.current.notes.list = [{ spent: false }];
    expect(render()).toContain("Private proof funding form");
    expect(fixture.withdraw.mock.calls[0][0]).toMatchObject({
      privateFund: true,
    });
    expect(fixture.deposit).not.toHaveBeenCalled();
    expect(fixture.backup).not.toHaveBeenCalled();
  });
  it("does not treat spent notes as a private balance", () => {
    fixture.current.notes.list = [{ spent: true }];
    expect(render()).toContain("Deposit form");
    expect(fixture.withdraw).not.toHaveBeenCalled();
  });
  it("does not offer actions for a missing deployment or claim a completed audit", () => {
    fixture.current.configured = false;
    const html = render();
    expect(html).toContain("Choose a network with a deployed Hylsia pool");
    expect(html).toContain("Independent audit pending");
    expect(fixture.deposit).not.toHaveBeenCalled();
    expect(fixture.withdraw).not.toHaveBeenCalled();
  });
});
