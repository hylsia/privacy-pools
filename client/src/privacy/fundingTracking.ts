import {
  createPublicClient,
  decodeEventLog,
  erc20Abi,
  http,
  type Hex,
  type PublicClient,
} from "viem";
import { polygon } from "viem/chains";
import { assertSourceFundingReceipt } from "./fundingReceipts";
export { assertSourceFundingReceipt } from "./fundingReceipts";
import { publicClientFor } from "./config";
import {
  matchingFundingActivity,
  POLYMARKET_COLLATERAL,
  type BridgeActivity,
} from "./privateFund";
import type { FundingTransfer } from "./privateFundHistory";
import type { FundingObservation } from "./fundingJournal";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
type Reader = Pick<
  PublicClient,
  "getChainId" | "getTransactionReceipt" | "getBlockNumber" | "getBlock"
>;
let polygonReader: Reader | undefined;
/** Constructing the reader makes no request. Used only after the user chooses to verify a destination receipt. */
export function fundingDestinationReader(): Reader {
  return (polygonReader ??= createPublicClient({
    chain: polygon,
    transport: http(undefined, { timeout: 15000, retryCount: 0 }),
  }));
}

export async function verifyFundingSource(
  transfer: FundingTransfer,
  reader: Reader = publicClientFor(transfer.chainId)
) {
  if ((await reader.getChainId()) !== transfer.chainId)
    throw new Error("Source RPC answered for the wrong network.");
  const receipt = await reader.getTransactionReceipt({ hash: transfer.txHash });
  if (
    !same(receipt.transactionHash, transfer.txHash) ||
    !receipt.to ||
    !same(receipt.to, transfer.pool)
  )
    throw new Error("Source receipt does not belong to this pool transaction.");
  if (receipt.status === "reverted")
    return { reverted: true as const, receipt };
  assertSourceFundingReceipt(receipt, transfer);
  const block = await reader.getBlock({ blockNumber: receipt.blockNumber });
  if (!same(block.hash, receipt.blockHash))
    throw new Error("Source receipt changed during confirmation. Check again.");
  return {
    reverted: false as const,
    receipt,
    confirmedAt: Number(block.timestamp) * 1000,
    gasWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString(),
  };
}

/** Proves that a provider-reported destination hash contains a pUSD credit. Does NOT prove source-to-destination attribution. */
export async function verifyFundingCredit(
  transfer: FundingTransfer,
  candidate: BridgeActivity,
  reader: Reader,
  sourceConfirmedAt: number
): Promise<NonNullable<FundingObservation["credit"]>> {
  if (
    !candidate.txHash ||
    candidate.status !== "COMPLETED" ||
    !matchingFundingActivity([candidate], transfer, transfer.createdAt).length
  )
    throw new Error(
      "No completed candidate for this funding route. Check bridge activity again."
    );
  if ((await reader.getChainId()) !== 137)
    throw new Error("Destination RPC answered for the wrong network.");
  const receipt = await reader.getTransactionReceipt({
    hash: candidate.txHash as Hex,
  });
  if (
    !same(receipt.transactionHash, candidate.txHash) ||
    receipt.status !== "success"
  )
    throw new Error("Destination transaction is not confirmed successfully.");
  const head = await reader.getBlockNumber({ cacheTime: 0 });
  if (head < receipt.blockNumber + 1n)
    throw new Error(
      "Wait for at least two Polygon confirmations and check again."
    );
  const block = await reader.getBlock({ blockNumber: receipt.blockNumber });
  if (
    !same(block.hash, receipt.blockHash) ||
    Number(block.timestamp) * 1000 < sourceConfirmedAt
  )
    throw new Error(
      "Destination receipt is older than this withdrawal or changed during confirmation."
    );
  let amount = 0n;
  for (const log of receipt.logs) {
    if (!same(log.address, POLYMARKET_COLLATERAL)) continue;
    try {
      const event = decodeEventLog({
        abi: erc20Abi,
        eventName: "Transfer",
        data: log.data,
        topics: log.topics,
      });
      if (
        same(event.args.to, transfer.wallet) &&
        !same(event.args.from, transfer.wallet)
      )
        amount += event.args.value;
      if (
        same(event.args.from, transfer.wallet) &&
        !same(event.args.to, transfer.wallet)
      )
        amount -= event.args.value;
    } catch {
      /* unrelated event */
    }
  }
  if (amount <= 0n)
    throw new Error(
      "No net pUSD credit to the reviewed Polymarket account was found in this receipt."
    );
  return {
    txHash: candidate.txHash,
    blockHash: receipt.blockHash,
    amountWei: amount.toString(),
    blockNumber: receipt.blockNumber.toString(),
    confirmedAt: Number(block.timestamp) * 1000,
    verifiedAt: Date.now(),
  };
}
