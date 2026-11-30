import { describe, expect, it, vi } from "vitest";
import {
  deriveActivityKey,
  LOG_FORMAT,
  seal,
  logAad,
} from "../../client/src/privacy/activityStore";
import {
  changeFundingJournal,
  claimAttempt,
  EMPTY_FUNDING_JOURNAL,
  FUNDING_JOURNAL_KEY,
  fundingDraftReady,
  loadFundingJournal,
  saveDraft,
  recordFundingObservation,
  submitFundingOnce,
  fundingRelayHash,
  type FundingDraft,
} from "../../client/src/privacy/fundingJournal";
import {
  clearActivityStorage,
  forgetDeviceStorage,
  type StorageLike,
} from "../../client/src/privacy/migrate";

const pool = "0x1111111111111111111111111111111111111111";
const wallet = "0x2222222222222222222222222222222222222222";
const draft: FundingDraft = {
  id: "plan-1",
  chainId: 1,
  pool,
  wallet,
  noteKey: "123456789123456789",
  amountWei: "10000000",
  minCover: 3,
  notBefore: 5000,
  createdAt: 1000,
};
function storage(): StorageLike {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => {
      values.set(k, v);
    },
    removeItem: k => {
      values.delete(k);
    },
    key: i => [...values.keys()][i] ?? null,
  };
}
const session = async (n = 7) => ({
  key: await deriveActivityKey(new Uint8Array(32).fill(n)),
  fingerprint: "123456",
});

describe("encrypted waiting plans and funding reservations", () => {
  it("keeps malformed relayer responses out of recovery history", () => {
    const txHash = `0x${"ab".repeat(32)}`;
    expect(fundingRelayHash({ chainId: 1, txHash }, 1)).toBe(txHash);
    for (const value of [
      null,
      {},
      { txHash: "invalid" },
      { txHash: 1 },
      { chainId: 4663, txHash },
      { chainId: "1", txHash },
    ])
      expect(() => fundingRelayHash(value, 1)).toThrow(/remains reserved/);
  });
  it("cancels after reservation but before broadcast when the fresh review changes", async () => {
    const store = storage();
    const s = await session();
    let reviewed = true;
    const send = vi.fn(async () => "hash");
    await expect(
      submitFundingOnce({
        attempt: {
          id: "cancelled",
          chainId: 1,
          pool,
          noteKey: draft.noteKey,
          startedAt: 1000,
          outcome: "unknown",
        },
        edit: async change => {
          await changeFundingJournal(store, s, change, () => true);
          reviewed = false;
        },
        assertReady: () => {
          if (!reviewed) throw new Error("Review cancelled");
        },
        send,
      })
    ).rejects.toThrow("Review cancelled");
    expect(send).not.toHaveBeenCalled();
    expect((await loadFundingJournal(store, s)).attempts[0].outcome).toBe(
      "reverted"
    );
  });
  it("keeps an unknown reservation on transport failure and never retries the note automatically", async () => {
    const store = storage();
    const s = await session();
    const send = vi.fn(async () => {
      throw new Error("Connection lost after request");
    });
    const options = {
      attempt: {
        id: "ambiguous",
        chainId: 1,
        pool,
        noteKey: draft.noteKey,
        startedAt: 1000,
        outcome: "unknown" as const,
      },
      edit: async (change: any) => {
        await changeFundingJournal(store, s, change, () => true);
      },
      assertReady: () => {},
      send,
    };
    await expect(submitFundingOnce(options)).rejects.toThrow(/Connection lost/);
    expect((await loadFundingJournal(store, s)).attempts[0].outcome).toBe(
      "unknown"
    );
    await expect(submitFundingOnce(options)).rejects.toThrow(/already has/);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("does not broadcast when encrypted progress cannot be persisted", async () => {
    const send = vi.fn(async () => "hash");
    await expect(
      submitFundingOnce({
        attempt: {
          id: "blocked",
          chainId: 1,
          pool,
          noteKey: "123",
          startedAt: 1000,
          outcome: "unknown",
        },
        edit: async () => {
          throw new Error("Device storage unavailable");
        },
        assertReady: () => {},
        send,
      })
    ).rejects.toThrow(/storage unavailable/);
    expect(send).not.toHaveBeenCalled();
  });
  it("restores plans after unlock without retaining quotes, signatures, secrets or bridge consent", async () => {
    const store = storage();
    const s = await session();
    await changeFundingJournal(
      store,
      s,
      j =>
        saveDraft(j, {
          ...draft,
          quote: "old-quote",
          consent: true,
          secret: "never-store-this",
        } as FundingDraft),
      () => true
    );
    const encrypted = store.getItem(FUNDING_JOURNAL_KEY)!;
    for (const value of [
      wallet,
      pool,
      draft.noteKey,
      draft.amountWei,
      "never-store-this",
      "old-quote",
    ])
      expect(encrypted).not.toContain(value);
    expect((await loadFundingJournal(store, await session())).plans).toEqual([
      draft,
    ]);
    expect(JSON.stringify(await loadFundingJournal(store, s))).not.toMatch(
      /quote|consent|signature|secret/
    );
  });
  it("enforces both the chosen time and known cover without projecting future anonymity", () => {
    expect(fundingDraftReady(draft, 3, 5000)).toBe(true);
    expect(fundingDraftReady(draft, 3, 4999)).toBe(false);
    for (const n of [null, 0, 2, 3.5, NaN, Infinity])
      expect(fundingDraftReady(draft, n, 5000)).toBe(false);
  });
  it("atomically merges independent tab changes and replaces only the same note's plan", async () => {
    const store = storage();
    const s = await session();
    await Promise.all([
      changeFundingJournal(
        store,
        s,
        j => saveDraft(j, draft),
        () => true
      ),
      changeFundingJournal(
        store,
        s,
        j => saveDraft(j, { ...draft, id: "plan-2", noteKey: "456" }),
        () => true
      ),
    ]);
    expect((await loadFundingJournal(store, s)).plans).toHaveLength(2);
    await changeFundingJournal(
      store,
      s,
      j => saveDraft(j, { ...draft, id: "replacement", minCover: 5 }),
      () => true
    );
    expect(
      (await loadFundingJournal(store, s)).plans.map(p => p.id).sort()
    ).toEqual(["plan-2", "replacement"]);
  });
  it("refuses duplicate broadcasts across tabs, after a reload and after an unknown relayer response", async () => {
    const store = storage();
    const s = await session();
    const attempt = {
      id: "attempt-1",
      chainId: 1,
      pool,
      noteKey: draft.noteKey,
      startedAt: 1000,
      outcome: "unknown" as const,
    };
    const results = await Promise.allSettled(
      ["one", "two"].map(id =>
        changeFundingJournal(
          store,
          s,
          j => claimAttempt(j, { ...attempt, id }),
          () => true
        )
      )
    );
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    await expect(
      changeFundingJournal(
        store,
        await session(),
        j => claimAttempt(j, attempt),
        () => true
      )
    ).rejects.toThrow(/already has/);
    // Deleting a waiting plan never clears a possibly submitted transaction.
    await changeFundingJournal(
      store,
      s,
      j => ({ ...j, plans: [] }),
      () => true
    );
    const restored = await loadFundingJournal(store, s);
    expect(() => claimAttempt(restored, attempt)).toThrow(/already has/);
    expect(restored.attempts).toHaveLength(1);
  });
  it("allows a fresh attempt only after a known reservation is explicitly retired", () => {
    const attempt = {
      id: "attempt",
      chainId: 1,
      pool,
      noteKey: "123",
      startedAt: 1000,
      outcome: "reverted" as const,
    };
    expect(
      claimAttempt(
        { ...EMPTY_FUNDING_JOURNAL, attempts: [attempt] },
        { ...attempt, id: "next", outcome: "unknown" }
      ).attempts
    ).toHaveLength(2);
  });
  it("never counts one destination receipt against two source transfers", () => {
    const txHash = `0x${"ab".repeat(32)}`;
    const observation = {
      checkedAt: 1000,
      candidates: [{ status: "COMPLETED", txHash }],
      credit: {
        txHash,
        blockHash: `0x${"cd".repeat(32)}`,
        amountWei: "9000000",
        blockNumber: "10",
        confirmedAt: 900,
        verifiedAt: 1000,
      },
    };
    const journal = recordFundingObservation(
      EMPTY_FUNDING_JOURNAL,
      "one",
      observation
    );
    expect(() => recordFundingObservation(journal, "two", observation)).toThrow(
      /already recorded/
    );
    expect(() =>
      recordFundingObservation(EMPTY_FUNDING_JOURNAL, "one", {
        ...observation,
        candidates: [{ status: "PROCESSING", txHash }],
      })
    ).toThrow(/completed bridge candidate/);
  });
  it("fails closed for a changed vault, corruption, wrong key or substituted envelope", async () => {
    const store = storage();
    const s = await session();
    await changeFundingJournal(
      store,
      s,
      j => saveDraft(j, draft),
      () => true
    );
    const previous = store.getItem(FUNDING_JOURNAL_KEY);
    await expect(
      changeFundingJournal(
        store,
        s,
        j => j,
        () => false
      )
    ).rejects.toThrow(/Unlock/);
    expect(store.getItem(FUNDING_JOURNAL_KEY)).toBe(previous);
    await expect(loadFundingJournal(store, await session(8))).rejects.toThrow();
    await expect(
      loadFundingJournal(store, { ...s, fingerprint: "another" })
    ).rejects.toThrow();
    store.setItem(
      FUNDING_JOURNAL_KEY,
      await seal(s.key, LOG_FORMAT, logAad(s.fingerprint), [])
    );
    await expect(loadFundingJournal(store, s)).rejects.toThrow();
    const changed = store.getItem(FUNDING_JOURNAL_KEY);
    await expect(
      changeFundingJournal(
        store,
        s,
        j => saveDraft(j, draft),
        () => true
      )
    ).rejects.toThrow();
    expect(store.getItem(FUNDING_JOURNAL_KEY)).toBe(changed);
  });
  it("does not write if the session closes during encryption; Forget deletes the journal", async () => {
    const store = storage();
    const s = await session();
    let reads = 0;
    await expect(
      changeFundingJournal(
        store,
        s,
        j => saveDraft(j, draft),
        () => ++reads < 2
      )
    ).rejects.toThrow(/locked or replaced/);
    expect(store.getItem(FUNDING_JOURNAL_KEY)).toBeNull();
    await changeFundingJournal(
      store,
      s,
      j => saveDraft(j, draft),
      () => true
    );
    clearActivityStorage(store);
    expect(store.getItem(FUNDING_JOURNAL_KEY)).toBeNull();
    await changeFundingJournal(
      store,
      s,
      j => saveDraft(j, draft),
      () => true
    );
    forgetDeviceStorage(store);
    expect(store.getItem(FUNDING_JOURNAL_KEY)).toBeNull();
  });
});
