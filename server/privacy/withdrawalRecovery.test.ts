import { describe, expect, it, vi } from "vitest";
import { TRPCClientError } from "@trpc/client";
import {
  encodeAbiParameters,
  encodeEventTopics,
  zeroAddress,
  type Hex,
} from "viem";
import { PRIVACY_POOL_ABI } from "../../shared/privacy/abi";
import type {
  Activity,
  PoolState,
} from "../../client/src/privacy/PrivacyProvider";
import type { WithdrawnEvent } from "../../shared/privacy/types";
import {
  assertWithdrawalReceipt,
  checkedWithdrawalHash,
  interruptedWithdrawal,
  LEGACY_RELOAD_ERROR,
  reconcileWithdrawal,
  relayRefusedBeforeBroadcast,
  submitWithdrawalOnce,
  withdrawalRetryBlocker,
} from "../../client/src/privacy/withdrawalRecovery";
import {
  deriveActivityKey,
  loadActivityLog,
  writeActivityLog,
} from "../../client/src/privacy/activityStore";
import type { StorageLike } from "../../client/src/privacy/migrate";

const pool = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const relayer = "0x3333333333333333333333333333333333333333";
const hash = `0x${"ab".repeat(32)}` as Hex;
const attempt = (patch: Partial<Activity> = {}): Activity => ({
  id: "withdrawal-1",
  kind: "withdraw",
  status: "pending",
  chainId: 1,
  pool,
  recipient,
  amountWei: 4_000_000n,
  feeWei: 1_000_000n,
  via: "relayer",
  createdAt: 1000,
  updatedAt: 1000,
  withdrawalPhase: "submitting",
  withdrawalRecovery: {
    version: 1,
    noteCommitment: 123n,
    nullifierHash: 456n,
    newCommitment: 789n,
    relayer,
    deadline: 2000n,
    afterBlock: 10n,
  },
  ...patch,
});
const event = (patch: Partial<WithdrawnEvent> = {}): WithdrawnEvent => ({
  kind: "withdraw",
  recipient,
  relayer,
  value: 4_000_000n,
  fee: 1_000_000n,
  spentNullifier: 456n,
  newCommitment: 789n,
  leafIndex: 1,
  blockNumber: 11n,
  logIndex: 0,
  txHash: hash,
  ...patch,
});
const state = (patch: Partial<PoolState> = {}): PoolState => ({
  status: "ready",
  scope: 1n,
  aspRoot: 2n,
  lastRoot: 3n,
  leafCount: 2,
  dead: false,
  minDeposit: 0n,
  events: [],
  lastBlock: 20n,
  tree: null,
  inSync: true,
  historyVerified: true,
  syncedAt: 1000,
  ...patch,
});
function storage(): StorageLike {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: key => {
      values.delete(key);
    },
    key: index => [...values.keys()][index] ?? null,
  };
}

function receipt(a = attempt()) {
  return {
    status: "success",
    transactionHash: hash,
    to: pool,
    from: relayer,
    logs: [
      {
        address: pool,
        topics: encodeEventTopics({
          abi: PRIVACY_POOL_ABI,
          eventName: "Withdrawn",
          args: { recipient, relayer },
        }),
        data: encodeAbiParameters(
          [
            { type: "uint256" },
            { type: "uint256" },
            { type: "uint256" },
            { type: "uint256" },
            { type: "uint32" },
          ],
          [
            a.amountWei,
            a.feeWei!,
            a.withdrawalRecovery!.nullifierHash,
            a.withdrawalRecovery!.newCommitment,
            1,
          ]
        ),
      },
    ],
  } as any;
}

describe("withdrawal recovery after reload or a lost relayer response", () => {
  it("keeps explicit validation refusals separate from uncertain transport and signer failures", () => {
    const refusal = Object.assign(
      new TRPCClientError("The pool rejected the withdrawal"),
      { data: { code: "BAD_REQUEST" } }
    );
    expect(relayRefusedBeforeBroadcast(refusal)).toBe(true);
    const uncertain = Object.assign(
      new TRPCClientError("Signer outcome is uncertain"),
      { data: { code: "PRECONDITION_FAILED" } }
    );
    expect(relayRefusedBeforeBroadcast(uncertain)).toBe(false);
    expect(relayRefusedBeforeBroadcast(new Error("BAD_REQUEST"))).toBe(false);
    expect(relayRefusedBeforeBroadcast(new Error("Lost response"))).toBe(false);
  });

  it("distinguishes preparation from a possible send and repairs the old false failed status", () => {
    expect(interruptedWithdrawal(attempt())).toMatchObject({
      status: "unknown",
    });
    expect(interruptedWithdrawal(attempt({ txHash: hash }))).toBeNull();
    expect(
      interruptedWithdrawal(
        attempt({ withdrawalPhase: "preparing", withdrawalRecovery: undefined })
      )
    ).toMatchObject({
      status: "failed",
      error: expect.stringContaining("before submission"),
    });
    expect(
      interruptedWithdrawal(
        attempt({
          status: "failed",
          withdrawalRecovery: undefined,
          error: LEGACY_RELOAD_ERROR,
        })
      )
    ).toMatchObject({
      status: "unknown",
      error: expect.stringContaining("older withdrawal"),
    });
    expect(interruptedWithdrawal(attempt({ status: "confirmed" }))).toBeNull();
    expect(
      interruptedWithdrawal(
        attempt({ status: "failed", error: "Transaction reverted" })
      )
    ).toBeNull();
  });

  it("recovers the transaction hash from the exact spent nullifier, recipient, fee, amount and change commitment", () => {
    expect(
      reconcileWithdrawal(
        attempt({ status: "unknown" }),
        state({ events: [event()] })
      )
    ).toEqual({ status: "confirmed", txHash: hash, error: undefined });
    expect(
      reconcileWithdrawal(
        attempt(),
        state({ events: [event({ spentNullifier: 999n })] })
      )
    ).toBeNull();
    for (const patch of [
      { recipient: pool },
      { fee: 0n },
      { value: 1n },
      { newCommitment: 1n },
      { relayer: zeroAddress },
      { blockNumber: 9n },
    ])
      expect(
        reconcileWithdrawal(attempt(), state({ events: [event(patch)] }))
      ).toMatchObject({
        status: "failed",
        error: expect.stringContaining("different withdrawal"),
      });
  });

  it("does not accept unchecked snapshots, stale history or another note as confirmation", () => {
    for (const patch of [
      { status: "error" as const },
      { inSync: false },
      { historyVerified: false },
    ])
      expect(
        reconcileWithdrawal(attempt(), state({ ...patch, events: [event()] }))
      ).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt({ kind: "deposit" }),
        state({ events: [event()] })
      )
    ).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt({ withdrawalRecovery: undefined }),
        state({ events: [event()] })
      )
    ).toBeNull();
  });

  it("releases a missed request only after a complete scan covers a finalized block past its contract deadline", () => {
    expect(reconcileWithdrawal(attempt(), state())).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt(),
        state({ finalizedBlock: { number: 21n, timestamp: 9999n } })
      )
    ).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt(),
        state({ finalizedBlock: { number: 9n, timestamp: 9999n } })
      )
    ).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt(),
        state({ finalizedBlock: { number: 20n, timestamp: 2000n } })
      )
    ).toBeNull();
    expect(
      reconcileWithdrawal(
        attempt(),
        state({ finalizedBlock: { number: 20n, timestamp: 2001n } })
      )
    ).toMatchObject({
      status: "failed",
      error: expect.stringContaining("expired on the finalized chain"),
    });
    expect(
      reconcileWithdrawal(
        attempt({
          withdrawalRecovery: {
            ...attempt().withdrawalRecovery!,
            deadline: 0n,
          },
        }),
        state({ finalizedBlock: { number: 20n, timestamp: 9999n } })
      )
    ).toBeNull();
  });

  it("reserves only the same pool and note while its outcome is unknown", () => {
    const a = attempt({ status: "unknown" });
    expect(withdrawalRetryBlocker([a], { pool, chainId: 1 }, 123n)).toMatch(
      /earlier withdrawal/
    );
    expect(
      withdrawalRetryBlocker([a], { pool, chainId: 4663 }, 123n)
    ).toBeNull();
    expect(
      withdrawalRetryBlocker([a], { pool: recipient, chainId: 1 }, 123n)
    ).toBeNull();
    expect(withdrawalRetryBlocker([a], { pool, chainId: 1 }, 999n)).toBeNull();
    expect(
      withdrawalRetryBlocker([{ ...a, status: "failed" }], a, 123n)
    ).toBeNull();
  });

  it("reserves a reused nullifier even when a legacy note has a different commitment", () => {
    expect(
      withdrawalRetryBlocker([attempt()], { pool, chainId: 1 }, 999n, 456n)
    ).toMatch(/earlier withdrawal/);
    const exit = {
      kind: "ragequit",
      ragequitter: recipient,
      commitment: 123n,
      label: 3n,
      value: 4_000_000n,
      blockNumber: 11n,
      txHash: hash,
      logIndex: 0,
    } as const;
    expect(
      reconcileWithdrawal(attempt(), state({ events: [exit] }))
    ).toMatchObject({
      status: "failed",
      error: expect.stringContaining("exited publicly"),
    });
  });

  it("rejects malformed transaction references and successful receipts for another payment", () => {
    expect(checkedWithdrawalHash({ chainId: 1, txHash: hash }, 1)).toBe(hash);
    for (const response of [
      null,
      {},
      { txHash: "bad" },
      { chainId: 4663, txHash: hash },
      { chainId: "1", txHash: hash },
    ])
      expect(() => checkedWithdrawalHash(response, 1)).toThrow(
        /invalid transaction/
      );
    const a = attempt({ txHash: hash });
    expect(() => assertWithdrawalReceipt(receipt(), a)).not.toThrow();
    for (const patch of [
      { recipient: pool },
      { feeWei: 0n },
      { amountWei: 1n },
      { withdrawalRecovery: { ...a.withdrawalRecovery!, newCommitment: 999n } },
    ])
      expect(() =>
        assertWithdrawalReceipt(receipt(), { ...a, ...patch })
      ).toThrow(/reviewed withdrawal/);
    expect(() =>
      assertWithdrawalReceipt({ ...receipt(), to: recipient }, a)
    ).toThrow();
    expect(() =>
      assertWithdrawalReceipt(
        { ...receipt(), transactionHash: `0x${"cd".repeat(32)}` },
        a
      )
    ).toThrow();
  });

  it("persists encrypted recovery before sending, survives a lost response and never replays the withdrawal", async () => {
    const store = storage();
    const session = {
      key: await deriveActivityKey(new Uint8Array(32).fill(7)),
      fingerprint: "123",
    };
    const a = attempt();
    const read = async () =>
      (await loadActivityLog(store, session)).entries as unknown as Activity[];
    const send = vi.fn(async () => {
      expect((await read())[0].withdrawalRecovery).toEqual(
        a.withdrawalRecovery
      );
      throw new Error("Lost HTTP response after broadcast");
    });
    await expect(
      submitWithdrawalOnce({
        entry: a,
        fingerprint: session.fingerprint,
        read,
        persist: () => writeActivityLog(store, session, [a]),
        assertReady: () => {},
        send,
      })
    ).rejects.toThrow(/Lost HTTP/);
    const restored = (await read())[0];
    expect(restored.txHash).toBeUndefined();
    expect(interruptedWithdrawal(restored)).toMatchObject({
      status: "unknown",
    });
    await expect(
      submitWithdrawalOnce({
        entry: { ...a, id: "retry" },
        fingerprint: session.fingerprint,
        read,
        persist: async () => true,
        assertReady: () => {},
        send,
      })
    ).rejects.toThrow(/earlier withdrawal/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      reconcileWithdrawal(restored, state({ events: [event()] }))
    ).toMatchObject({ status: "confirmed", txHash: hash });
    expect(
      JSON.stringify(
        [...Array(store.length)].map((_, i) => store.getItem(store.key(i)!))
      )
    ).not.toContain(recipient);
  });

  it("does not send if persistence fails or the vault changes during encryption", async () => {
    const send = vi.fn(async () => hash);
    const options = {
      entry: attempt(),
      fingerprint: "123",
      read: async () => [],
      persist: async () => false,
      assertReady: () => {},
      send,
    };
    await expect(submitWithdrawalOnce(options)).rejects.toThrow(
      /could not be saved/
    );
    let live = true;
    await expect(
      submitWithdrawalOnce({
        ...options,
        assertReady: () => {
          if (!live) throw new Error("Vault changed");
        },
        persist: async () => {
          live = false;
          return true;
        },
      })
    ).rejects.toThrow(/Vault changed/);
    expect(send).not.toHaveBeenCalled();
  });

  it("serializes competing tabs and refuses the second attempt after the first persisted its marker", async () => {
    let saved: Activity[] = [];
    const send = vi.fn(async () => hash);
    const run = (id: string) => {
      const a = attempt({ id });
      return submitWithdrawalOnce({
        entry: a,
        fingerprint: "same-vault",
        read: async () => saved,
        persist: async () => {
          saved = [...saved, a];
          return true;
        },
        assertReady: () => {},
        send,
      });
    };
    const results = await Promise.allSettled([run("tab-a"), run("tab-b")]);
    expect(results.map(r => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
