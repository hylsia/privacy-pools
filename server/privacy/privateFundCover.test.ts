import { describe, expect, it } from "vitest";
import { privateFundingCoverPreflight } from "../../client/src/privacy/privateFundCover";
import { buildAssociationSet } from "../../shared/privacy/associationSet";
import { formatRecipe } from "../../shared/privacy/screening";
import type { ASPScreening } from "../../shared/privacy/api";
import type { PoolEvent } from "../../shared/privacy/types";

function fixture() {
  const labels = [11n, 22n, 33n, 44n];
  const events: PoolEvent[] = labels.map((label, i) => ({
    kind: "deposit", depositor: ("0x" + String(i + 1).repeat(40)) as `0x${string}`,
    commitment: label + 100n, label, value: [7n, 20n, 10n, 3n][i], precommitment: label + 200n,
    leafIndex: i, blockNumber: BigInt(i + 1), txHash: ("0x" + String(i + 1).repeat(64)) as `0x${string}`, logIndex: 0,
  }));
  events.push({ kind: "ragequit", ragequitter: "0x" + "3".repeat(40), commitment: 133n, label: 33n, value: 10n, blockNumber: 6n, txHash: "0x" + "5".repeat(64), logIndex: 0 } as PoolEvent);
  const root = buildAssociationSet(labels).tree.root;
  const cid = formatRecipe({ version: 1, considered: 4, excludedLeaves: [], asOfBlock: 20n, asOfTime: 1000, delaySeconds: 0, confirmations: 1 });
  const screening: ASPScreening = {
    policyVersion: 1, delaySeconds: 0, confirmations: 1, autoPublish: { running: false, seconds: 0 },
    exclusions: "none", rootDue: false, readmitted: 0, excluded: [],
    current: { root: root.toString(), cid, status: "verified", considered: 4, memberCount: 999 },
    snapshot: { root: root.toString(), cid, asOfBlock: "20", asOfTime: 1000, considered: 4, memberCount: 999, waiting: 0 },
  };
  return {
    synced: true, events, currentRoot: root, screening,
    own: { labels: new Set([11n]), addresses: new Set(["0x" + "2".repeat(40)]) },
  };
}

describe("Private Fund cover before depositing", () => {
  it("rebuilds the root and excludes own labels, known source addresses and public exits", () => {
    expect(privateFundingCoverPreflight(fixture())).toEqual({ status: "ready", count: 1, largest: 3n });
  });
  it("ignores deposits outside the published set and inflated server member counts", () => {
    const f = fixture();
    f.events.push({ ...f.events[0], leafIndex: 4, label: 55n, commitment: 155n, depositor: "0x" + "5".repeat(40), value: 1000n, blockNumber: 21n } as PoolEvent);
    expect(privateFundingCoverPreflight(f)).toEqual({ status: "ready", count: 1, largest: 3n });
  });
  it("returns zero when the remaining candidate is announced for exclusion", () => {
    const f = fixture();
    f.screening.excluded = [{ label: "44", leafIndex: 3, reason: "test", considered: true }];
    expect(privateFundingCoverPreflight(f)).toEqual({ status: "ready", count: 0, largest: 0n });
  });
  it("does not present readiness without a verified root, complete history and fresh screening", () => {
    const f = fixture();
    expect(privateFundingCoverPreflight({ ...f, synced: false }).status).toBe("checking");
    expect(privateFundingCoverPreflight({ ...f, currentRoot: 0n }).status).toBe("awaiting_root");
    expect(privateFundingCoverPreflight({ ...f, screening: null }).status).toBe("checking");
    expect(privateFundingCoverPreflight({ ...f, events: f.events.slice(1) }).status).toBe("unverified");
    expect(privateFundingCoverPreflight({ ...f, screening: { ...f.screening, exclusions: "invalid" } }).status).toBe("unverified");
    expect(privateFundingCoverPreflight({ ...f, screening: { ...f.screening, current: { ...f.screening.current!, root: "1" } } }).status).toBe("unverified");
  });
});
