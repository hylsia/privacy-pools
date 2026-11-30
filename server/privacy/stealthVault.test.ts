import { beforeAll, describe, expect, it, vi } from "vitest";
import { bytesToHex, hexToBytes } from "viem";
import {
  deriveStealthKeys,
  generateStealthDestination,
  stealthPaymentPacket,
} from "../../shared/privacy/stealth";
import {
  createStealthSession,
  openStealthSession,
  parseStealthBackup,
  persistStealthState,
  reserveStealthSpend,
  sealStealthSession,
  STEALTH_STORAGE_KEY,
  type StealthSession,
  type StealthVaultState,
} from "../../shared/privacy/stealthVault";

const password = "a private stealth password 2026";
let session: StealthSession, raw: string;
beforeAll(async () => {
  session = await createStealthSession(password, 12345n);
  raw = JSON.stringify(await sealStealthSession(session));
});
const memory = (initial: string | null) => {
  let value = initial;
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_key: string, text: string) => {
      value = text;
    }),
  };
};
describe("independent encrypted stealth vault and durable transfer journal", () => {
  it("recovers the same keys from an authenticated encrypted backup without plaintext key storage", async () => {
    const receiver = deriveStealthKeys(hexToBytes(session.state.seed));
    const state = {
      ...session.state,
      backupVerified: true,
      payments: [
        stealthPaymentPacket(generateStealthDestination(receiver.metaAddress)),
      ],
    };
    const envelope = await sealStealthSession(session, state),
      encoded = JSON.stringify(envelope);
    for (const secret of [
      session.state.seed,
      receiver.spending,
      receiver.viewing,
      receiver.metaAddress,
      state.payments[0].address,
    ])
      expect(encoded).not.toContain(secret);
    expect((await openStealthSession(encoded, password)).state).toEqual(state);
    expect(session.key.extractable).toBe(false);
    expect((await sealStealthSession(session)).cipher.iv).not.toBe(
      envelope.cipher.iv
    );
  });
  it("rejects incorrect passwords, tampering, weak KDF settings, duplicate fields and pool-note backups", async () => {
    await expect(
      openStealthSession(raw, "this is the wrong password")
    ).rejects.toThrow("Wrong stealth");
    const envelope = JSON.parse(raw);
    await expect(
      openStealthSession(
        JSON.stringify({ ...envelope, fingerprint: "0x" + "00".repeat(32) }),
        password
      )
    ).rejects.toThrow();
    const ciphertext = Uint8Array.from(atob(envelope.ciphertext), c =>
      c.charCodeAt(0)
    );
    ciphertext[10] ^= 1;
    await expect(
      openStealthSession(
        JSON.stringify({
          ...envelope,
          ciphertext: btoa(String.fromCharCode(...ciphertext)),
        }),
        password
      )
    ).rejects.toThrow();
    expect(() =>
      parseStealthBackup(
        JSON.stringify({ ...envelope, kdf: { ...envelope.kdf, iterations: 1 } })
      )
    ).toThrow();
    expect(() =>
      parseStealthBackup(
        '{"format":"hylsia-stealth-backup","format":"vault-backup"}'
      )
    ).toThrow();
    expect(() =>
      parseStealthBackup('{"format":"hylsia-vault","version":2}')
    ).toThrow();
    expect(() => parseStealthBackup(" ".repeat(65_537))).toThrow();
    await expect(createStealthSession("short", 1n)).rejects.toThrow();
  });
  it("refuses inconsistent checkpoints, changed seeds and oversized backups", async () => {
    await expect(
      sealStealthSession(session, {
        ...session.state,
        seed: bytesToHex(new Uint8Array(32)),
      })
    ).rejects.toThrow();
    await expect(
      sealStealthSession(session, {
        ...session.state,
        cursor: "12000",
        cursorHash: "0x" + "11".repeat(32),
      })
    ).rejects.toThrow();
    await expect(
      sealStealthSession(session, { ...session.state, cursor: "12345" })
    ).rejects.toThrow();
    const receiver = deriveStealthKeys(hexToBytes(session.state.seed)),
      payment = stealthPaymentPacket(
        generateStealthDestination(receiver.metaAddress)
      );
    await expect(
      sealStealthSession(session, {
        ...session.state,
        payments: Array(500).fill(payment),
      })
    ).rejects.toThrow("full");
  });
  it("writes and verifies ciphertext atomically, rejecting stale tabs, lock changes and failed storage", async () => {
    const storage = memory(null);
    const saved = await persistStealthState({
      storage,
      expected: null,
      session,
      state: session.state,
    });
    expect(storage.setItem).toHaveBeenCalledWith(STEALTH_STORAGE_KEY, saved);
    await expect(
      persistStealthState({
        storage,
        expected: null,
        session,
        state: session.state,
      })
    ).rejects.toThrow("another tab");
    const assertCurrent = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementation(() => {
        throw new Error("locked");
      });
    await expect(
      persistStealthState({
        storage,
        expected: saved,
        session,
        state: session.state,
        assertCurrent,
      })
    ).rejects.toThrow("locked");
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    const changed = {
      getItem: vi
        .fn()
        .mockReturnValueOnce(saved)
        .mockReturnValue("foreign tab"),
      setItem: vi.fn(),
    };
    await expect(
      persistStealthState({
        storage: changed,
        expected: saved,
        session,
        state: session.state,
      })
    ).rejects.toThrow("another tab");
    expect(changed.setItem).not.toHaveBeenCalled();
    const failed = {
      getItem: () => saved,
      setItem: () => {
        throw new Error("quota");
      },
    };
    await expect(
      persistStealthState({
        storage: failed,
        expected: saved,
        session,
        state: session.state,
      })
    ).rejects.toThrow("quota");
  });
  it("never prunes an unresolved transfer or reserves a second transfer from its source", () => {
    const spend = (i: number): StealthVaultState["spends"][number] => ({
      address: "0x" + i.toString(16).padStart(40, "0"),
      txHash: "0x" + i.toString(16).padStart(64, "0"),
      nonce: 0,
      to: "0x" + "ef".repeat(20),
      amount: "1000000",
      signedTransaction: "0x0201",
      createdAt: i,
      status: "pending",
    });
    const state = {
      ...session.state,
      spends: Array.from({ length: 100 }, (_, i) => spend(i + 1)),
    };
    expect(() => reserveStealthSpend(state, spend(1))).toThrow(
      "already pending"
    );
    expect(() => reserveStealthSpend(state, spend(101))).toThrow("unresolved");
    state.spends[30] = { ...state.spends[30], status: "confirmed" };
    const next = reserveStealthSpend(state, spend(101));
    expect(next.spends).toHaveLength(100);
    expect(next.spends.filter(item => item.status === "pending")).toHaveLength(
      100
    );
    expect(
      next.spends.find(item => item.txHash === spend(1).txHash)
    ).toBeDefined();
  });
});
