import type { Address } from "viem";

export interface WithdrawalSubmission {
  chainId: number;
  pool: Address;
  recipient: Address;
  amountWei: bigint;
  feeWei: bigint;
  via: "relayer" | "self";
}

/** Finish the destination check before the last session check and the actual send. */
export async function submitReviewedWithdrawal<T>(options: {
  context: WithdrawalSubmission;
  beforeSubmit?: (context: WithdrawalSubmission) => Promise<void>;
  assertSession: () => void;
  send: () => Promise<T>;
}): Promise<T> {
  await options.beforeSubmit?.(options.context);
  options.assertSession();
  return options.send();
}
