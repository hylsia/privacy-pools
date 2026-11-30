/** Independent encrypted stealth backup. Pool-note backups are never accepted or relabelled. */
import { bytesToHex, hexToBytes, keccak256, toBytes, type Hex } from "viem";
import { z } from "zod";
import {
  deriveStealthKeys,
  parseStealthPaymentPacket,
  type StealthPaymentPacket,
} from "./stealth";
import { parseOriginJSON } from "./originCertificate";
import {
  DEFAULT_STEALTH_SCOPE,
  stealthScope,
  stealthScopeForPayment,
  type StealthScopeId,
} from "./stealthScopes";

export const STEALTH_STORAGE_KEY = "hylsia.stealth.v1.vault";
export const stealthStorageKey = (
  scope: StealthScopeId = DEFAULT_STEALTH_SCOPE
) =>
  scope === DEFAULT_STEALTH_SCOPE
    ? STEALTH_STORAGE_KEY
    : `${STEALTH_STORAGE_KEY}:${stealthScope(scope).id}`;
const ITERATIONS = 600_000;
const MAX_BYTES = 1_048_576;
const uint = z.string().regex(/^(0|[1-9]\d{0,15})$/);
const hash = z.string().regex(/^0x[0-9a-f]{64}$/);
const pendingSchema = z
  .object({
    address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    txHash: hash,
    nonce: z.number().int().nonnegative(),
    to: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    amount: z
      .string()
      .regex(/^[1-9]\d{0,77}$/)
      .refine(value => BigInt(value) < 2n ** 256n, "Invalid USDC amount"),
    signedTransaction: z
      .string()
      .min(4)
      .max(2048)
      .regex(/^0x[0-9a-f]+$/),
    createdAt: z.number().int().nonnegative(),
    status: z.enum(["pending", "confirmed", "reverted"]),
  })
  .strict();
const stateSchema = z
  .object({
    seed: z.string().regex(/^0x[0-9a-f]{64}$/),
    createdAt: z.string().datetime(),
    scanFromBlock: uint,
    cursor: uint.nullable(),
    cursorHash: hash.nullable(),
    backupVerified: z.boolean(),
    payments: z.array(z.unknown()).max(500),
    spends: z.array(pendingSchema).max(100),
  })
  .strict();
export interface StealthVaultState extends Omit<
  z.infer<typeof stateSchema>,
  "seed" | "payments"
> {
  seed: Hex;
  payments: StealthPaymentPacket[];
}
/** Called inside the exclusive encrypted-state update before any broadcast. Never prune unresolved transfers. */
export function reserveStealthSpend(
  state: StealthVaultState,
  spend: StealthVaultState["spends"][number]
): StealthVaultState {
  if (
    state.spends.some(
      item =>
        item.status === "pending" &&
        item.address.toLowerCase() === spend.address.toLowerCase()
    )
  )
    throw new Error("A transfer is already pending from this address");
  let retained = state.spends;
  if (retained.length >= 100) {
    const settled = retained.findIndex(item => item.status !== "pending");
    if (settled < 0)
      throw new Error(
        "Transfer history is full of unresolved transactions. Reconcile them before sending again"
      );
    retained = retained.filter((_, index) => index !== settled);
  }
  return { ...state, spends: [...retained, pendingSchema.parse(spend)] };
}
const envelopeV1 = z
  .object({
    format: z.literal("hylsia-stealth-backup"),
    version: z.literal(1),
    fingerprint: z.string().regex(/^0x[0-9a-f]{64}$/),
    kdf: z
      .object({
        name: z.literal("PBKDF2-SHA256"),
        iterations: z.literal(ITERATIONS),
        salt: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
      })
      .strict(),
    cipher: z
      .object({
        name: z.literal("AES-256-GCM"),
        iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
      })
      .strict(),
    ciphertext: z
      .string()
      .min(24)
      .max(MAX_BYTES)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })
  .strict();
const envelopeSchema = z.discriminatedUnion("version", [
  envelopeV1,
  envelopeV1
    .extend({ version: z.literal(2), scope: z.literal("robinhood-usdg") })
    .strict(),
]);
export type StealthBackup = z.infer<typeof envelopeSchema>;
export interface StealthSession {
  scope: StealthScopeId;
  key: CryptoKey;
  salt: string;
  fingerprint: string;
  state: StealthVaultState;
}
const b64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));
const unb64 = (value: string) =>
  Uint8Array.from(atob(value), c => c.charCodeAt(0));
const fingerprint = (seed: Hex) =>
  keccak256(toBytes(deriveStealthKeys(hexToBytes(seed)).metaAddress));
const aad = (fingerprint: string, scope: StealthScopeId) =>
  new TextEncoder().encode(
    scope === DEFAULT_STEALTH_SCOPE
      ? `hylsia-stealth-backup:1:${fingerprint}`
      : `hylsia-stealth-backup:2:${scope}:${fingerprint}`
  );
function parseState(value: unknown, scope: StealthScopeId): StealthVaultState {
  const state = stateSchema.parse(value);
  const payments = state.payments.map(parseStealthPaymentPacket);
  if (
    payments.some(
      packet =>
        stealthScopeForPayment(packet.chainId, packet.token).id !== scope
    )
  )
    throw new Error(
      "Stealth backup contains a payment from another network or asset"
    );
  if (
    state.cursor !== null &&
    BigInt(state.cursor) < BigInt(state.scanFromBlock)
  )
    throw new Error("Invalid scan cursor");
  if ((state.cursor === null) !== (state.cursorHash === null))
    throw new Error("Scan checkpoint requires both block and hash");
  return { ...state, seed: state.seed as Hex, payments };
}
async function keyFor(password: string, salt: string): Promise<CryptoKey> {
  if (password.length < 12 || password.length > 1024)
    throw new Error("Use a stealth password of at least 12 characters");
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: unb64(salt) as BufferSource,
      iterations: ITERATIONS,
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
export function parseStealthBackup(text: string): StealthBackup {
  if (text.length > MAX_BYTES) throw new Error("Stealth backup exceeds 1 MiB");
  // Bound duplicate-key parsing without the certificate parser's smaller file limit.
  if (text.length > 65_536)
    throw new Error("Stealth backup exceeds the supported 64 KiB import limit");
  return envelopeSchema.parse(parseOriginJSON(text));
}
export async function createStealthSession(
  password: string,
  scanFromBlock: bigint,
  scope: StealthScopeId = DEFAULT_STEALTH_SCOPE
): Promise<StealthSession> {
  if (scanFromBlock < 0n) throw new Error("Invalid scan start block");
  const seed = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  return {
    scope: stealthScope(scope).id,
    key: await keyFor(password, salt),
    salt,
    fingerprint: fingerprint(seed),
    state: {
      seed,
      createdAt: new Date().toISOString(),
      scanFromBlock: scanFromBlock.toString(),
      cursor: null,
      cursorHash: null,
      backupVerified: false,
      payments: [],
      spends: [],
    },
  };
}
export async function sealStealthSession(
  session: StealthSession,
  state = session.state
): Promise<StealthBackup> {
  const checked = parseState(state, session.scope);
  if (fingerprint(checked.seed) !== session.fingerprint)
    throw new Error("Stealth profile changed");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(checked));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: iv as BufferSource,
        additionalData: aad(session.fingerprint, session.scope) as BufferSource,
      },
      session.key,
      plaintext
    )
  );
  // Avoid spreading large typed arrays into function arguments.
  let binary = "";
  for (const byte of ciphertext) binary += String.fromCharCode(byte);
  const envelope: StealthBackup = {
    format: "hylsia-stealth-backup",
    ...(session.scope === DEFAULT_STEALTH_SCOPE
      ? { version: 1 as const }
      : { version: 2 as const, scope: "robinhood-usdg" as const }),
    fingerprint: session.fingerprint,
    kdf: { name: "PBKDF2-SHA256", iterations: ITERATIONS, salt: session.salt },
    cipher: { name: "AES-256-GCM", iv: b64(iv) },
    ciphertext: btoa(binary),
  };
  if (JSON.stringify(envelope).length > 65_536)
    throw new Error(
      "Stealth backup is full; retain your current backup before starting another profile"
    );
  return envelope;
}
export async function openStealthSession(
  text: string,
  password: string,
  expectedScope?: StealthScopeId
): Promise<StealthSession> {
  const backup = parseStealthBackup(text);
  const scope = backup.version === 1 ? DEFAULT_STEALTH_SCOPE : backup.scope;
  if (expectedScope && scope !== expectedScope)
    throw new Error(
      "This stealth backup belongs to another network or asset. Select its matching network first"
    );
  const key = await keyFor(password, backup.kdf.salt);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: unb64(backup.cipher.iv) as BufferSource,
        additionalData: aad(backup.fingerprint, scope) as BufferSource,
      },
      key,
      unb64(backup.ciphertext) as BufferSource
    );
  } catch {
    throw new Error("Wrong stealth password or damaged backup");
  }
  const state = parseState(
    parseOriginJSON(new TextDecoder().decode(plaintext)),
    scope
  );
  if (fingerprint(state.seed) !== backup.fingerprint)
    throw new Error("Stealth backup fingerprint mismatch");
  return {
    key,
    salt: backup.kdf.salt,
    fingerprint: backup.fingerprint,
    state,
    scope,
  };
}

/** Optimistic checks complement Web Locks. Never overwrite a different tab/profile's encrypted state. */
export async function persistStealthState(options: {
  storage: Pick<Storage, "getItem" | "setItem">;
  expected: string | null;
  session: StealthSession;
  state: StealthVaultState;
  assertCurrent?: () => void;
}): Promise<string> {
  const storageKey = stealthStorageKey(options.session.scope);
  options.assertCurrent?.();
  if (options.storage.getItem(storageKey) !== options.expected)
    throw new Error(
      "Stealth vault changed in another tab. Lock and unlock it again."
    );
  const encoded = JSON.stringify(
    await sealStealthSession(options.session, options.state)
  );
  options.assertCurrent?.();
  if (options.storage.getItem(storageKey) !== options.expected)
    throw new Error("Stealth vault changed in another tab. Nothing was saved.");
  options.storage.setItem(storageKey, encoded);
  if (options.storage.getItem(storageKey) !== encoded)
    throw new Error("Could not verify stealth vault storage");
  return encoded;
}
