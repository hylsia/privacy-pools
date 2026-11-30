import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { beforeEach, describe, expect, it, vi } from "vitest";

const view = vi.hoisted(() => ({
  address: "0x2222222222222222222222222222222222222222" as string | undefined,
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  busy: false,
  root: 0n,
  rootDue: true,
  walletPublishable: true,
  members: 1,
  waiting: 0,
  publisher: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  automation: undefined as any,
  notes: [] as any[],
  vaultStatus: "locked",
  lastBlock: 100n,
  events: [] as any[],
  noteState: { kind: "in_set", size: 2, next: null } as any,
  publish: vi.fn(),
}));
vi.mock("../../client/src/privacy/config", () => ({
  POOL_ASSET_ID: "usdc",
  POOL_ASSET: { symbol: "USDC", decimals: 6 },
}));
vi.mock("wagmi", () => ({ useAccount: () => ({ address: view.address }) }));
vi.mock("../../client/src/privacy/useWalletSession", () => ({
  useWalletSession: () => ({
    address: view.address,
    chooseAccount: vi.fn(),
    connect: vi.fn(),
    snapshot: () => ({ address: view.address }),
  }),
}));
vi.mock("../../client/src/privacy/PrivacyProvider", () => ({
  usePrivacy: () => ({
    activePool: { chainId: 1, pool: view.pool, network: { name: "Ethereum" } },
    pool: {
      status: "ready",
      inSync: true,
      historyVerified: true,
      aspRoot: view.root,
      events: view.events,
      lastBlock: view.lastBlock,
    },
    notes: { list: view.notes },
    vault: { status: view.vaultStatus },
    busy: view.busy,
    publishEligibilityRoot: view.publish,
  }),
}));
vi.mock("../../client/src/components/privacy/Screening", () => ({
  useScreeningReader: () => () => ({ state: view.noteState }),
  useASPStatusOf: () => ({
    screening: {
      publisher: view.publisher,
      automation: view.automation,
      confirmations: 12,
      rootDue: view.rootDue,
      walletPublishable: view.walletPublishable,
      snapshot: {
        memberCount: view.members,
        waiting: view.waiting,
        asOfBlock: "20",
        root: "123",
        cid: "public-test-recipe",
      },
      current:
        view.root > 0n ? { root: view.root.toString(), memberCount: 1 } : null,
      next: { joins: view.rootDue ? 2 : 0, removals: 0 },
    },
  }),
}));
vi.mock("../../client/src/components/privacy/PrivacyCheck", () => ({
  usePoolServices: () => ({ status: "ready", relayerAvailable: true }),
  useOwnAndWallet: () => ({ labels: new Set(), addresses: new Set() }),
}));
vi.mock("../../client/src/privacy/useRelayer", () => ({
  useSelectedRelayer: () => ({ origin: null, label: "This site" }),
  useRelayerQuotes: () => ({ data: { quotes: [] } }),
}));
vi.mock("../../client/src/components/pools/ConnectionSettings", () => ({
  default: () => null,
}));
import WalletPublisher from "../../client/src/components/privacy/WalletPublisher";
import PrivateFundReadiness from "../../client/src/components/privacy/PrivateFundReadiness";
import { applicationDeploymentsForAsset } from "../../shared/privacy/applicationProfiles";

const publisher = applicationDeploymentsForAsset("usdc")[1].aspPostman;
const panel = () => renderToStaticMarkup(createElement(WalletPublisher));
const readiness = () =>
  renderToStaticMarkup(
    createElement(Router, {
      ssrPath: "/pools/private-fund",
      children: createElement(PrivateFundReadiness),
    })
  );
function publishDisabled(html: string) {
  const button = html.match(
    /<button\b([^>]*)>Publish eligibility root<\/button>/
  );
  expect(button).not.toBeNull();
  return button![1].includes('disabled=""');
}

beforeEach(() => {
  view.address = "0x2222222222222222222222222222222222222222";
  view.pool = applicationDeploymentsForAsset("usdc")[1].pool;
  view.busy = false;
  view.root = 0n;
  view.rootDue = true;
  view.walletPublishable = true;
  view.members = 1;
  view.waiting = 0;
  view.publisher = publisher;
  view.automation = undefined;
  view.notes = [];
  view.vaultStatus = "locked";
  view.lastBlock = 100n;
  view.events = [];
  view.noteState = { kind: "in_set", size: 2, next: null };
  vi.clearAllMocks();
});

describe("Private Fund publisher handoff", () => {
  it("shows the publisher account and an explicit account-selection action without authorizing a depositor to publish", () => {
    const html = panel();
    expect(html).toContain("Withdrawal readiness");
    expect(html).toContain("publisher wallet&#x27;s approval");
    expect(html).toContain(publisher);
    expect(publishDisabled(html)).toBe(true);
    expect(html).toContain("Choose publisher account");
    expect(html).not.toContain("Select this account");
    expect(view.publish).not.toHaveBeenCalled();
    expect(readiness()).toContain("1 eligible deposit is ready");
  });
  it("enables only a due root for the exact authorized publisher without auto-submitting it", () => {
    view.address = publisher;
    expect(publishDisabled(panel())).toBe(false);
    expect(view.publish).not.toHaveBeenCalled();
    view.rootDue = false;
    expect(publishDisabled(panel())).toBe(true);
  });
  it("keeps publication disabled while deposits are waiting, policy is paused or an operation is busy", () => {
    view.address = publisher;
    view.rootDue = false;
    view.members = 0;
    view.waiting = 1;
    expect(panel()).toContain("Deposits are still being screened");
    expect(publishDisabled(panel())).toBe(true);
    expect(readiness()).toContain("1 deposit is still being screened");
    view.rootDue = true;
    view.walletPublishable = false;
    expect(panel()).toContain("Publication is paused");
    expect(publishDisabled(panel())).toBe(true);
    view.walletPublishable = true;
    view.busy = true;
    expect(panel()).toContain('disabled=""');
    expect(view.publish).not.toHaveBeenCalled();
  });
  it("keeps the publisher action unavailable for an unknown pool and distinguishes a published root", () => {
    view.pool = "0x3333333333333333333333333333333333333333";
    expect(panel()).toBe("");
    view.pool = applicationDeploymentsForAsset("usdc")[1].pool;
    view.root = 1n;
    expect(readiness()).toContain("An ASP root is published");
  });
  it("follows the live rotated publisher rather than the original deployment account", () => {
    view.publisher = "0xbfda403d07e5B68d5b0fC0e3518D5BA8ACEA7221";
    view.address = publisher;
    expect(publishDisabled(panel())).toBe(true);
    view.address = view.publisher;
    expect(publishDisabled(panel())).toBe(false);
  });
  it("shows active automation only for fresh healthy health and leaves a manual fallback when it fails", () => {
    view.address = publisher;
    view.automation = {
      state: "verified",
      worker: {
        version: 1,
        chainId: 1,
        pool: view.pool,
        publisher,
        intervalSeconds: 60,
        checkedAt: Date.now(),
        outcome: "idle",
        lastSubmittedAt: null,
        txHash: null,
      },
    };
    expect(panel()).toContain("Automatic publisher active");
    expect(publishDisabled(panel())).toBe(true);
    view.automation.worker.checkedAt = Date.now() - 180001;
    expect(panel()).not.toContain("Automatic publisher active");
    expect(publishDisabled(panel())).toBe(false);
    view.automation.worker.checkedAt = Date.now();
    view.automation.worker.outcome = "unfunded";
    expect(panel()).toContain("publisher needs ETH for gas");
    expect(view.publish).not.toHaveBeenCalled();
  });
  it("shows local progress only after unlock and sufficient confirmations without rendering note secrets", () => {
    view.notes = [
      {
        depositIndex: 2,
        hop: 0,
        label: 7n,
        value: 4_000_000n,
        spent: false,
        secret: 987654321001234567n,
        nullifier: 987654321998765432n,
      },
    ];
    view.events = [{ kind: "deposit", label: 7n, blockNumber: 90n }];
    expect(panel()).not.toContain("Note #2.0");
    view.vaultStatus = "unlocked";
    expect(panel()).toContain("Waiting for confirmations");
    view.lastBlock = 101n;
    const html = panel();
    expect(html).toContain('aria-label="Note 2.0: Ready to withdraw"');
    expect(html).not.toContain("987654321001234567");
    expect(html).not.toContain("987654321998765432");
    expect(view.publish).not.toHaveBeenCalled();
  });
  it("omits zero-valued change notes instead of showing them as ready to withdraw", () => {
    view.vaultStatus = "unlocked";
    view.notes = [
      { depositIndex: 0, hop: 1, label: 7n, value: 0n, spent: false },
      { depositIndex: 2, hop: 0, label: 8n, value: 4_000_000n, spent: false },
    ];
    view.events = [
      { kind: "deposit", label: 7n, blockNumber: 70n },
      { kind: "deposit", label: 8n, blockNumber: 80n },
    ];
    const html = panel();
    expect(html).not.toContain("Note #0.1");
    expect(html).toContain("Note #2.0");
    expect(
      html.match(/aria-label="Note .*?: Ready to withdraw"/g)
    ).toHaveLength(1);
  });
  it("distinguishes published members from deposits still awaiting a new root", () => {
    view.root = 1n;
    view.members = 3;
    const html = panel();
    expect(html).toContain("3 eligible deposits");
    expect(html).toContain("1 in the published set");
    expect(html).toContain("2 awaiting publication");
    expect(html).toContain("Review public root data");
    expect(view.publish).not.toHaveBeenCalled();
  });
  it("does not present an excluded or unverified note as ready even while a worker is healthy", () => {
    view.vaultStatus = "unlocked";
    view.automation = {
      state: "verified",
      worker: {
        version: 1,
        chainId: 1,
        pool: view.pool,
        publisher,
        intervalSeconds: 60,
        checkedAt: Date.now(),
        outcome: "idle",
        lastSubmittedAt: null,
        txHash: null,
      },
    };
    view.notes = [
      { depositIndex: 2, hop: 0, label: 7n, value: 4_000_000n, spent: false },
    ];
    view.events = [{ kind: "deposit", label: 7n, blockNumber: 80n }];
    for (const state of [
      { kind: "excluded" },
      { kind: "unverified" },
      { kind: "removal_announced" },
    ]) {
      view.noteState = state;
      expect(panel()).not.toContain('aria-label="Note 2.0: Ready to withdraw"');
    }
  });
});
