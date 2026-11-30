/** Device-only AES-GCM funding journal. No background spending authority. */
import { DEVICE_KEYS } from "./config";
import { open, seal, type LogSession } from "./activityStore";
import { withDeviceLock } from "./deviceLock";
import type { StorageLike } from "./migrate";
import { fundingJournalSchema, type FundingJournal } from "./fundingPolicy";
export * from "./fundingPolicy";

export const FUNDING_JOURNAL_KEY = `${DEVICE_KEYS.activity}.funding-journal`;
const FORMAT = "hylsia-funding-journal";
const aad = (s: LogSession) => `${FORMAT}:1:${s.fingerprint}`;

export async function loadFundingJournal(
  store: StorageLike,
  session: LogSession
): Promise<FundingJournal> {
  const raw = store.getItem(FUNDING_JOURNAL_KEY);
  return raw
    ? fundingJournalSchema.parse(
        await open(session.key, FORMAT, aad(session), raw)
      )
    : { plans: [], observations: {}, attempts: [] };
}

/** Read/modify/seal under an origin-wide lock: changes from another tab are never overwritten. */
export async function changeFundingJournal(
  store: StorageLike,
  session: LogSession,
  change: (current: FundingJournal) => FundingJournal,
  live: () => boolean
): Promise<FundingJournal> {
  return withDeviceLock(FUNDING_JOURNAL_KEY, async () => {
    if (!live())
      throw new Error("Unlock this vault again before changing funding plans.");
    const next = fundingJournalSchema.parse(
      change(await loadFundingJournal(store, session))
    );
    const encrypted = await seal(session.key, FORMAT, aad(session), next);
    if (!live())
      throw new Error("The vault was locked or replaced. Nothing was saved.");
    store.setItem(FUNDING_JOURNAL_KEY, encrypted);
    return next;
  });
}
