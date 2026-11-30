/** Funding conditions and reservation state, independent of browser storage and RPC. */
import { isAddress, type Hex } from "viem";
import { z } from "zod";

const address = z.string().refine(isAddress);
const uint = z.string().regex(/^\d+$/).max(78);
const hash = z.string().regex(/^0x[\da-fA-F]{64}$/);
const time = z.number().finite().nonnegative();
const relayResultSchema = z.object({
  chainId: z.number().int().positive().optional(),
  txHash: hash,
});

/** Malformed responses leave the existing reservation recoverable, without recording an unusable hash. */
export function fundingRelayHash(value: unknown, chainId: number): Hex {
  const result = relayResultSchema.safeParse(value);
  if (
    !result.success ||
    (result.data.chainId !== undefined && result.data.chainId !== chainId)
  )
    throw new Error(
      "The relayer did not return a valid transaction hash for this network. The funding attempt remains reserved; check the source chain before sending again."
    );
  return result.data.txHash as Hex;
}
export const fundingDraftSchema = z.object({
  id: z.string().min(1).max(100),
  chainId: z.number().int().positive(),
  pool: address,
  noteKey: uint,
  amountWei: uint.refine(v => BigInt(v) > 0n),
  wallet: address.refine(v => !/^0x0{40}$/i.test(v)),
  minCover: z.number().int().min(1).max(10000),
  notBefore: time,
  createdAt: time,
});
export type FundingDraft = z.infer<typeof fundingDraftSchema>;
export const fundingObservationSchema = z.object({
  checkedAt: time,
  candidates: z
    .array(
      z.object({
        status: z.string().min(1).max(64),
        txHash: hash.nullable().optional(),
        createdTimeMs: time.optional(),
      })
    )
    .max(50),
  credit: z
    .object({
      txHash: hash,
      blockHash: hash,
      amountWei: uint.refine(v => BigInt(v) > 0n),
      blockNumber: uint,
      confirmedAt: time,
      verifiedAt: time,
    })
    .optional(),
});
export type FundingObservation = z.infer<typeof fundingObservationSchema>;
const attemptSchema = z.object({
  id: z.string().min(1).max(100),
  chainId: z.number().int().positive(),
  pool: address,
  noteKey: uint,
  startedAt: time,
  outcome: z.enum(["unknown", "submitted", "confirmed", "reverted"]),
  txHash: hash.optional(),
});
export type FundingAttempt = z.infer<typeof attemptSchema>;
export const fundingJournalSchema = z.object({
  plans: z.array(fundingDraftSchema).max(20),
  observations: z
    .record(z.string().max(100), fundingObservationSchema)
    .refine(v => Object.keys(v).length <= 2000),
  attempts: z.array(attemptSchema).max(2000),
});
export type FundingJournal = z.infer<typeof fundingJournalSchema>;
export const EMPTY_FUNDING_JOURNAL: FundingJournal = {
  plans: [],
  observations: {},
  attempts: [],
};
export function saveDraft(
  journal: FundingJournal,
  input: FundingDraft
): FundingJournal {
  const draft = fundingDraftSchema.parse(input); // strips unapproved fields: no quotes, proofs or consent
  const sameNote = (p: FundingDraft) =>
    p.chainId === draft.chainId &&
    p.pool.toLowerCase() === draft.pool.toLowerCase() &&
    p.noteKey === draft.noteKey;
  return {
    ...journal,
    plans: [
      draft,
      ...journal.plans.filter(p => p.id !== draft.id && !sameNote(p)),
    ],
  };
}

export function claimAttempt(
  journal: FundingJournal,
  attempt: FundingAttempt
): FundingJournal {
  const next = attemptSchema.parse(attempt);
  if (
    journal.attempts.some(
      a =>
        a.chainId === next.chainId &&
        a.pool.toLowerCase() === next.pool.toLowerCase() &&
        a.noteKey === next.noteKey &&
        a.outcome !== "reverted"
    )
  )
    throw new Error(
      "This note already has a funding attempt. Check funding history and the source chain before trying again; a missing response does not mean it was not sent."
    );
  return { ...journal, attempts: [...journal.attempts, next] };
}

export function recordFundingObservation(
  journal: FundingJournal,
  id: string,
  input: FundingObservation
): FundingJournal {
  const value = fundingObservationSchema.parse(input);
  if (value.credit) {
    if (
      !value.candidates.some(
        c =>
          c.status === "COMPLETED" &&
          c.txHash?.toLowerCase() === value.credit!.txHash.toLowerCase()
      )
    )
      throw new Error(
        "The verified receipt must belong to a completed bridge candidate."
      );
    if (
      Object.entries(journal.observations).some(
        ([other, observation]) =>
          other !== id &&
          observation.credit?.txHash.toLowerCase() ===
            value.credit!.txHash.toLowerCase()
      )
    )
      throw new Error(
        "This destination receipt is already recorded against another funding entry. It cannot prove completion of both source transfers."
      );
  }
  return { ...journal, observations: { ...journal.observations, [id]: value } };
}

/** The only releasable failure is cancellation before send starts. Transport errors keep an unknown reservation. */
export async function submitFundingOnce<T>(options: {
  edit: (change: (journal: FundingJournal) => FundingJournal) => Promise<void>;
  attempt: FundingAttempt;
  assertReady: () => void;
  send: () => Promise<T>;
}): Promise<T> {
  options.assertReady();
  await options.edit(j => claimAttempt(j, options.attempt));
  try {
    options.assertReady();
  } catch (error) {
    await options
      .edit(j => ({
        ...j,
        attempts: j.attempts.map(a =>
          a.id === options.attempt.id ? { ...a, outcome: "reverted" } : a
        ),
      }))
      .catch(() => undefined);
    throw error;
  }
  return options.send();
}

export function fundingDraftReady(
  draft: FundingDraft,
  cover: number | null,
  now: number
): boolean {
  return (
    Number.isSafeInteger(cover) &&
    cover! >= draft.minCover &&
    now >= draft.notBefore
  );
}
