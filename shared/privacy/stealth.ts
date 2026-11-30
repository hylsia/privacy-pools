/** Hylsia's ERC-5564 scheme-1 implementation. All secret-key operations run locally. */
import { secp256k1 } from "@noble/curves/secp256k1";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import {
  bytesToHex,
  concatHex,
  getAddress,
  hexToBytes,
  isAddress,
  keccak256,
  padHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { publicKeyToAddress, privateKeyToAccount } from "viem/accounts";
import { z } from "zod";
import { parseOriginJSON } from "./originCertificate";
import {
  DEFAULT_STEALTH_SCOPE,
  stealthScope,
  stealthScopeForPayment,
  type StealthScopeId,
} from "./stealthScopes";

export const STEALTH_PATH = "/pools/stealth";
export const STEALTH_CHAIN_ID = 1;
export const STEALTH_USDC =
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as const;
export const STEALTH_ANNOUNCER =
  "0x55649E01B5Df198D18D95b5cc5051630cfD45564" as const;
export const STEALTH_ANNOUNCER_HASH =
  "0x80ed491c57edc6d92b5a85cc7db2dfeb40bbab52476b5b09b9b21c5c907b77c4" as Hex;
export const STEALTH_SCHEME = 1n;
const ORDER = secp256k1.CURVE.n;
const utf8 = (value: string) => new TextEncoder().encode(value);
const scalarHex = (n: bigint) => toHex(n, { size: 32 });

function point(publicKey: Hex) {
  if (!/^0x(?:02|03)[0-9a-fA-F]{64}$/.test(publicKey))
    throw new Error("Expected a compressed secp256k1 public key");
  const p = secp256k1.ProjectivePoint.fromHex(publicKey.slice(2));
  p.assertValidity();
  return p;
}
function privateKey(value: Hex) {
  if (
    !/^0x[0-9a-fA-F]{64}$/.test(value) ||
    !secp256k1.utils.isValidPrivateKey(hexToBytes(value))
  )
    throw new Error("Invalid stealth private key");
  return hexToBytes(value);
}
function secretHash(secret: Hex, publicKey: Hex): Hex {
  point(publicKey);
  // Explicit compressed SEC1 encoding. This matches ERC-5564 scheme 1 / ScopeLift's SDK.
  return keccak256(
    secp256k1.getSharedSecret(privateKey(secret), hexToBytes(publicKey), true)
  );
}

export interface StealthKeys {
  spending: Hex;
  viewing: Hex;
  metaAddress: string;
}
export function deriveStealthKeys(seed: Uint8Array): StealthKeys {
  if (seed.length !== 32) throw new Error("Stealth seed must contain 32 bytes");
  const derive = (role: string): Hex => {
    for (let counter = 0; counter < 256; counter++) {
      const bytes = hkdf(
        sha256,
        seed,
        utf8("hylsia-stealth:v1"),
        utf8(`${role}:${counter}`),
        32
      );
      if (secp256k1.utils.isValidPrivateKey(bytes)) return bytesToHex(bytes);
    }
    throw new Error("Could not derive a stealth key");
  };
  const spending = derive("spending"),
    viewing = derive("viewing");
  return {
    spending,
    viewing,
    metaAddress: metaAddressFromKeys(spending, viewing),
  };
}
export function metaAddressFromKeys(spending: Hex, viewing: Hex): string {
  return `st:eth:${concatHex([bytesToHex(secp256k1.getPublicKey(privateKey(spending), true)), bytesToHex(secp256k1.getPublicKey(privateKey(viewing), true))])}`;
}
export function parseStealthMetaAddress(value: string): {
  spending: Hex;
  viewing: Hex;
  canonical: string;
} {
  const match = /^st:eth:(0x[0-9a-fA-F]{132})$/.exec(value.trim());
  if (!match)
    throw new Error(
      "Enter an Ethereum stealth meta-address with separate spending and viewing public keys"
    );
  const spending = `0x${match[1].slice(2, 68)}` as Hex,
    viewing = `0x${match[1].slice(68)}` as Hex;
  point(spending);
  point(viewing);
  return { spending, viewing, canonical: `st:eth:${match[1].toLowerCase()}` };
}
export function stealthMetaAddressFromInput(
  input: string,
  expectedScope?: StealthScopeId
): string {
  if (input.trim().startsWith("st:"))
    return parseStealthMetaAddress(input).canonical;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error(
      "Enter a Hylsia receive link or an Ethereum stealth meta-address"
    );
  }
  if (
    !/^https?:$/.test(url.protocol) ||
    url.pathname !== STEALTH_PATH ||
    url.username ||
    url.password
  )
    throw new Error("Unsupported receive link");
  const parameters = new URLSearchParams(url.hash.slice(1));
  const query = new URLSearchParams(url.search);
  if (
    [...query.keys()].some(key => key !== "stealthScope") ||
    query.getAll("stealthScope").length > 1
  )
    throw new Error("Unsupported receive-link query");
  const scopeValues = [
    ...parameters.getAll("scope"),
    ...query.getAll("stealthScope"),
  ];
  if (scopeValues.length > 1) throw new Error("Ambiguous receive-link scope");
  const scope = stealthScope(scopeValues[0] ?? DEFAULT_STEALTH_SCOPE);
  if (expectedScope && scope.id !== expectedScope)
    throw new Error("The receive link belongs to another network or asset");
  if (
    [...parameters.keys()].some(key => !["receive", "scope"].includes(key)) ||
    parameters.getAll("receive").length !== 1
  )
    throw new Error("Invalid or ambiguous receive link");
  return parseStealthMetaAddress(parameters.get("receive")!).canonical;
}
export function stealthReceiveLink(
  origin: string,
  metaAddress: string,
  scope: StealthScopeId = DEFAULT_STEALTH_SCOPE
): string {
  const base = new URL(origin);
  if (!/^https?:$/.test(base.protocol) || base.username || base.password)
    throw new Error("Invalid application origin");
  const url = new URL(STEALTH_PATH, base.origin);
  if (scope !== DEFAULT_STEALTH_SCOPE)
    url.searchParams.set("stealthScope", stealthScope(scope).id);
  url.hash = new URLSearchParams({
    receive: parseStealthMetaAddress(metaAddress).canonical,
  }).toString();
  return url.href;
}

export interface StealthDestination {
  address: Address;
  ephemeralPublicKey: Hex;
  viewTag: Hex;
}
export function generateStealthDestination(
  metaAddress: string,
  ephemeralSecret?: Hex
): StealthDestination {
  const recipient = parseStealthMetaAddress(metaAddress);
  const ephemeral =
    ephemeralSecret ?? bytesToHex(secp256k1.utils.randomPrivateKey());
  const hash = secretHash(ephemeral, recipient.viewing);
  const tweak = BigInt(hash) % ORDER;
  if (tweak === 0n)
    throw new Error("Invalid ephemeral key; generate another address");
  const publicKey = point(recipient.spending).add(
    secp256k1.ProjectivePoint.BASE.multiply(tweak)
  );
  publicKey.assertValidity();
  return {
    address: publicKeyToAddress(bytesToHex(publicKey.toRawBytes(false))),
    ephemeralPublicKey: bytesToHex(
      secp256k1.getPublicKey(privateKey(ephemeral), true)
    ),
    viewTag: `0x${hash.slice(2, 4)}`,
  };
}
/** View-tag filtering is advisory; the full derived address must always match. */
export function matchesStealthDestination(
  keys: StealthKeys,
  destination: StealthDestination
): boolean {
  try {
    const hash = secretHash(keys.viewing, destination.ephemeralPublicKey);
    if (`0x${hash.slice(2, 4)}` !== destination.viewTag.toLowerCase())
      return false;
    const tweak = BigInt(hash) % ORDER;
    if (tweak === 0n) return false;
    const spending = parseStealthMetaAddress(keys.metaAddress).spending;
    const expected = publicKeyToAddress(
      bytesToHex(
        point(spending)
          .add(secp256k1.ProjectivePoint.BASE.multiply(tweak))
          .toRawBytes(false)
      )
    );
    return expected.toLowerCase() === destination.address.toLowerCase();
  } catch {
    return false;
  }
}
export function computeStealthPrivateKey(
  keys: StealthKeys,
  destination: StealthDestination
): Hex {
  if (!matchesStealthDestination(keys, destination))
    throw new Error(
      "This payment does not belong to the unlocked stealth profile"
    );
  const scalar =
    (BigInt(keys.spending) +
      BigInt(secretHash(keys.viewing, destination.ephemeralPublicKey))) %
    ORDER;
  if (!scalar) throw new Error("Invalid stealth spending key");
  const result = scalarHex(scalar);
  if (
    privateKeyToAccount(result).address.toLowerCase() !==
    destination.address.toLowerCase()
  )
    throw new Error("Stealth key/address mismatch");
  return result;
}

const hex32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform(value => value.toLowerCase() as Hex);
const address = z
  .string()
  .refine(
    value => isAddress(value) && BigInt(value) !== 0n,
    "Invalid payment address"
  )
  .transform(value => getAddress(value));
const packetSchema = z
  .object({
    format: z.literal("hylsia-stealth-payment"),
    version: z.union([z.literal(1), z.literal(2)]),
    chainId: z.union([z.literal(1), z.literal(4663)]),
    token: address,
    schemeId: z.literal(1),
    address,
    ephemeralPublicKey: z
      .string()
      .regex(/^0x(?:02|03)[0-9a-fA-F]{64}$/)
      .refine(value => {
        try {
          point(value as Hex);
          return true;
        } catch {
          return false;
        }
      })
      .transform(value => value.toLowerCase() as Hex),
    viewTag: z
      .string()
      .regex(/^0x[0-9a-fA-F]{2}$/)
      .transform(value => value.toLowerCase() as Hex),
    paymentTxHash: hex32.optional(),
  })
  .strict()
  .superRefine((packet, ctx) => {
    try {
      const scope = stealthScopeForPayment(packet.chainId, packet.token);
      if (packet.version === 1 && scope.id !== DEFAULT_STEALTH_SCOPE)
        throw new Error();
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Unsupported stealth packet chain/token/version",
      });
    }
  });
export type StealthPaymentPacket = z.infer<typeof packetSchema>;
export function stealthPaymentPacket(
  destination: StealthDestination,
  paymentTxHash?: Hex,
  scopeId: StealthScopeId = DEFAULT_STEALTH_SCOPE
): StealthPaymentPacket {
  const scope = stealthScope(scopeId);
  return packetSchema.parse({
    format: "hylsia-stealth-payment",
    version: scopeId === DEFAULT_STEALTH_SCOPE ? 1 : 2,
    chainId: scope.chainId,
    token: scope.token,
    schemeId: 1,
    address: destination.address,
    ephemeralPublicKey: destination.ephemeralPublicKey,
    viewTag: destination.viewTag,
    ...(paymentTxHash ? { paymentTxHash } : {}),
  });
}
export function parseStealthPaymentPacket(
  value: unknown
): StealthPaymentPacket {
  if (typeof value === "string" && value.length > 4096)
    throw new Error("Payment recovery file exceeds 4 KiB");
  return packetSchema.parse(
    typeof value === "string" ? parseOriginJSON(value) : value
  );
}
/** Standard token metadata, followed by an optional public tx hash for a separately announced payment. */
export function encodeStealthMetadata(
  packet: StealthPaymentPacket,
  amount: bigint
): Hex {
  if (amount <= 0n || amount >= 2n ** 256n)
    throw new Error("Invalid announced amount");
  return concatHex([
    packet.viewTag,
    "0xa9059cbb",
    parseStealthPaymentPacket(packet).token,
    padHex(toHex(amount), { size: 32 }),
    ...(packet.paymentTxHash ? [packet.paymentTxHash] : []),
  ]);
}
export function decodeStealthMetadata(
  metadata: Hex,
  scopeId: StealthScopeId = DEFAULT_STEALTH_SCOPE
): { viewTag: Hex; amount: bigint; paymentTxHash?: Hex } | null {
  if (
    !/^0x[0-9a-fA-F]+$/.test(metadata) ||
    ![116, 180].includes(metadata.length)
  )
    return null;
  if (
    metadata.slice(4, 12).toLowerCase() !== "a9059cbb" ||
    `0x${metadata.slice(12, 52)}`.toLowerCase() !==
      stealthScope(scopeId).token.toLowerCase()
  )
    return null;
  const amount = BigInt(`0x${metadata.slice(52, 116)}`);
  if (amount <= 0n) return null;
  return {
    viewTag: metadata.slice(0, 4).toLowerCase() as Hex,
    amount,
    ...(metadata.length === 180
      ? { paymentTxHash: `0x${metadata.slice(116)}`.toLowerCase() as Hex }
      : {}),
  };
}
