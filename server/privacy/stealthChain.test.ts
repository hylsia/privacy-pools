import { describe, expect, it, vi } from "vitest";
import {
  encodeAbiParameters,
  encodeEventTopics,
  erc20Abi,
  keccak256,
  parseTransaction,
  recoverTransactionAddress,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type TransactionSerialized,
} from "viem";
import fixture from "./fixtures/stealth-announcer.json";
import {
  checkedStealthChain,
  prepareStealthAnnouncement,
  readStealthBalances,
  reconcileStealthSpend,
  retryStealthSpend,
  reviewStealthSpend,
  scanStealthAnnouncements,
  submitStealthSpend,
  transferredUSDC,
  verifyStealthPayment,
} from "../../client/src/privacy/stealthChain";
import {
  deriveStealthKeys,
  encodeStealthMetadata,
  generateStealthDestination,
  stealthPaymentPacket,
  STEALTH_ANNOUNCER,
  STEALTH_ANNOUNCER_HASH,
  STEALTH_USDC,
} from "../../shared/privacy/stealth";

const keys = deriveStealthKeys(new Uint8Array(32).fill(9));
const hash = (i: bigint) => toHex(i, { size: 32 });
const paymentHash = hash(123n),
  destination = `0x${"12".repeat(20)}` as Address;
const packet = stealthPaymentPacket(
  generateStealthDestination(keys.metaAddress),
  paymentHash
);
const block = (number: bigint) => ({ number, hash: hash(number + 1000n) });
const transfer = (
  to = packet.address,
  value = 25_000_000n,
  address = STEALTH_USDC as Address
) => ({
  address,
  topics: encodeEventTopics({
    abi: erc20Abi,
    eventName: "Transfer",
    args: { from: destination, to },
  }),
  data: encodeAbiParameters([{ type: "uint256" }], [value]),
});
const receipt = (patch: object = {}) =>
  ({
    transactionHash: paymentHash,
    status: "success",
    blockNumber: 10n,
    blockHash: block(10n).hash,
    logs: [transfer()],
    ...patch,
  }) as TransactionReceipt;
function mockRPC(patch: Record<string, unknown> = {}) {
  const rpc = {
    getChainId: vi.fn(async () => 1),
    getBlock: vi.fn(async (arg: { blockNumber?: bigint }) =>
      block(arg.blockNumber ?? 20n)
    ),
    getCode: vi.fn(async () => fixture.runtime),
    readContract: vi.fn(async (arg: { functionName: string }) =>
      arg.functionName === "decimals" ? 6 : 25_000_000n
    ),
    getBalance: vi.fn(async () => 10n ** 18n),
    getLogs: vi.fn(async () => [] as object[]),
    getTransactionReceipt: vi.fn(async () => receipt()),
    getTransactionCount: vi.fn(async () => 0),
    estimateFeesPerGas: vi.fn(async () => ({
      maxFeePerGas: 10_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
    })),
    estimateContractGas: vi.fn(async () => 50_000n),
    sendRawTransaction: vi.fn(
      async ({ serializedTransaction }: { serializedTransaction: Hex }) =>
        keccak256(serializedTransaction)
    ),
    ...patch,
  };
  return { rpc, client: rpc as unknown as PublicClient };
}
function announcement(patch: object = {}) {
  return {
    address: STEALTH_ANNOUNCER,
    removed: false,
    blockNumber: 11n,
    blockHash: block(11n).hash,
    transactionHash: hash(456n),
    args: {
      schemeId: 1n,
      stealthAddress: packet.address,
      ephemeralPubKey: packet.ephemeralPublicKey,
      metadata: encodeStealthMetadata(packet, 25_000_000n),
    },
    ...patch,
  };
}
describe("explicit Ethereum stealth RPC reads and canonical payment discovery", () => {
  it("pins the chain, finalized announcer runtime and token configuration before using RPC data", async () => {
    expect(keccak256(fixture.runtime as Hex)).toBe(STEALTH_ANNOUNCER_HASH);
    for (const patch of [
      { getChainId: vi.fn(async () => 31337) },
      { getCode: vi.fn(async () => "0x6000") },
      { readContract: vi.fn(async () => 18) },
      { getBlock: vi.fn(async () => ({ number: null, hash: null })) },
    ])
      await expect(
        checkedStealthChain(mockRPC(patch).client)
      ).rejects.toThrow();
    const { client, rpc } = mockRPC();
    expect((await checkedStealthChain(client)).number).toBe(20n);
    expect(rpc.getCode).toHaveBeenCalledWith({
      address: STEALTH_ANNOUNCER,
      blockNumber: 20n,
    });
  });
  it("counts only canonical USDC logs to the exact address and rejects false or unfinalized evidence", async () => {
    expect(
      transferredUSDC(
        receipt({
          logs: [
            transfer(),
            transfer(packet.address, 7n),
            transfer(destination),
            transfer(packet.address, 9n, destination),
          ],
        }),
        packet.address
      )
    ).toBe(25_000_007n);
    for (const altered of [
      { status: "reverted" },
      { blockNumber: 21n },
      { transactionHash: hash(999n) },
      { blockHash: hash(999n) },
      { logs: [transfer(destination)] },
    ])
      await expect(
        verifyStealthPayment(
          mockRPC({
            getTransactionReceipt: vi.fn(async () => receipt(altered)),
          }).client,
          packet,
          20n
        )
      ).rejects.toThrow();
    await expect(
      verifyStealthPayment(mockRPC().client, packet, 20n, 1n)
    ).rejects.toThrow("announced USDC");
    const prepared = await prepareStealthAnnouncement(mockRPC().client, packet);
    expect(prepared.args).toEqual([
      1n,
      packet.address,
      packet.ephemeralPublicKey,
      encodeStealthMetadata(packet, 25_000_000n),
    ]);
  });
  it("matches locally, rejects fake payments and never sends private recipient filters or keys in log requests", async () => {
    const foreign = stealthPaymentPacket(
      generateStealthDestination(
        deriveStealthKeys(new Uint8Array(32).fill(8)).metaAddress
      ),
      paymentHash
    );
    const { client, rpc } = mockRPC({
      getLogs: vi.fn(async () => [
        announcement(),
        announcement({
          args: {
            stealthAddress: foreign.address,
            ephemeralPubKey: foreign.ephemeralPublicKey,
            metadata: encodeStealthMetadata(foreign, 25_000_000n),
          },
        }),
        announcement({ removed: true }),
        announcement({ address: destination }),
      ]),
    });
    const onProgress = vi.fn(async () => {});
    const result = await scanStealthAnnouncements({
      client,
      keys,
      fromBlock: 0n,
      assertCurrent: () => {},
      onProgress,
    });
    expect(result?.payments).toEqual([packet]);
    expect(result?.complete).toBe(true);
    expect(onProgress).toHaveBeenCalledOnce();
    expect(rpc.getTransactionReceipt).toHaveBeenCalledOnce();
    expect(rpc.getLogs).toHaveBeenCalledWith(
      expect.objectContaining({
        address: STEALTH_ANNOUNCER,
        args: { schemeId: 1n },
      })
    );
    const parameters = JSON.stringify(rpc.getLogs.mock.calls, (_, value) =>
      typeof value === "bigint" ? value.toString() : value
    );
    for (const secret of [
      keys.spending,
      keys.viewing,
      keys.metaAddress,
      packet.address,
    ])
      expect(parameters).not.toContain(secret);
    const fake = mockRPC({
      getLogs: vi.fn(async () => [announcement()]),
      getTransactionReceipt: vi.fn(async () =>
        receipt({ logs: [transfer(destination)] })
      ),
    });
    expect(
      (
        await scanStealthAnnouncements({
          client: fake.client,
          keys,
          fromBlock: 0n,
          assertCurrent: () => {},
          onProgress: async () => {},
        })
      )?.payments
    ).toEqual([]);
  });
  it("retains partial progress and shrinks failing ranges without claiming a completed scan", async () => {
    const progress = vi.fn(async () => {});
    const { client } = mockRPC({
      getBlock: vi.fn(async ({ blockNumber }: { blockNumber?: bigint }) =>
        block(blockNumber ?? 200_005n)
      ),
    });
    const result = await scanStealthAnnouncements({
      client,
      keys,
      fromBlock: 0n,
      maxQueries: 1,
      assertCurrent: () => {},
      onProgress: progress,
    });
    expect(result?.cursor).toBe(99_999n);
    expect(result?.complete).toBe(false);
    const limited = mockRPC({
      getLogs: vi.fn(
        async ({
          fromBlock,
          toBlock,
        }: {
          fromBlock: bigint;
          toBlock: bigint;
        }) => {
          if (toBlock - fromBlock > 500n) throw new Error("range limit");
          return [];
        }
      ),
      getBlock: vi.fn(async ({ blockNumber }: { blockNumber?: bigint }) =>
        block(blockNumber ?? 1000n)
      ),
    });
    expect(
      (
        await scanStealthAnnouncements({
          client: limited.client,
          keys,
          fromBlock: 0n,
          assertCurrent: () => {},
          onProgress: async () => {},
        })
      )?.complete
    ).toBe(true);
    const failed = mockRPC({
        getLogs: vi.fn(async () => {
          throw new Error("offline");
        }),
      }),
      failedProgress = vi.fn(async () => {});
    await expect(
      scanStealthAnnouncements({
        client: failed.client,
        keys,
        fromBlock: 0n,
        assertCurrent: () => {},
        onProgress: failedProgress,
      })
    ).rejects.toThrow("not advanced");
    expect(failedProgress).not.toHaveBeenCalled();
  });
  it("does not advance past unverifiable matching payments, changed checkpoints, or cancelled sessions", async () => {
    const broken = mockRPC({
      getLogs: vi.fn(async () => [announcement()]),
      getTransactionReceipt: vi.fn(async () => {
        throw new Error("temporarily missing");
      }),
    });
    const onProgress = vi.fn(async () => {});
    await expect(
      scanStealthAnnouncements({
        client: broken.client,
        keys,
        fromBlock: 0n,
        assertCurrent: () => {},
        onProgress,
      })
    ).rejects.toThrow("retained scan range");
    expect(onProgress).not.toHaveBeenCalled();
    await expect(
      scanStealthAnnouncements({
        client: mockRPC().client,
        keys,
        fromBlock: 10n,
        checkpoint: { number: 9n, hash: hash(999n) },
        assertCurrent: () => {},
        onProgress,
      })
    ).rejects.toThrow("checkpoint changed");
    const { client, rpc } = mockRPC();
    await expect(
      scanStealthAnnouncements({
        client,
        keys,
        fromBlock: 0n,
        assertCurrent: () => {
          throw new Error("locked");
        },
        onProgress,
      })
    ).rejects.toThrow("locked");
    expect(rpc.getChainId).not.toHaveBeenCalled();
  });
  it("deduplicates address balances and pins their reads to a finalized block", async () => {
    const { client, rpc } = mockRPC();
    const result = await readStealthBalances(client, [packet, packet]);
    expect(result.balances).toHaveLength(1);
    expect(result.balances[0].tokenBalance).toBe(25_000_000n);
    expect(rpc.getBalance).toHaveBeenCalledWith({
      address: packet.address,
      blockNumber: 20n,
    });
  });
});
describe("reviewed local USDC signing with durable outcomes", () => {
  const quote = (client: PublicClient) =>
    reviewStealthSpend({
      client,
      keys,
      packet,
      to: destination,
      amount: 1_000_000n,
      now: 1000,
    });
  it("requires USDC, ETH for gas and no pending nonce before preparing a review", async () => {
    const nonce = vi.fn(async ({ blockTag }: { blockTag: string }) =>
      blockTag === "pending" ? 1 : 0
    );
    for (const patch of [
      { getBalance: vi.fn(async () => 0n) },
      { getTransactionCount: nonce },
      {
        readContract: vi.fn(
          async ({ functionName }: { functionName: string }) =>
            functionName === "decimals" ? 6 : 0n
        ),
      },
    ])
      await expect(quote(mockRPC(patch).client)).rejects.toThrow();
    await expect(
      reviewStealthSpend({
        client: mockRPC().client,
        keys,
        packet,
        to: packet.address,
        amount: 1n,
      })
    ).rejects.toThrow("different");
  });
  it("persists the exact signed bytes before broadcast, binding chain, token, signer and hash", async () => {
    const { client, rpc } = mockRPC(),
      review = await quote(client);
    let reserved: { txHash: Hex; signed: TransactionSerialized } | undefined;
    const reserve = vi.fn(
      async (txHash: Hex, _review: unknown, signed: Hex) => {
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
        reserved = { txHash, signed: signed as TransactionSerialized };
      }
    );
    const result = await submitStealthSpend({
      client,
      keys,
      packet,
      review,
      now: 1001,
      assertCurrent: () => {},
      reserve,
    });
    expect(result).toEqual({ txHash: reserved!.txHash, outcome: "submitted" });
    expect(keccak256(reserved!.signed)).toBe(result.txHash);
    expect(parseTransaction(reserved!.signed)).toMatchObject({
      chainId: 1,
      to: STEALTH_USDC.toLowerCase(),
      nonce: 0,
    });
    expect(parseTransaction(reserved!.signed).value ?? 0n).toBe(0n);
    expect(
      await recoverTransactionAddress({
        serializedTransaction: reserved!.signed,
      })
    ).toBe(packet.address);
    expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
  });
  it("blocks expired, changed-gas, changed-nonce, locked and failed-reservation sends", async () => {
    for (const mode of [
      "expired",
      "gas",
      "nonce",
      "locked",
      "storage",
      "max-cost",
    ] as const) {
      const { client, rpc } = mockRPC(),
        review = await quote(client),
        reserve = vi.fn(async () => {
          if (mode === "storage") throw new Error("storage unavailable");
        });
      if (mode === "gas") rpc.estimateContractGas.mockResolvedValue(60_000n);
      if (mode === "nonce") rpc.getTransactionCount.mockResolvedValue(1);
      if (mode === "max-cost") {
        rpc.estimateFeesPerGas.mockResolvedValue({
          maxFeePerGas: 2n,
          maxPriorityFeePerGas: 1n,
        });
        rpc.getBalance.mockResolvedValue(1_000_000n);
      }
      await expect(
        submitStealthSpend({
          client,
          keys,
          packet,
          review,
          now: mode === "expired" ? 61_001 : 1001,
          reserve,
          assertCurrent: () => {
            if (mode === "locked") throw new Error("locked");
          },
        })
      ).rejects.toThrow();
      expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
      if (mode !== "storage") expect(reserve).not.toHaveBeenCalled();
    }
  });
  it("retains an ambiguous broadcast and allows only validated, identical-byte replay", async () => {
    const { client, rpc } = mockRPC(),
      review = await quote(client);
    let saved: Parameters<typeof retryStealthSpend>[1];
    rpc.sendRawTransaction.mockRejectedValueOnce(
      new Error("connection lost after send")
    );
    const result = await submitStealthSpend({
      client,
      keys,
      packet,
      review,
      now: 1001,
      assertCurrent: () => {},
      reserve: async (txHash, transfer, signedTransaction) => {
        saved = {
          address: transfer.from,
          txHash,
          nonce: transfer.nonce,
          to: transfer.to,
          amount: transfer.amount.toString(),
          signedTransaction,
        };
      },
    });
    expect(result.outcome).toBe("unknown");
    expect(rpc.sendRawTransaction).toHaveBeenCalledTimes(1);
    await expect(
      retryStealthSpend(client, { ...saved!, amount: "2" }, () => {})
    ).rejects.toThrow("reviewed");
    await expect(
      retryStealthSpend(client, { ...saved!, txHash: hash(0n) }, () => {})
    ).rejects.toThrow("hash");
    await expect(retryStealthSpend(client, saved!, () => {})).resolves.toBe(
      result.txHash
    );
    expect(rpc.sendRawTransaction.mock.calls[0][0]).toEqual(
      rpc.sendRawTransaction.mock.calls[1][0]
    );
  });
  it("reconciles only the requested finalized canonical receipt", async () => {
    expect(await reconcileStealthSpend(mockRPC().client, paymentHash)).toBe(
      "confirmed"
    );
    expect(
      await reconcileStealthSpend(
        mockRPC({
          getTransactionReceipt: vi.fn(async () =>
            receipt({ status: "reverted" })
          ),
        }).client,
        paymentHash
      )
    ).toBe("reverted");
    for (const patch of [
      { blockNumber: 21n },
      { blockHash: hash(77n) },
      { transactionHash: hash(88n) },
    ])
      expect(
        await reconcileStealthSpend(
          mockRPC({ getTransactionReceipt: vi.fn(async () => receipt(patch)) })
            .client,
          paymentHash
        )
      ).toBe("pending");
  });
});
