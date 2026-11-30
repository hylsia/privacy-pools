/** Level-1 certificate format. Pure parsing/signature logic; no network, vault or storage. */
import {
  getAddress,
  isAddress,
  hashTypedData,
  keccak256,
  recoverTypedDataAddress,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { z } from "zod";
import deployment from "../../contracts/deployments/erc20/1-usdc.json";
import { SNARK_SCALAR_FIELD } from "./constants";

export const ORIGIN_POOL = deployment.pool.toLowerCase() as Address;
export const ORIGIN_ASSET = deployment.asset.toLowerCase() as Address;
export const ORIGIN_MAX_BYTES = 65_536;
export const ORIGIN_TTL_SECONDS = 900;
export const ORIGIN_CLAIM =
  "Historical association-set acceptance and recipient control for this challenge. This does not prove that funds are absolutely clean, identify the original depositor, or establish current screening status.";

export type OriginFailure = "failed" | "incomplete" | "unsupported";
export class OriginError extends Error {
  constructor(
    public readonly status: OriginFailure,
    message: string
  ) {
    super(message);
    this.name = "OriginError";
  }
}
export function originAssert(
  value: unknown,
  message: string,
  status: OriginFailure = "failed"
): asserts value {
  if (!value) throw new OriginError(status, message);
}

/** Check duplicate/prototype keys BEFORE JSON.parse can discard them. Bounded recursive JSON grammar. */
export function parseOriginJSON(text: string): unknown {
  originAssert(
    typeof text === "string" &&
      new TextEncoder().encode(text).length <= ORIGIN_MAX_BYTES,
    "File exceeds the 64 KiB limit."
  );
  let i = 0;
  const invalid = () => {
    throw new OriginError(
      "failed",
      "Invalid JSON, duplicate key, or forbidden object key."
    );
  };
  const ws = () => {
    while (/[\x20\t\n\r]/.test(text[i] ?? "\0")) i++;
  };
  const string = (): string => {
    const start = i++;
    while (i < text.length) {
      const c = text[i++];
      if (c === '"') {
        try {
          return JSON.parse(text.slice(start, i));
        } catch {
          return invalid();
        }
      }
      if (c === "\\") i++;
    }
    return invalid();
  };
  const value = (depth: number): void => {
    if (depth > 8) invalid();
    ws();
    const c = text[i];
    if (c === '"') {
      string();
      return;
    }
    if (c === "{") {
      i++;
      ws();
      const keys = new Set<string>();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        ws();
        if (text[i] !== '"') invalid();
        const key = string();
        if (
          keys.has(key) ||
          ["__proto__", "prototype", "constructor"].includes(key)
        )
          invalid();
        keys.add(key);
        ws();
        if (text[i++] !== ":") invalid();
        value(depth + 1);
        ws();
        const end = text[i++];
        if (end === "}") return;
        if (end !== ",") invalid();
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return;
      }
      for (;;) {
        value(depth + 1);
        ws();
        const end = text[i++];
        if (end === "]") return;
        if (end !== ",") invalid();
      }
    }
    const token =
      /^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/.exec(
        text.slice(i)
      );
    if (!token) invalid();
    i += token![0].length;
  };
  value(0);
  ws();
  if (i !== text.length) invalid();
  try {
    return JSON.parse(text);
  } catch {
    return invalid();
  }
}

const uint = (bits: number) =>
  z
    .string()
    .regex(/^(0|[1-9][0-9]*)$/)
    .max(78)
    .refine(
      s =>
        /^(0|[1-9][0-9]*)$/.test(s) &&
        s.length <= 78 &&
        BigInt(s) < 1n << BigInt(bits)
    );
const index = z.number().int().nonnegative().max(0xffffffff);
const address = z
  .string()
  .refine(v => isAddress(v, { strict: true }))
  .transform(v => getAddress(v).toLowerCase() as Address);
const hash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform(v => v.toLowerCase() as Hex);
const position = {
  transactionHash: hash,
  transactionIndex: index,
  logIndex: index,
  blockNumber: uint(256),
  blockHash: hash,
  blockTimestamp: uint(64),
};
export const originChallengeSchema = z
  .object({
    verifierId: z
      .string()
      .min(1)
      .max(256)
      .regex(/^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/),
    nonce: hash.refine(s => BigInt(s) !== 0n),
    issuedAt: uint(64),
    expiresAt: uint(64),
  })
  .strict();
const payloadSchema = z
  .object({
    chainId: z.literal(1),
    pool: address.refine(a => a === ORIGIN_POOL),
    protocol: z.literal("hylsia-pp-v2-erc20"),
    asset: address.refine(a => a === ORIGIN_ASSET),
    assetDecimals: z.literal(6),
    action: z.literal("private-withdrawal"),
    withdrawal: z
      .object({
        ...position,
        recipient: address.refine(a => BigInt(a) !== 0n),
        relayer: address,
        grossBaseUnits: uint(128).refine(s => BigInt(s) > 0n),
        feeBaseUnits: uint(128),
        deadline: uint(256),
      })
      .strict()
      .refine(w => BigInt(w.feeBaseUnits) <= BigInt(w.grossBaseUnits)),
    asp: z
      .object({
        root: uint(256).refine(
          s => BigInt(s) > 0n && BigInt(s) < SNARK_SCALAR_FIELD
        ),
        publication: z
          .object({
            ...position,
            publisher: address.refine(a => BigInt(a) !== 0n),
          })
          .strict(),
        record: z
          .object({
            encoding: z.literal("hylsia-asp-recipe"),
            policyVersion: z.literal(1),
            cid: z.string().max(16_384),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();
const envelope = {
  format: z.literal("hylsia-funds-origin"),
  version: z.literal(1),
  level: z.literal(1),
  payload: payloadSchema,
};
const attestation = {
  scheme: z.literal("eip712-v1"),
  recipient: address,
  challenge: originChallengeSchema,
};
const unsignedSchema = z
  .object({ ...envelope, attestation: z.object(attestation).strict() })
  .strict();
const certificateSchema = z
  .object({
    ...envelope,
    attestation: z
      .object({
        ...attestation,
        signature: z
          .string()
          .regex(/^0x[0-9a-fA-F]{130}$/)
          .transform(v => v.toLowerCase() as Hex),
      })
      .strict(),
  })
  .strict();
export type OriginPayload = z.infer<typeof payloadSchema>;
export type OriginChallenge = z.infer<typeof originChallengeSchema>;
export type OriginUnsignedCertificate = z.infer<typeof unsignedSchema>;
export type OriginCertificate = z.infer<typeof certificateSchema>;

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  try {
    const answer = schema.safeParse(
      typeof input === "string" ? parseOriginJSON(input) : input
    );
    originAssert(
      answer.success,
      "Unsupported scope/format or invalid certificate fields. Only Ethereum USDC Level-1 private withdrawals are supported."
    );
    return answer.data;
  } catch (e) {
    if (e instanceof OriginError) throw e;
    throw new OriginError("failed", "Invalid certificate field encoding.");
  }
}
export const parseOriginChallenge = (input: unknown) =>
  parse(originChallengeSchema, input);
export const parseOriginPayload = (input: unknown) =>
  parse(payloadSchema, input);
export function parseOriginCertificate(input: unknown): OriginCertificate {
  const c = parse(certificateSchema, input);
  originAssert(
    c.attestation.recipient === c.payload.withdrawal.recipient,
    "Attestation signer must be the withdrawal recipient."
  );
  return c;
}
export function validateOriginChallenge(
  challenge: OriginChallenge,
  now = Math.floor(Date.now() / 1000)
): void {
  const c = parseOriginChallenge(challenge);
  const issued = BigInt(c.issuedAt),
    expiry = BigInt(c.expiresAt),
    time = BigInt(Math.floor(now));
  originAssert(
    expiry > issued && expiry - issued <= BigInt(ORIGIN_TTL_SECONDS),
    "Challenge validity must be between 1 second and 15 minutes."
  );
  originAssert(
    issued <= time + 60n && expiry > time,
    "Challenge has expired or was issued in the future."
  );
}
export function createOriginChallenge(
  verifierId: string,
  now = Math.floor(Date.now() / 1000)
): OriginChallenge {
  const random = crypto.getRandomValues(new Uint8Array(32));
  return parseOriginChallenge({
    verifierId,
    nonce:
      "0x" + [...random].map(v => v.toString(16).padStart(2, "0")).join(""),
    issuedAt: String(now),
    expiresAt: String(now + ORIGIN_TTL_SECONDS),
  });
}
export function unsignedOriginCertificate(
  payload: OriginPayload,
  challenge: OriginChallenge
): OriginUnsignedCertificate {
  return parse(unsignedSchema, {
    format: "hylsia-funds-origin",
    version: 1,
    level: 1,
    payload,
    attestation: {
      scheme: "eip712-v1",
      recipient: payload.withdrawal.recipient,
      challenge,
    },
  });
}
export function attachOriginSignature(
  c: OriginUnsignedCertificate,
  signature: Hex
): OriginCertificate {
  return parseOriginCertificate({
    ...c,
    attestation: { ...c.attestation, signature },
  });
}

export const ORIGIN_TYPES = {
  OriginCertificate: [
    { name: "format", type: "string" },
    { name: "version", type: "uint32" },
    { name: "level", type: "uint8" },
    { name: "payload", type: "OriginPayload" },
    { name: "scheme", type: "string" },
    { name: "recipient", type: "address" },
    { name: "challenge", type: "OriginChallenge" },
  ],
  OriginPayload: [
    { name: "chainId", type: "uint256" },
    { name: "pool", type: "address" },
    { name: "protocol", type: "string" },
    { name: "asset", type: "address" },
    { name: "assetDecimals", type: "uint8" },
    { name: "action", type: "string" },
    { name: "withdrawal", type: "OriginWithdrawal" },
    { name: "asp", type: "OriginASP" },
  ],
  OriginWithdrawal: [
    { name: "transactionHash", type: "bytes32" },
    { name: "transactionIndex", type: "uint32" },
    { name: "logIndex", type: "uint32" },
    { name: "blockNumber", type: "uint256" },
    { name: "blockHash", type: "bytes32" },
    { name: "blockTimestamp", type: "uint64" },
    { name: "recipient", type: "address" },
    { name: "relayer", type: "address" },
    { name: "grossBaseUnits", type: "uint128" },
    { name: "feeBaseUnits", type: "uint128" },
    { name: "deadline", type: "uint256" },
  ],
  OriginASP: [
    { name: "root", type: "uint256" },
    { name: "publication", type: "OriginPublication" },
    { name: "record", type: "OriginRecord" },
  ],
  OriginPublication: [
    { name: "transactionHash", type: "bytes32" },
    { name: "transactionIndex", type: "uint32" },
    { name: "logIndex", type: "uint32" },
    { name: "blockNumber", type: "uint256" },
    { name: "blockHash", type: "bytes32" },
    { name: "blockTimestamp", type: "uint64" },
    { name: "publisher", type: "address" },
  ],
  OriginRecord: [
    { name: "encoding", type: "string" },
    { name: "policyVersion", type: "uint32" },
    { name: "cid", type: "string" },
  ],
  OriginChallenge: [
    { name: "verifierId", type: "string" },
    { name: "nonce", type: "bytes32" },
    { name: "issuedAt", type: "uint64" },
    { name: "expiresAt", type: "uint64" },
  ],
} as const;
export function originTypedData(
  input: OriginUnsignedCertificate | OriginCertificate
) {
  const c = parse(unsignedSchema, {
    ...input,
    attestation: {
      scheme: input.attestation.scheme,
      recipient: input.attestation.recipient,
      challenge: input.attestation.challenge,
    },
  });
  const w = c.payload.withdrawal,
    p = c.payload.asp.publication,
    ch = c.attestation.challenge;
  const pos = (v: typeof p | typeof w) => ({
    ...v,
    blockNumber: BigInt(v.blockNumber),
    blockTimestamp: BigInt(v.blockTimestamp),
  });
  return {
    domain: {
      name: "Hylsia Funds Origin",
      version: "1",
      chainId: 1,
      salt: keccak256(toBytes("hylsia-funds-origin:level-1:v1")),
    },
    types: ORIGIN_TYPES,
    primaryType: "OriginCertificate" as const,
    message: {
      format: c.format,
      version: c.version,
      level: c.level,
      payload: {
        ...c.payload,
        chainId: 1n,
        withdrawal: {
          ...pos(w),
          recipient: w.recipient,
          relayer: w.relayer,
          grossBaseUnits: BigInt(w.grossBaseUnits),
          feeBaseUnits: BigInt(w.feeBaseUnits),
          deadline: BigInt(w.deadline),
        },
        asp: {
          ...c.payload.asp,
          root: BigInt(c.payload.asp.root),
          publication: { ...pos(p), publisher: p.publisher },
        },
      },
      scheme: c.attestation.scheme,
      recipient: c.attestation.recipient,
      challenge: {
        ...ch,
        issuedAt: BigInt(ch.issuedAt),
        expiresAt: BigInt(ch.expiresAt),
      },
    },
  };
}
export const originDigest = (
  c: OriginCertificate | OriginUnsignedCertificate
) => hashTypedData(originTypedData(c));
export async function verifyOriginAttestation(
  input: OriginCertificate,
  expected: OriginChallenge,
  now?: number
): Promise<void> {
  const c = parseOriginCertificate(input),
    challenge = parseOriginChallenge(expected);
  validateOriginChallenge(challenge, now);
  originAssert(
    JSON.stringify(c.attestation.challenge) === JSON.stringify(challenge),
    "The certificate does not match the challenge you issued."
  );
  // Require a canonical ECDSA signature, not a malleable equivalent or contract signature.
  const signature = c.attestation.signature;
  const s = BigInt("0x" + signature.slice(66, 130)),
    v = Number.parseInt(signature.slice(130), 16);
  originAssert(
    s > 0n &&
      s <=
        0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n &&
      [27, 28].includes(v),
    "Unsupported or non-canonical recipient signature."
  );
  try {
    const signer = await recoverTypedDataAddress({
      ...originTypedData(c),
      signature,
    });
    originAssert(
      signer.toLowerCase() === c.payload.withdrawal.recipient,
      "Signature is not from the withdrawal recipient."
    );
  } catch (e) {
    if (e instanceof OriginError) throw e;
    throw new OriginError(
      "failed",
      "Recipient signature could not be verified."
    );
  }
}

/** Stable validated JSON only. Unknown/private fields are rejected, never silently exported. */
export const serializeOriginCertificate = (c: OriginCertificate) =>
  JSON.stringify(parseOriginCertificate(c), null, 2);
