import { z } from "zod";
import type { MoneroNetwork, MoneroReview } from "./monero";

export const MONERO_BROWSER_FORMAT = "hylsia-monero-browser-backup";
export const MONERO_BROWSER_MAX_BYTES = 64 * 1024 * 1024;
export const MONERO_BROWSER_ITERATIONS = 600_000;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const atomic = z
  .string()
  .regex(/^(0|[1-9]\d{0,19})$/)
  .refine(value => BigInt(value) < 2n ** 64n);
const address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{95}$/);
const base64 = z
  .string()
  .max(MONERO_BROWSER_MAX_BYTES)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
export const browserOutboxSchema = z
  .object({
    id: hash,
    network: z.enum(["mainnet", "stagenet", "testnet"]),
    walletAddress: address,
    address,
    amount: atomic,
    fee: atomic,
    txHash: hash,
    createdAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().nonnegative(),
    status: z.enum([
      "review",
      "unknown",
      "submitted",
      "confirmed",
      "invalidated",
    ]),
    metadata: z
      .string()
      .max(2_097_152)
      .regex(/^(?:[a-f0-9]{2})+$/),
    inputKeyImages: z.array(hash).max(1024),
  })
  .strict();
export type BrowserOutbox = z.infer<typeof browserOutboxSchema>;
export type BrowserReview = Omit<BrowserOutbox, "metadata" | "inputKeyImages">;
export const browserWalletStateSchema = z
  .object({
    address,
    network: z.enum(["mainnet", "stagenet", "testnet"]),
    createdAt: z.string().datetime(),
    restoreHeight: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    keys: base64.min(4),
    cache: base64,
    backupVerified: z.boolean(),
    outbox: browserOutboxSchema.nullable(),
  })
  .strict();
export type BrowserWalletState = z.infer<typeof browserWalletStateSchema>;
export const browserBackupSchema = z
  .object({
    format: z.literal(MONERO_BROWSER_FORMAT),
    version: z.literal(1),
    id: hash,
    network: z.enum(["mainnet", "stagenet", "testnet"]),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    createdAt: z.string().datetime(),
    kdf: z
      .object({
        name: z.literal("PBKDF2-SHA256"),
        iterations: z.literal(MONERO_BROWSER_ITERATIONS),
        salt: base64.length(24),
      })
      .strict(),
    cipher: z
      .object({ name: z.literal("AES-256-GCM"), iv: base64.length(16) })
      .strict(),
    ciphertext: base64.min(24),
  })
  .strict();
export type BrowserBackup = z.infer<typeof browserBackupSchema>;
export interface BrowserWalletSession {
  key: CryptoKey;
  salt: string;
  envelope: BrowserBackup;
  state: BrowserWalletState;
}
export function encodeBytes(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 16384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(text);
}
export function decodeBytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}
export async function browserWalletId(
  network: MoneroNetwork,
  address: string
): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`hylsia-monero-browser:1:${network}:${address}`)
    )
  );
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
const aad = (
  envelope: Pick<BrowserBackup, "id" | "network" | "revision" | "createdAt">
) =>
  new TextEncoder().encode(
    `${MONERO_BROWSER_FORMAT}:1:${envelope.id}:${envelope.network}:${envelope.revision}:${envelope.createdAt}`
  );
async function passwordKey(password: string, salt: string): Promise<CryptoKey> {
  if (password.length < 12 || password.length > 1024)
    throw new Error("Use a wallet password of 12 to 1024 characters");
  const raw = await crypto.subtle.importKey(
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
      iterations: MONERO_BROWSER_ITERATIONS,
      salt: decodeBytes(salt) as BufferSource,
    },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
export function parseBrowserBackup(text: string): BrowserBackup {
  if (new TextEncoder().encode(text).length > MONERO_BROWSER_MAX_BYTES)
    throw new Error("Monero backup exceeds 64 MiB");
  return browserBackupSchema.parse(
    JSON.parse(text, (key, value) => {
      if (["__proto__", "constructor", "prototype"].includes(key))
        throw new Error("Invalid backup field");
      return value;
    })
  );
}
export async function sealBrowserWallet(
  session: BrowserWalletSession,
  state: BrowserWalletState,
  revision: number
): Promise<BrowserBackup> {
  browserWalletStateSchema.parse(state);
  if (
    (await browserWalletId(state.network, state.address)) !==
    session.envelope.id
  )
    throw new Error("Wallet identity changed");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  if (bytes.length > 40 * 1024 * 1024)
    throw new Error(
      "Wallet cache is too large; export its current backup and retain it"
    );
  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
      additionalData: aad({ ...session.envelope, revision }) as BufferSource,
    },
    session.key,
    bytes
  );
  return browserBackupSchema.parse({
    ...session.envelope,
    revision,
    cipher: { name: "AES-256-GCM", iv: encodeBytes(iv) },
    ciphertext: encodeBytes(new Uint8Array(encrypted)),
  });
}
export async function newBrowserWalletSession(
  password: string,
  state: BrowserWalletState
): Promise<BrowserWalletSession> {
  const salt = encodeBytes(crypto.getRandomValues(new Uint8Array(16))),
    key = await passwordKey(password, salt);
  const envelope = {
    format: MONERO_BROWSER_FORMAT,
    version: 1,
    id: await browserWalletId(state.network, state.address),
    network: state.network,
    revision: 0,
    createdAt: state.createdAt,
    kdf: { name: "PBKDF2-SHA256", iterations: MONERO_BROWSER_ITERATIONS, salt },
    cipher: { name: "AES-256-GCM", iv: "" },
    ciphertext: "",
  } as BrowserBackup;
  const session = { key, salt, envelope, state };
  session.envelope = await sealBrowserWallet(session, state, 0);
  return session;
}
export async function openBrowserWalletSession(
  text: string,
  password: string
): Promise<BrowserWalletSession> {
  const envelope = parseBrowserBackup(text),
    key = await passwordKey(password, envelope.kdf.salt);
  let bytes: ArrayBuffer;
  try {
    bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decodeBytes(envelope.cipher.iv) as BufferSource,
        additionalData: aad(envelope) as BufferSource,
      },
      key,
      decodeBytes(envelope.ciphertext) as BufferSource
    );
  } catch {
    throw new Error("Incorrect Monero password or damaged backup");
  }
  const state = browserWalletStateSchema.parse(
    JSON.parse(new TextDecoder().decode(bytes))
  );
  if (
    state.network !== envelope.network ||
    (await browserWalletId(state.network, state.address)) !== envelope.id
  )
    throw new Error("Monero backup identity mismatch");
  if (
    state.outbox &&
    (state.outbox.walletAddress !== state.address ||
      state.outbox.network !== state.network)
  )
    throw new Error("Monero outbox belongs to another wallet");
  return { key, salt: envelope.kdf.salt, state, envelope };
}
export function visibleBrowserReview(
  outbox: BrowserOutbox | null
): BrowserReview | null {
  if (!outbox) return null;
  const { metadata: _metadata, inputKeyImages: _images, ...review } = outbox;
  return review;
}
export function unresolvedBrowserOutbox(outbox: BrowserOutbox | null): boolean {
  return !!outbox && !["confirmed", "invalidated"].includes(outbox.status);
}
