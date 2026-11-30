import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_DEPLOYMENTS } from "../../shared/privacy/applicationProfiles";
import { BETA_DEPOSIT_POLICY } from "../../shared/privacy/depositLimits";

const view = vi.hoisted(() => ({
  ref: {} as any,
  vault: { status: "unlocked", backupVerified: true },
  deposit: vi.fn(), withdraw: vi.fn(), setup: vi.fn(),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({ configured: true, activePool: view.ref, vault: view.vault, notes: { list: [] }, activity: [] }),
}));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({
  useActivePool: () => view.ref, useVaultPoolActivity: () => undefined,
}));
vi.mock("../../client/src/components/pools/PoolsShell", () => ({ default: ({ children }: any) => children }));
vi.mock("../../client/src/components/privacy/DepositPanel", () => ({ default: () => { view.deposit(); return createElement("p", null, "Deposit workspace"); } }));
vi.mock("../../client/src/components/privacy/WithdrawPanel", () => ({ default: () => { view.withdraw(); return createElement("p", null, "Withdrawal and public exit workspace"); } }));
vi.mock("../../client/src/components/privacy/VaultPanel", () => ({
  BACKUP_STEP_ID: "backup",
  BackupStep: () => createElement("p", null, "Verify deposit backup"),
  VaultBackup: () => null,
  VaultSetup: () => { view.setup(); return createElement("p", null, "Restore original backup"); },
}));
vi.mock("../../client/src/components/privacy/PoolHeader", () => ({ default: () => null }));
vi.mock("../../client/src/components/privacy/WalletPublisher", () => ({ default: () => null }));
vi.mock("../../client/src/components/privacy/OriginCertificateCard", () => ({ default: () => null }));
vi.mock("../../client/src/components/privacy/NotesPanel", () => ({ default: () => createElement("p", null, "Existing notes") }));
import Vault from "../../client/src/pages/Vault";

beforeEach(() => {
  vi.clearAllMocks();
  view.vault = { status: "unlocked", backupVerified: true };
  view.ref = { ...APPLICATION_DEPLOYMENTS[46630], assetId: "eth" };
});
const render = () => renderToStaticMarkup(createElement(Router, { ssrPath: "/pools/vault", children: createElement(Vault) }));

describe("maintenance vault retains recovery and exits", () => {
  it.each([true, false])("opens v1 withdrawals and notes with backupVerified=%s instead of the deposit setup", backupVerified => {
    view.vault.backupVerified = backupVerified;
    const html = render();
    expect(html).toContain("H-01");
    expect(html).toContain("Withdrawal and public exit workspace");
    expect(html).toContain("Existing notes");
    expect(html).not.toContain("Verify deposit backup");
    expect(view.deposit).not.toHaveBeenCalled();
    expect(view.withdraw).toHaveBeenCalledOnce();
    expect(html).toMatch(/<button[^>]*role="tab"[^>]*disabled=""[^>]*>Deposit<\/button>/);
  });
  it("keeps restore accessible before a legacy vault is unlocked", () => {
    view.vault.status = "locked";
    const html = render();
    expect(html).toContain("Restore original backup");
    expect(view.setup).toHaveBeenCalledOnce();
    expect(view.deposit).not.toHaveBeenCalled();
    expect(view.withdraw).not.toHaveBeenCalled();
  });
  it("keeps the flagship deposit workspace enabled after backup verification", () => {
    view.ref = { ...BETA_DEPOSIT_POLICY, protocol: "hylsia-pp-v2-erc20" };
    const html = render();
    expect(html).toContain("Deposit workspace");
    expect(view.deposit).toHaveBeenCalledOnce();
    expect(html).not.toContain("This pool is in maintenance");
  });
});
