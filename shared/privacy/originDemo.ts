/** Educational receipts are intentionally incompatible with real Level-1 certificates. */
import { z } from "zod";
import {
  originChallengeSchema,
  parseOriginChallenge,
  validateOriginChallenge,
  type OriginChallenge,
} from "./originCertificate";

export const ORIGIN_DEMO_NOTICE =
  "Educational example only. No transaction, signature or on-chain evidence is verified.";
const demoSchema = z
  .object({
    kind: z.literal("hylsia.funds-origin.educational-example"),
    challenge: originChallengeSchema,
    asset: z.literal("USDC"),
    amount: z.literal("100.00"),
    recipient: z.literal("Example recipient (fictional)"),
    evidence: z.literal("illustrated-only"),
  })
  .strict();
export function createDemoReceipt(challenge: OriginChallenge) {
  return demoSchema.parse({
    kind: "hylsia.funds-origin.educational-example",
    challenge,
    asset: "USDC",
    amount: "100.00",
    recipient: "Example recipient (fictional)",
    evidence: "illustrated-only",
  });
}
export function checkDemoReceipt(
  input: unknown,
  expected: OriginChallenge,
  now: number
): void {
  const receipt = demoSchema.parse(input);
  validateOriginChallenge(expected, now);
  const actual = parseOriginChallenge(receipt.challenge);
  for (const key of ["verifierId", "nonce", "issuedAt", "expiresAt"] as const)
    if (actual[key] !== expected[key])
      throw new Error(
        "The sample receipt does not match your retained challenge."
      );
}
