import {
  decodeEventLog,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { PRIVACY_POOL_ABI } from "@shared/privacy/abi";
import { TRPCClientError } from "@trpc/client";
import type { Activity, PoolState } from "./PrivacyProvider";
import { withDeviceLock } from "./deviceLock";

/** Public transaction terms, stored only inside the vault's encrypted activity log. */
export interface WithdrawalRecovery {
  version: 1;
  noteCommitment: bigint;
  nullifierHash: bigint;
  newCommitment: bigint;
  relayer: Address;
  deadline: bigint;
  afterBlock: bigint;
}

export const LEGACY_RELOAD_ERROR =
  "Interrupted by a page reload before a transaction was seen. Nothing more is sent from this app; if one was sent, your notes show it after the next sync.";
export const WITHDRAWAL_UNKNOWN =
  "Submission outcome is not known yet. Sync checks this withdrawal on-chain; this app will not resend it. Keep the note reserved until confirmation or verified quote expiry.";
export const WITHDRAWAL_PREPARATION_INTERRUPTED =
  "Withdrawal preparation was interrupted before submission. No withdrawal was sent. Select the note and try again.";
export const LEGACY_WITHDRAWAL_UNKNOWN =
  "This older withdrawal was interrupted without a saved transaction hash or recovery marker. Its outcome is unverified. Sync your notes and check the recipient's chain activity before starting another withdrawal.";

export function assertWithdrawalReceipt(
  receipt: TransactionReceipt,
  a: Activity
): void {
  const r = a.withdrawalRecovery;
  if (
    !r ||
    receipt.status !== "success" ||
    receipt.transactionHash.toLowerCase() !== a.txHash?.toLowerCase() ||
    receipt.to?.toLowerCase() !== a.pool.toLowerCase()
  )
    throw new Error(
      "The receipt does not confirm this withdrawal. Sync before retrying."
    );
  const matched = receipt.logs.some(log => {
    if (log.address.toLowerCase() !== a.pool.toLowerCase()) return false;
    try {
      const { args } = decodeEventLog({
        abi: PRIVACY_POOL_ABI,
        eventName: "Withdrawn",
        data: log.data,
        topics: log.topics,
      });
      return (
        args.spentNullifier === r.nullifierHash &&
        args.newCommitment === r.newCommitment &&
        args.recipient.toLowerCase() === a.recipient?.toLowerCase() &&
        args.relayer.toLowerCase() === r.relayer.toLowerCase() &&
        args.value === a.amountWei &&
        args.fee === a.feeWei
      );
    } catch {
      return false;
    }
  });
  if (!matched)
    throw new Error(
      "The receipt does not contain the reviewed withdrawal. Sync before retrying."
    );
}

const pending = (a: Activity) =>
  a.status === "pending" || a.status === "unknown";

/** This API uses BAD_REQUEST only for validation/simulation refusals before broadcast. Transport failures remain unknown. */
export function relayRefusedBeforeBroadcast(error: unknown): boolean {
  return error instanceof TRPCClientError && error.data?.code === "BAD_REQUEST";
}

/** Older builds treated a missing hash as proof of failure. Do not repeat that inference. */
export function interruptedWithdrawal(a: Activity): Partial<Activity> | null {
  if (a.kind !== "withdraw" || a.status === "confirmed") return null;
  if (a.status !== "pending" && a.error !== LEGACY_RELOAD_ERROR) return null;
  if (a.txHash) return null;
  if (a.withdrawalRecovery)
    return { status: "unknown", error: WITHDRAWAL_UNKNOWN };
  if (a.withdrawalPhase === "preparing")
    return { status: "failed", error: WITHDRAWAL_PREPARATION_INTERRUPTED };
  return { status: "unknown", error: LEGACY_WITHDRAWAL_UNKNOWN };
}

export function withdrawalRetryBlocker(
  entries: readonly Activity[],
  ref: { chainId: number; pool: Address },
  commitment: bigint,
  nullifierHash?: bigint
): string | null {
  return entries.some(
    a =>
      a.kind === "withdraw" &&
      pending(a) &&
      a.chainId === ref.chainId &&
      a.pool.toLowerCase() === ref.pool.toLowerCase() &&
      (a.withdrawalRecovery?.noteCommitment === commitment ||
        (nullifierHash !== undefined &&
          a.withdrawalRecovery?.nullifierHash === nullifierHash))
  )
    ? "An earlier withdrawal of this note is still being checked. Sync its status before retrying; no second withdrawal will be sent."
    : null;
}

/** Uses the same complete public history already scanned for every vault visitor. Never sends a lookup for a note. */
export function reconcileWithdrawal(
  a: Activity,
  state: PoolState
): Partial<Activity> | null {
  if (
    a.kind !== "withdraw" ||
    !pending(a) ||
    !a.withdrawalRecovery ||
    state.status !== "ready" ||
    !state.inSync ||
    !state.historyVerified
  )
    return null;
  const r = a.withdrawalRecovery;
  if (
    r.version !== 1 ||
    typeof r.nullifierHash !== "bigint" ||
    typeof r.newCommitment !== "bigint" ||
    typeof r.noteCommitment !== "bigint" ||
    typeof r.afterBlock !== "bigint" ||
    typeof r.deadline !== "bigint" ||
    r.deadline < 0n ||
    typeof r.relayer !== "string"
  )
    return null;
  const event = state.events.find(
    e => e.kind === "withdraw" && e.spentNullifier === r.nullifierHash
  );
  if (event?.kind === "withdraw") {
    // Never label this payment successful based only on a recipient, amount, or spent note.
    const exact =
      event.blockNumber > r.afterBlock &&
      event.value === a.amountWei &&
      event.recipient.toLowerCase() === a.recipient?.toLowerCase() &&
      event.relayer.toLowerCase() === r.relayer.toLowerCase() &&
      event.fee === a.feeWei &&
      event.newCommitment === r.newCommitment;
    if (!exact)
      return {
        status: "failed",
        error:
          "This note was spent by a different withdrawal. This payment was not confirmed; inspect your synced notes before continuing.",
      };
    return { status: "confirmed", txHash: event.txHash, error: undefined };
  }
  if (
    state.events.some(
      e => e.kind === "ragequit" && e.commitment === r.noteCommitment
    )
  )
    return {
      status: "failed",
      error:
        "This note was exited publicly. This private withdrawal was not confirmed; inspect your synced notes.",
    };
  // Wall-clock time and an RPC timeout do not prove expiry. A finalized block beyond the deadline,
  // covered by the full scan, does: the contract can no longer accept this exact withdrawal.
  const finalized = state.finalizedBlock;
  if (
    r.deadline > 0n &&
    finalized &&
    finalized.number <= state.lastBlock &&
    finalized.number >= r.afterBlock &&
    finalized.timestamp > r.deadline
  )
    return {
      status: "failed",
      error:
        "The withdrawal deadline expired on the finalized chain without a matching withdrawal. No payment was confirmed. Review the withdrawal again and try again.",
    };
  return null;
}

/** A durable reservation precedes the first possible send, including cross-tab retries. No automatic replay. */
export async function submitWithdrawalOnce<T>(options: {
  entry: Activity;
  fingerprint: string;
  read: () => Promise<Activity[]>;
  persist: () => Promise<boolean>;
  assertReady: () => void;
  send: () => Promise<T>;
}): Promise<T> {
  const { entry } = options;
  const r = entry.withdrawalRecovery;
  if (!r)
    throw new Error(
      "Withdrawal recovery details are missing. Nothing was sent."
    );
  return withDeviceLock(
    `withdrawal:${options.fingerprint}:${entry.chainId}:${entry.pool.toLowerCase()}:${r.nullifierHash}`,
    async () => {
      options.assertReady();
      const existing = await options.read();
      if (existing.some(a => a.id === entry.id && a.withdrawalRecovery))
        throw new Error(
          "This withdrawal was already attempted. Sync its status before retrying."
        );
      const blocker = withdrawalRetryBlocker(
        existing,
        entry,
        r.noteCommitment,
        r.nullifierHash
      );
      if (blocker) throw new Error(blocker);
      if (!(await options.persist()))
        throw new Error(
          "Withdrawal recovery details could not be saved. Nothing was sent. Enable browser storage and try again."
        );
      options.assertReady();
      return options.send();
    }
  );
}

export function checkedWithdrawalHash(value: unknown, chainId: number): Hex {
  const response = value as { chainId?: unknown; txHash?: unknown } | null;
  if (
    !response ||
    (response.chainId !== undefined && response.chainId !== chainId) ||
    typeof response.txHash !== "string" ||
    !/^0x[0-9a-fA-F]{64}$/.test(response.txHash)
  )
    throw new Error(
      "The relayer returned an invalid transaction reference. Sync to check the reserved withdrawal; do not send it again."
    );
  return response.txHash as Hex;
}
