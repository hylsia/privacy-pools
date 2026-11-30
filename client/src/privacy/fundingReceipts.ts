/** Receipt binding shared by the browser and local acceptance runner. */
import { decodeEventLog, zeroAddress, type Address, type TransactionReceipt } from "viem";
import { PRIVACY_POOL_ABI } from "@shared/privacy/abi";
import type { FundingTransfer } from "./privateFundHistory";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function assertSourceFundingReceipt(
  receipt: TransactionReceipt,
  transfer: Pick<
    FundingTransfer,
    | "txHash"
    | "pool"
    | "recipient"
    | "feeWei"
    | "netAmountWei"
    | "nullifierHash"
  >,
  expectedRelayer?: Address
): void {
  if (
    !same(receipt.transactionHash, transfer.txHash) ||
    !receipt.to ||
    !same(receipt.to, transfer.pool) ||
    receipt.status !== "success"
  )
    throw new Error("Source receipt does not confirm this pool withdrawal.");
  const valid = receipt.logs.some(log => {
    if (!same(log.address, transfer.pool)) return false;
    try {
      const event = decodeEventLog({
        abi: PRIVACY_POOL_ABI,
        eventName: "Withdrawn",
        data: log.data,
        topics: log.topics,
      });
      return (
        event.args.relayer !== zeroAddress &&
        typeof receipt.from === "string" && same(receipt.from, event.args.relayer) &&
        (expectedRelayer === undefined || same(event.args.relayer, expectedRelayer)) &&
        same(event.args.recipient, transfer.recipient) &&
        event.args.fee === BigInt(transfer.feeWei) &&
        event.args.value - event.args.fee === BigInt(transfer.netAmountWei) &&
        (transfer.nullifierHash === undefined ||
          event.args.spentNullifier === BigInt(transfer.nullifierHash))
      );
    } catch {
      return false;
    }
  });
  if (!valid)
    throw new Error(
      "The source receipt does not confirm the reviewed relayer sender, withdrawal amount, fee and bridge recipient. Check funding history before sending again."
    );
}
