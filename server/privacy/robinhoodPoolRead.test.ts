import { describe, expect, it } from "vitest";
import {
  createPublicClient,
  custom,
  encodeAbiParameters,
  encodeEventTopics,
  parseAbiParameters,
} from "viem";
import { robinhoodMainnet } from "../../shared/privacy/chains";
import { fetchPoolEvents } from "../../shared/privacy/indexer";
import { networkById } from "../../shared/privacy/networks";
import { V2_ERC20_PROTOCOL } from "../../shared/privacy/protocols";
import { PRIVACY_POOL_V2_ABI } from "../../shared/privacy/v2/abi";

const pool = "0x02845158aef237047B741af64178494fe2757fFA";
const depositor = "0x1111111111111111111111111111111111111111";
const from = 120_779_675n,
  head = from + 4_500_000n;

function rpc(nonce = 7n) {
  const calls: Record<string, unknown>[] = [];
  const base = {
    address: pool,
    blockNumber: "0x" + from.toString(16),
    transactionHash: "0x" + "ab".repeat(32),
    blockHash: "0x" + "cd".repeat(32),
    transactionIndex: "0x0",
    logIndex: "0x0",
    removed: false,
  };
  const deposit = {
    ...base,
    topics: encodeEventTopics({
      abi: PRIVACY_POOL_V2_ABI,
      eventName: "Deposited",
      args: { depositor },
    }),
    data: encodeAbiParameters(
      parseAbiParameters("uint256, uint256, uint256, uint256, uint256, uint32"),
      [11n, 12n, 1_000_000n, 13n, nonce, 0]
    ),
  };
  const client = createPublicClient({
    chain: robinhoodMainnet,
    transport: custom(
      {
        request: async ({ method, params }) => {
          expect(method).toBe("eth_getLogs");
          const filter = (params as Record<string, unknown>[])[0];
          calls.push(filter);
          // The real public RPC rejects OR-topic filters across this range.
          if (Array.isArray(filter.topics) && filter.topics.length > 0)
            throw new Error(
              "only 100000 blocks are allowed; narrow the block range, or send one value per position"
            );
          return [
            deposit,
            {
              ...base,
              logIndex: "0x1",
              topics: ["0x" + "ef".repeat(32)],
              data: "0x",
            },
          ];
        },
      },
      { retryCount: 0 }
    ),
  });
  return { client, calls };
}

describe("Robinhood public pool history", () => {
  it("reads the exact pool across millions of blocks in one request and strictly ignores unknown event signatures", async () => {
    const { client, calls } = rpc();
    const n = networkById(4663)!;
    const events = await fetchPoolEvents(client, pool, from, head, {
      protocol: V2_ERC20_PROTOCOL,
      chunkSize: n.logChunk,
      minChunkSize: n.minLogChunk,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      address: pool,
      fromBlock: "0x" + from.toString(16),
      toBlock: "0x" + head.toString(16),
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "deposit",
      depositor,
      value: 1_000_000n,
      recoveryNonce: 7n,
      blockNumber: from,
      leafIndex: 0,
    });
  });

  it("retains the V2 nonce check after local ABI decoding", async () => {
    const { client } = rpc(0n);
    await expect(
      fetchPoolEvents(client, pool, from, head, {
        protocol: V2_ERC20_PROTOCOL,
        chunkSize: networkById(4663)!.logChunk,
      })
    ).rejects.toThrow("invalid recovery nonce");
  });
});
