import type { ASPScreening } from "@shared/privacy/api";
import type { PoolEvent } from "@shared/privacy/types";
import { poolDeposits } from "@shared/privacy/guidance";
import { announcedExclusions, answerRecord, checkCurrentRoot, memberPositions } from "@shared/privacy/screening";

export type FundingCoverPreflight =
  | { status: "checking" | "awaiting_root" | "unverified"; count: null; largest: null }
  | { status: "ready"; count: number; largest: bigint };

/** Local public-data estimate before spending gas. Counts candidates, not verified independent people. */
export function privateFundingCoverPreflight(options: {
  synced: boolean;
  currentRoot: bigint;
  events: readonly PoolEvent[];
  screening: ASPScreening | null;
  own: { labels?: ReadonlySet<bigint>; addresses?: ReadonlySet<string> };
}): FundingCoverPreflight {
  if (!options.synced) return { status: "checking", count: null, largest: null };
  if (options.currentRoot === 0n) return { status: "awaiting_root", count: null, largest: null };
  const screening = options.screening;
  if (!screening) return { status: "checking", count: null, largest: null };
  if (screening.exclusions === "invalid" || screening.settling
    || screening.current?.root !== options.currentRoot.toString()
    || screening.current.status !== "verified")
    return { status: "unverified", count: null, largest: null };
  const current = checkCurrentRoot({
    events: options.events, currentRoot: options.currentRoot, record: answerRecord(screening),
  });
  if (current?.check.status !== "verified") return { status: "unverified", count: null, largest: null };
  const excluded = announcedExclusions(screening);
  const members = memberPositions(options.events, current.check.set.labels.filter(label => !excluded.has(label)));
  const candidates = poolDeposits(options.events, null, {
    labels: options.own.labels,
    addresses: new Set([...(options.own.addresses ?? [])].map(address => address.toLowerCase())),
  })
    .filter((row, index) => members.has(index) && !row.own && !row.exited && row.value > 0n);
  return {
    status: "ready", count: candidates.length,
    largest: candidates.reduce((largest, row) => row.value > largest ? row.value : largest, 0n),
  };
}
