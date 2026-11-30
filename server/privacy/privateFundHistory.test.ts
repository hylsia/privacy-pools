import { describe, expect, it } from "vitest";
import type { Address, Hex } from "viem";
import {
  fundingMetadata,
  parseFundingMetadata,
  assertFundingMetadata,
  readFundingTransfer,
} from "../../client/src/privacy/privateFundHistory";
import {
  fundingFingerprint,
  matchingFundingActivity,
  POLYMARKET_COLLATERAL,
  type FundingIntent,
  type FundingPlan,
} from "../../client/src/privacy/privateFund";
import {
  deriveActivityKey,
  loadActivityLog,
  writeActivityLog,
} from "../../client/src/privacy/activityStore";
import { DEVICE_KEYS } from "../../client/src/privacy/config";
import type { StorageLike } from "../../client/src/privacy/migrate";

const pool = "0x1111111111111111111111111111111111111111" as Address;
const wallet = "0x2222222222222222222222222222222222222222" as Address;
const recipient = "0x3333333333333333333333333333333333333333" as Address;
const token = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as Address;
const txHash = `0x${"ab".repeat(32)}` as Hex;
const intent: FundingIntent = {
  chainId: 1,
  pool,
  poolKey: `1:${pool}`,
  token,
  decimals: 6,
  noteKey: "888888888888888888888888888",
  amountWei: 10_000_000n,
  feeWei: 1_000_000n,
  via: "relayer",
  wallet,
};
const plan: FundingPlan = {
  intent,
  fingerprint: fundingFingerprint(intent),
  recipient,
  createdAt: 1000,
  expiresAt: 301000,
  quote: {
    quoteId: "quote-id",
    estInputUsd: 9,
    estOutputUsd: 8.9,
    estToTokenBaseUnit: "8900000",
    estCheckoutTimeMs: 45000,
  },
};
const record = fundingMetadata(plan);
const context = {
  chainId: 1,
  pool,
  recipient,
  amountWei: intent.amountWei,
  feeWei: intent.feeWei,
  via: "relayer" as const,
};
const entry = {
  ...context,
  id: "funding-1",
  kind: "withdraw",
  status: "confirmed",
  txHash,
  createdAt: 1500,
  updatedAt: 1600,
  funding: record,
};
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

describe("private funding history", () => {
  it("stores only the route receipt, omitting the note binding, witnesses and secrets", () => {
    expect(record.netAmountWei).toBe("9000000");
    expect(record.estimatedPusdWei).toBe("8900000");
    const json = JSON.stringify(record);
    expect(json).not.toContain(intent.noteKey);
    expect(json).not.toMatch(/seed|secret|proof|witness|noteKey|fingerprint/);
    expect(parseFundingMetadata({ ...record, noteKey: "extra" })).toEqual(
      record
    );
  });

  it("restores a submitted route without rebuilding a spendable plan", () => {
    expect(readFundingTransfer(entry)).toMatchObject({
      ...record,
      id: entry.id,
      txHash,
      status: "confirmed",
    });
    expect(readFundingTransfer({ ...entry, txHash: undefined })).toBeNull();
    expect(readFundingTransfer({ ...entry, feeWei: undefined })).toBeNull();
    expect(readFundingTransfer({ ...entry, funding: undefined })).toBeNull();
    expect(readFundingTransfer({ ...entry, kind: "deposit" })).toBeNull();
  });

  it("rejects metadata mismatched to the actual chain, pool, recipient, route or net amount", () => {
    for (const patch of [
      { chainId: 4663 },
      { pool: wallet },
      { recipient: wallet },
      { via: "self" },
      { feeWei: 0n },
      { amountWei: 1n },
    ]) {
      expect(readFundingTransfer({ ...entry, ...patch })).toBeNull();
    }
    expect(() =>
      assertFundingMetadata(record, { ...context, feeWei: 0n })
    ).toThrow(/do not match/);
    expect(() => assertFundingMetadata(record, context)).not.toThrow();
  });

  it("refuses malformed metadata and arbitrary status endpoints", () => {
    for (const patch of [
      { chainId: 31337 },
      { recipient: "https://attacker.example/status" },
      { netAmountWei: "1e9" },
      { decimals: 255 },
      { provider: "other" },
      { version: 2 },
    ]) {
      expect(parseFundingMetadata({ ...record, ...patch })).toBeUndefined();
      expect(
        readFundingTransfer({ ...entry, funding: { ...record, ...patch } })
      ).toBeNull();
    }
    expect(
      readFundingTransfer({ ...entry, txHash: "https://attacker.example" })
    ).toBeNull();
  });

  it("seals funding details in the existing vault log and restores them after a new unlock", async () => {
    const store = storage();
    const seed = new Uint8Array(32).fill(7);
    const session = {
      key: await deriveActivityKey(seed),
      fingerprint: "123456789",
    };
    expect(await writeActivityLog(store, session, [entry])).toBe(true);
    const raw = store.getItem(DEVICE_KEYS.activity)!;
    for (const privateValue of [
      wallet,
      recipient,
      pool,
      txHash,
      record.quoteId,
      record.netAmountWei,
    ])
      expect(raw).not.toContain(privateValue);
    const reopened = {
      key: await deriveActivityKey(seed),
      fingerprint: session.fingerprint,
    };
    const loaded = await loadActivityLog(store, reopened);
    expect(readFundingTransfer(loaded.entries[0])).toMatchObject({
      ...record,
      txHash,
    });
    const previous = store.getItem(DEVICE_KEYS.activity);
    expect(await writeActivityLog(store, reopened, [], () => false)).toBe(
      false
    );
    expect(store.getItem(DEVICE_KEYS.activity)).toBe(previous);
  });

  it("never opens this history with a different vault", async () => {
    const store = storage();
    const session = {
      key: await deriveActivityKey(new Uint8Array(32).fill(7)),
      fingerprint: "123456789",
    };
    await writeActivityLog(store, session, [entry]);
    const loaded = await loadActivityLog(store, {
      key: await deriveActivityKey(new Uint8Array(32).fill(8)),
      fingerprint: "987654321",
    });
    expect(loaded.entries).toEqual([]);
    expect(loaded.setAside).toBe(true);
  });

  it("matches bridge candidates from a restored route without treating destination hashes as source hashes", () => {
    const transfer = readFundingTransfer(entry)!;
    const row = {
      fromChainId: "1",
      fromTokenAddress: token,
      fromAmountBaseUnit: "9000000",
      toChainId: "137",
      toTokenAddress: POLYMARKET_COLLATERAL,
      status: "COMPLETED",
      createdTimeMs: 1600,
      txHash: `0x${"cd".repeat(32)}`,
    };
    expect(
      matchingFundingActivity(
        [row, { ...row, createdTimeMs: 100 }],
        transfer,
        transfer.createdAt
      )
    ).toEqual([row]);
  });
});
