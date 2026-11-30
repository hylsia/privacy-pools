/** An in-memory handoff containing public transaction hashes only; reload clears it. */
import type { Hex } from "viem";
import { ORIGIN_POOL } from "@shared/privacy/originCertificate";
import type { Note } from "@shared/privacy/notes";
import type { PoolEvent } from "@shared/privacy/types";

export interface OriginCandidate {
  txHash: Hex;
  source: "Encrypted activity" | "Local rediscovery";
}
let pending: OriginCandidate[] = [];
export function collectOriginCandidates(snapshot: {
  activity: readonly {
    kind: string;
    status: string;
    chainId: number;
    pool: string;
    txHash?: Hex;
  }[];
  pools: readonly {
    ref: { chainId: number; pool: string };
    notes: { list: readonly Note[] };
    state: { events: readonly PoolEvent[] };
  }[];
}): OriginCandidate[] {
  const found = new Map<Hex, OriginCandidate>();
  for (const a of snapshot.activity)
    if (
      a.kind === "withdraw" &&
      a.status === "confirmed" &&
      a.chainId === 1 &&
      a.pool.toLowerCase() === ORIGIN_POOL &&
      a.txHash
    )
      found.set(a.txHash, { txHash: a.txHash, source: "Encrypted activity" });
  for (const pool of snapshot.pools)
    if (pool.ref.chainId === 1 && pool.ref.pool.toLowerCase() === ORIGIN_POOL) {
      const spent = new Set(
        pool.notes.list.filter(n => n.spent).map(n => n.nullifierHash)
      );
      for (const e of pool.state.events)
        if (
          e.kind === "withdraw" &&
          spent.has(e.spentNullifier) &&
          !found.has(e.txHash)
        )
          found.set(e.txHash, {
            txHash: e.txHash,
            source: "Local rediscovery",
          });
    }
  return [...found.values()];
}
export function stageOriginCandidates(candidates: OriginCandidate[]) {
  pending = candidates.map(c => ({ txHash: c.txHash, source: c.source }));
}
export function takeOriginCandidates() {
  const copy = pending;
  pending = [];
  return copy;
}
