import { describe, expect, it, vi } from "vitest";
import {
  encodeAbiParameters,
  encodeEventTopics,
  erc20Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
  zeroAddress,
} from "viem";
import { PRIVACY_POOL_ABI } from "../../shared/privacy/abi";
import {
  assertSourceFundingReceipt,
  verifyFundingCredit,
  verifyFundingSource,
} from "../../client/src/privacy/fundingTracking";
import {
  POLYMARKET_COLLATERAL,
  type BridgeActivity,
} from "../../client/src/privacy/privateFund";
import type { FundingTransfer } from "../../client/src/privacy/privateFundHistory";

const pool = "0x1111111111111111111111111111111111111111" as Address;
const wallet = "0x2222222222222222222222222222222222222222" as Address;
const recipient = "0x3333333333333333333333333333333333333333" as Address;
const token = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as Address;
const sourceHash = `0x${"ab".repeat(32)}` as Hex;
const destinationHash = `0x${"cd".repeat(32)}` as Hex;
const blockHash = `0x${"ef".repeat(32)}` as Hex;
const transfer: FundingTransfer = {
  version: 1,
  provider: "polymarket",
  chainId: 1,
  pool,
  wallet,
  recipient,
  token,
  decimals: 6,
  netAmountWei: "9000000",
  estimatedPusdWei: "8900000",
  quoteId: "quote",
  reviewedAt: 1000,
  via: "relayer",
  id: "id",
  txHash: sourceHash,
  createdAt: 1500,
  status: "confirmed",
  feeWei: "1000000",
  nullifierHash: "55",
};
const candidate: BridgeActivity = {
  fromChainId: "1",
  fromTokenAddress: token,
  fromAmountBaseUnit: "9000000",
  toChainId: "137",
  toTokenAddress: POLYMARKET_COLLATERAL,
  status: "COMPLETED",
  txHash: destinationHash,
  createdTimeMs: 3000,
};
function sourceLog(
  value = 10000000n,
  fee = 1000000n,
  to = recipient,
  nullifier = 55n,
  relayer = wallet
) {
  return {
    address: pool,
    topics: encodeEventTopics({
      abi: PRIVACY_POOL_ABI,
      eventName: "Withdrawn",
      args: { recipient: to, relayer },
    }),
    data: encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint32" },
      ],
      [value, fee, nullifier, 123n, 2]
    ),
  };
}
function tokenLog(
  to = wallet,
  value = 8900000n,
  address = POLYMARKET_COLLATERAL,
  from = recipient
) {
  return {
    address,
    topics: encodeEventTopics({
      abi: erc20Abi,
      eventName: "Transfer",
      args: { from, to },
    }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
  };
}
function receipt(patch: Record<string, unknown> = {}) {
  return {
    transactionHash: destinationHash,
    from: wallet,
    to: POLYMARKET_COLLATERAL,
    status: "success",
    blockNumber: 100n,
    blockHash,
    logs: [tokenLog()],
    gasUsed: 100000n,
    effectiveGasPrice: 10n,
    ...patch,
  } as unknown as TransactionReceipt;
}
function reader(
  options: {
    receipt?: TransactionReceipt;
    chain?: number;
    head?: bigint;
    time?: bigint;
    canonicalHash?: Hex;
  } = {}
) {
  return {
    getChainId: vi.fn(async () => options.chain ?? 137),
    getTransactionReceipt: vi.fn(async () => options.receipt ?? receipt()),
    getBlockNumber: vi.fn(async () => options.head ?? 101n),
    getBlock: vi.fn(async () => ({
      hash: options.canonicalHash ?? blockHash,
      timestamp: options.time ?? 10n,
    })),
  } as any;
}

describe("funding receipt verification", () => {
  it("rejects self-submitted/zero-relayer receipts and binds confirmation to the quoted relayer", () => {
    const source = receipt({ transactionHash: sourceHash, to: pool, logs: [sourceLog()] });
    expect(() => assertSourceFundingReceipt(source, transfer, wallet)).not.toThrow();
    expect(() => assertSourceFundingReceipt({ ...source, from: recipient }, transfer)).toThrow();
    expect(() => assertSourceFundingReceipt({ ...source, from: undefined } as any, transfer)).toThrow();
    expect(() => assertSourceFundingReceipt({ ...source, logs: [sourceLog(10000000n, 1000000n, recipient, 55n, zeroAddress)] }, transfer)).toThrow();
    expect(() => assertSourceFundingReceipt({ ...source, from: recipient, logs: [sourceLog(10000000n, 1000000n, recipient, 55n, recipient)] }, transfer, wallet)).toThrow();
    const sponsored = { ...source, logs: [sourceLog(10000000n, 0n)] };
    expect(() => assertSourceFundingReceipt(sponsored, { ...transfer, feeWei: "0", netAmountWei: "10000000" }, wallet)).not.toThrow();
  });
  it("binds the source receipt to the exact pool, recipient, gross value, fee and nullifier", async () => {
    const source = receipt({
      transactionHash: sourceHash,
      to: pool,
      logs: [sourceLog()],
    });
    expect(() => assertSourceFundingReceipt(source, transfer)).not.toThrow();
    const verified = await verifyFundingSource(
      transfer,
      reader({ chain: 1, receipt: source })
    );
    expect(verified).toMatchObject({
      reverted: false,
      confirmedAt: 10000,
      gasWei: "1000000",
    });
    for (const patch of [
      { to: wallet },
      { transactionHash: destinationHash },
      { logs: [sourceLog(11000000n)] },
      { logs: [sourceLog(10000000n, 0n)] },
      { logs: [sourceLog(10000000n, 1000000n, wallet)] },
      { logs: [sourceLog(10000000n, 1000000n, recipient, 56n)] },
      { logs: [{ ...sourceLog(), address: wallet }] },
      { logs: [] },
    ])
      expect(() =>
        assertSourceFundingReceipt({ ...source, ...patch }, transfer)
      ).toThrow();
    await expect(
      verifyFundingSource(transfer, reader({ chain: 137, receipt: source }))
    ).rejects.toThrow(/wrong network/);
    await expect(
      verifyFundingSource(
        transfer,
        reader({ chain: 1, receipt: source, canonicalHash: sourceHash })
      )
    ).rejects.toThrow(/changed/);
  });
  it("accepts only a matching completed candidate and verifies actual net pUSD credit separately from the estimate", async () => {
    const evidence = await verifyFundingCredit(
      transfer,
      candidate,
      reader({ receipt: receipt({ logs: [tokenLog(wallet, 8800000n)] }) }),
      5000
    );
    expect(evidence).toMatchObject({
      txHash: destinationHash,
      amountWei: "8800000",
      blockNumber: "100",
      confirmedAt: 10000,
    });
    expect(evidence).not.toHaveProperty("sourceAttributionVerified");
    for (const patch of [
      { status: "PROCESSING" },
      { txHash: null },
      { fromChainId: "4663" },
      { fromTokenAddress: wallet },
      { fromAmountBaseUnit: "8000000" },
      { toChainId: "1" },
      { toTokenAddress: token },
      { createdTimeMs: 1000 },
    ])
      await expect(
        verifyFundingCredit(
          transfer,
          { ...candidate, ...patch },
          reader(),
          5000
        )
      ).rejects.toThrow(/No completed candidate/);
  });
  it("rejects wrong chain, reverted or replaced receipts, old credit and insufficient confirmations", async () => {
    for (const [options, message] of [
      [{ chain: 1 }, /wrong network/],
      [{ receipt: receipt({ status: "reverted" }) }, /not confirmed/],
      [{ receipt: receipt({ transactionHash: sourceHash }) }, /not confirmed/],
      [{ head: 100n }, /two Polygon/],
      [{ canonicalHash: sourceHash }, /older.*or changed/],
      [{ time: 4n }, /older/],
    ] as const)
      await expect(
        verifyFundingCredit(transfer, candidate, reader(options), 5000)
      ).rejects.toThrow(message);
  });
  it("rejects lookalike tokens, a different wallet, no credit, and transfers that leave no net balance increase", async () => {
    for (const logs of [
      [tokenLog(wallet, 8900000n, token)],
      [tokenLog(recipient)],
      [],
      [tokenLog(wallet, 0n)],
      [
        tokenLog(),
        tokenLog(recipient, 8900000n, POLYMARKET_COLLATERAL, wallet),
      ],
    ])
      await expect(
        verifyFundingCredit(
          transfer,
          candidate,
          reader({ receipt: receipt({ logs }) }),
          5000
        )
      ).rejects.toThrow(/No net pUSD credit/);
  });
});
