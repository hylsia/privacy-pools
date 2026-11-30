/** Explicit-action, direct-RPC stealth discovery and spending. No Hylsia API or background polling. */
import {
  createPublicClient,
  decodeEventLog,
  decodeFunctionData,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  isAddress,
  keccak256,
  parseTransaction,
  recoverTransactionAddress,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type TransactionSerialized,
} from "viem";
import { getPrivacyChain } from "@shared/privacy/chains";
import {
  DEFAULT_STEALTH_SCOPE,
  STEALTH_SCOPES,
  stealthScope,
  stealthScopeForPayment,
  type StealthScopeId,
} from "@shared/privacy/stealthScopes";
import { privateKeyToAccount } from "viem/accounts";
import {
  computeStealthPrivateKey,
  decodeStealthMetadata,
  encodeStealthMetadata,
  matchesStealthDestination,
  STEALTH_ANNOUNCER,
  STEALTH_ANNOUNCER_HASH,
  STEALTH_SCHEME,
  STEALTH_USDC,
  stealthPaymentPacket,
  type StealthKeys,
  type StealthPaymentPacket,
} from "@shared/privacy/stealth";
import { validateRpcUrl } from "./rpcOverride";

export const STEALTH_DEFAULT_RPC = "https://ethereum-rpc.publicnode.com";
export const STEALTH_ANNOUNCER_ABI = parseAbi([
  "event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata)",
  "function announce(uint256 schemeId, address stealthAddress, bytes ephemeralPubKey, bytes metadata)",
]);
function fail(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
class InvalidStealthPayment extends Error {}
function clientScope(client: PublicClient) {
  const scope = Object.values(STEALTH_SCOPES).find(
    scope => scope.chainId === (client.chain?.id ?? 1)
  );
  if (!scope) throw new Error("Unsupported stealth chain");
  return scope;
}
function checkedPacket(client: PublicClient, packet: StealthPaymentPacket) {
  const scope = clientScope(client);
  if (stealthScopeForPayment(packet.chainId, packet.token).id !== scope.id)
    throw new Error("Payment belongs to another network or token");
  return scope;
}
export function stealthRpcClient(
  url: string,
  scopeId: StealthScopeId = DEFAULT_STEALTH_SCOPE
): PublicClient {
  const parsed = validateRpcUrl(url);
  if (!parsed.ok) throw new Error(parsed.error);
  if (
    typeof window !== "undefined" &&
    new URL(parsed.url).origin === window.location.origin
  )
    throw new Error(
      "Choose a direct chain RPC, not the Hylsia application origin"
    );
  return createPublicClient({
    chain: getPrivacyChain(stealthScope(scopeId).chainId),
    transport: http(parsed.url, {
      retryCount: 0,
      timeout: 20_000,
      fetchOptions: {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
      },
    }),
  }) as PublicClient;
}
export async function checkedStealthChain(client: PublicClient) {
  const scope = clientScope(client);
  fail(
    (await client.getChainId()) === scope.chainId,
    `The selected RPC is not ${scope.label}`
  );
  const head = await client.getBlock({ blockTag: "finalized" });
  fail(
    head.number !== null && !!head.hash,
    "The RPC does not provide a finalized chain checkpoint"
  );
  let code: Hex | undefined, decimals: number;
  try {
    [code, decimals] = await Promise.all([
      client.getCode({ address: STEALTH_ANNOUNCER, blockNumber: head.number }),
      client.readContract({
        address: scope.token,
        abi: erc20Abi,
        functionName: "decimals",
        blockNumber: head.number,
      }),
    ]);
  } catch {
    throw new Error(
      "This RPC cannot read finalized contract state. Choose an archive RPC with finalized-state and announcement history support"
    );
  }
  fail(
    code && keccak256(code) === STEALTH_ANNOUNCER_HASH,
    "ERC-5564 announcer code does not match the pinned canonical deployment"
  );
  fail(
    decimals === scope.decimals,
    `${scope.symbol} configuration could not be verified`
  );
  return head as typeof head & { number: bigint; hash: Hex };
}
export function transferredStealthToken(
  receipt: TransactionReceipt,
  address: Address,
  token: Address = STEALTH_USDC
): bigint {
  let amount = 0n;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== token.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: erc20Abi,
        eventName: "Transfer",
        data: log.data,
        topics: log.topics,
        strict: true,
      });
      if (event.args.to.toLowerCase() === address.toLowerCase())
        amount += event.args.value;
    } catch {
      /* Other USDC events carry no payment evidence. */
    }
  }
  return amount;
}
export const transferredUSDC = (
  receipt: TransactionReceipt,
  address: Address
) => transferredStealthToken(receipt, address, STEALTH_USDC);
export async function verifyStealthPayment(
  client: PublicClient,
  packet: StealthPaymentPacket,
  finalized: bigint,
  expectedAmount?: bigint
) {
  const scope = checkedPacket(client, packet);
  fail(
    packet.paymentTxHash,
    "A confirmed payment transaction hash is required for an announcement"
  );
  const receipt = await client.getTransactionReceipt({
    hash: packet.paymentTxHash,
  });
  if (
    receipt.transactionHash.toLowerCase() !==
      packet.paymentTxHash.toLowerCase() ||
    receipt.status !== "success" ||
    receipt.blockNumber > finalized
  )
    throw new InvalidStealthPayment(
      "Payment is missing, reverted or not finalized yet"
    );
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (block.hash !== receipt.blockHash)
    throw new InvalidStealthPayment(
      "Payment receipt is not on the canonical chain"
    );
  const amount = transferredStealthToken(receipt, packet.address, scope.token);
  if (
    !(
      amount > 0n &&
      (expectedAmount === undefined || amount === expectedAmount)
    )
  )
    throw new InvalidStealthPayment(
      `The transaction does not contain the announced ${scope.symbol} payment`
    );
  return { receipt, amount };
}
export interface StealthScanProgress {
  cursor: bigint;
  cursorHash: Hex;
  head: bigint;
  payments: StealthPaymentPacket[];
  complete: boolean;
}
export async function scanStealthAnnouncements(options: {
  client: PublicClient;
  keys: StealthKeys;
  fromBlock: bigint;
  checkpoint?: { number: bigint; hash: Hex };
  assertCurrent: () => void;
  onProgress: (progress: StealthScanProgress) => Promise<void>;
  maxQueries?: number;
}): Promise<StealthScanProgress | null> {
  const { client, keys, assertCurrent } = options;
  const scope = clientScope(client);
  assertCurrent();
  const head = await checkedStealthChain(client);
  if (options.checkpoint) {
    fail(
      options.checkpoint.number <= head.number,
      "RPC finalized head is behind the retained scan checkpoint"
    );
    fail(
      (await client.getBlock({ blockNumber: options.checkpoint.number }))
        .hash === options.checkpoint.hash,
      "Stealth scan checkpoint changed. Restart the scan from your profile's start block"
    );
  }
  let from = options.fromBlock,
    chunk = 100_000n,
    result: StealthScanProgress | null = null;
  fail(from >= 0n && from <= head.number + 1n, "Invalid scan start block");
  let queries = 0;
  while (from <= head.number && queries < (options.maxQueries ?? 24)) {
    assertCurrent();
    const to =
      from + chunk - 1n < head.number ? from + chunk - 1n : head.number;
    let logs;
    queries++;
    try {
      // Every visitor reads the same scheme-wide events. No private key/meta-address/recipient filter leaves the device.
      logs = await client.getLogs({
        address: STEALTH_ANNOUNCER,
        event: STEALTH_ANNOUNCER_ABI[0],
        args: { schemeId: STEALTH_SCHEME },
        fromBlock: from,
        toBlock: to,
        strict: true,
      });
      fail(logs.length < 5_000, "Announcement response is too large");
    } catch {
      if (chunk > 500n) {
        chunk = chunk / 2n;
        continue;
      }
      throw new Error(
        "RPC announcement history is unavailable. Retained progress was not advanced past the failed range"
      );
    }
    const payments: StealthPaymentPacket[] = [];
    for (const log of logs) {
      assertCurrent();
      if (
        log.removed ||
        log.blockNumber === null ||
        log.blockNumber < from ||
        log.blockNumber > to ||
        !log.transactionHash ||
        log.address.toLowerCase() !== STEALTH_ANNOUNCER.toLowerCase()
      )
        continue;
      const metadata = decodeStealthMetadata(log.args.metadata, scope.id);
      if (!metadata) continue;
      let packet: StealthPaymentPacket;
      try {
        packet = stealthPaymentPacket(
          {
            address: log.args.stealthAddress,
            ephemeralPublicKey: log.args.ephemeralPubKey,
            viewTag: metadata.viewTag,
          },
          metadata.paymentTxHash ?? log.transactionHash,
          scope.id
        );
      } catch {
        continue;
      }
      if (!matchesStealthDestination(keys, packet)) continue;
      // Fake announcements are free to publish: validate the actual canonical token payment before accepting one.
      try {
        const payment = await verifyStealthPayment(
          client,
          packet,
          head.number,
          metadata.amount
        );
        if (payment.receipt.blockNumber <= log.blockNumber)
          payments.push(packet);
      } catch (error) {
        if (!(error instanceof InvalidStealthPayment))
          throw new Error(
            "A matching announcement could not be verified by this RPC. Retry the retained scan range or use recovery import"
          );
        // A definitively unrelated/reverted payment is not accepted as incoming money.
      }
    }
    assertCurrent();
    const end = await client.getBlock({ blockNumber: to });
    fail(end.hash, "Scan checkpoint hash is unavailable");
    result = {
      cursor: to,
      cursorHash: end.hash,
      head: head.number,
      payments,
      complete: to === head.number,
    };
    await options.onProgress(result);
    from = to + 1n;
    if (chunk < 100_000n) chunk *= 2n;
  }
  return result;
}
export async function readStealthBalances(
  client: PublicClient,
  packets: readonly StealthPaymentPacket[]
) {
  const scope = clientScope(client);
  for (const packet of packets) checkedPacket(client, packet);
  const head = await checkedStealthChain(client);
  const unique = [
    ...new Map(
      packets.map(packet => [packet.address.toLowerCase(), packet])
    ).values(),
  ];
  fail(unique.length <= 500, "Too many stealth payments");
  const balances: {
    packet: StealthPaymentPacket;
    tokenBalance: bigint;
    eth: bigint;
  }[] = [];
  for (const packet of unique) {
    const [tokenBalance, eth] = await Promise.all([
      client.readContract({
        address: scope.token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [packet.address],
        blockNumber: head.number,
      }),
      client.getBalance({ address: packet.address, blockNumber: head.number }),
    ]);
    balances.push({ packet, tokenBalance, eth });
  }
  return { head: head.number, balances };
}
export async function prepareStealthAnnouncement(
  client: PublicClient,
  packet: StealthPaymentPacket
) {
  const head = await checkedStealthChain(client);
  const payment = await verifyStealthPayment(client, packet, head.number);
  return {
    address: STEALTH_ANNOUNCER,
    abi: STEALTH_ANNOUNCER_ABI,
    functionName: "announce" as const,
    args: [
      STEALTH_SCHEME,
      packet.address,
      packet.ephemeralPublicKey,
      encodeStealthMetadata(packet, payment.amount),
    ] as const,
    amount: payment.amount,
  };
}

export interface StealthSpendReview {
  scopeId: StealthScopeId;
  from: Address;
  to: Address;
  amount: bigint;
  nonce: number;
  gas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  reviewedAt: number;
}
export async function reviewStealthSpend(options: {
  client: PublicClient;
  keys: StealthKeys;
  packet: StealthPaymentPacket;
  to: string;
  amount: bigint;
  now?: number;
}): Promise<StealthSpendReview> {
  const { client, keys, packet, amount } = options;
  const scope = checkedPacket(client, packet);
  fail(
    isAddress(options.to) && options.to.toLowerCase() !== zeroAddress,
    "Enter a valid transfer destination"
  );
  const to = getAddress(options.to);
  fail(
    to.toLowerCase() !== packet.address.toLowerCase(),
    "Choose a different transfer destination"
  );
  fail(
    amount > 0n && amount < 2n ** 256n,
    `Enter a positive ${scope.symbol} transfer amount`
  );
  computeStealthPrivateKey(keys, packet);
  const head = await checkedStealthChain(client);
  const [balance, eth, latestNonce, nonce, fees, estimate] = await Promise.all([
    client.readContract({
      address: scope.token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [packet.address],
      blockNumber: head.number,
    }),
    client.getBalance({ address: packet.address }),
    client.getTransactionCount({ address: packet.address, blockTag: "latest" }),
    client.getTransactionCount({
      address: packet.address,
      blockTag: "pending",
    }),
    client.estimateFeesPerGas({
      chain: getPrivacyChain(scope.chainId),
      type: "eip1559",
    }),
    client.estimateContractGas({
      account: packet.address,
      address: scope.token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [to, amount],
    }),
  ]);
  fail(
    nonce === latestNonce,
    "A transaction is already pending from this stealth address. Reconcile it before sending again"
  );
  fail(
    amount <= balance,
    `Amount exceeds the finalized ${scope.symbol} balance`
  );
  const gas = (estimate * 120n + 99n) / 100n;
  fail(
    fees.maxFeePerGas > 0n &&
      fees.maxPriorityFeePerGas >= 0n &&
      fees.maxPriorityFeePerGas <= fees.maxFeePerGas,
    "RPC returned invalid gas fees"
  );
  fail(
    eth >= gas * fees.maxFeePerGas,
    "This stealth address needs ETH for transfer gas. Funding it from a linked wallet reveals a connection"
  );
  return {
    scopeId: scope.id,
    from: packet.address,
    to,
    amount,
    nonce,
    gas,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    reviewedAt: options.now ?? Date.now(),
  };
}
export async function submitStealthSpend(options: {
  client: PublicClient;
  keys: StealthKeys;
  packet: StealthPaymentPacket;
  review: StealthSpendReview;
  assertCurrent: () => void;
  reserve: (
    hash: Hex,
    review: StealthSpendReview,
    signedTransaction: Hex
  ) => Promise<void>;
  now?: number;
}): Promise<{ txHash: Hex; outcome: "submitted" | "unknown" }> {
  const { client, review, assertCurrent } = options;
  const scope = checkedPacket(client, options.packet);
  fail(
    review.scopeId === scope.id,
    "Transfer network or token changed after review"
  );
  assertCurrent();
  fail(
    Number.isSafeInteger(review.nonce) &&
      review.nonce >= 0 &&
      review.gas > 0n &&
      review.maxFeePerGas > 0n &&
      review.maxPriorityFeePerGas >= 0n &&
      review.maxPriorityFeePerGas <= review.maxFeePerGas,
    "Transfer review contains invalid gas or nonce values"
  );
  const age = (options.now ?? Date.now()) - review.reviewedAt;
  fail(
    age >= 0 && age <= 60_000,
    "Transfer review expired. Review it again before signing"
  );
  fail(
    review.from.toLowerCase() === options.packet.address.toLowerCase(),
    "Transfer address changed after review"
  );
  const account = privateKeyToAccount(
    computeStealthPrivateKey(options.keys, options.packet)
  );
  // Recheck availability without increasing any reviewed gas limit/fee or changing its destination.
  const fresh = await reviewStealthSpend({
    ...options,
    to: review.to,
    amount: review.amount,
  });
  fail(
    fresh.nonce === review.nonce &&
      fresh.gas <= review.gas &&
      fresh.maxFeePerGas <= review.maxFeePerGas &&
      fresh.maxPriorityFeePerGas <= review.maxPriorityFeePerGas,
    "Nonce or gas requirements changed. Review the transfer again"
  );
  fail(
    (await client.getBalance({ address: review.from })) >=
      review.gas * review.maxFeePerGas,
    "ETH no longer covers the reviewed maximum gas cost. Review again"
  );
  assertCurrent();
  const freshAge = (options.now ?? Date.now()) - review.reviewedAt;
  fail(
    freshAge >= 0 && freshAge <= 60_000,
    "Transfer review expired while checking the chain. Review it again before signing"
  );
  const signed = await account.signTransaction({
    chainId: scope.chainId,
    type: "eip1559",
    to: scope.token,
    value: 0n,
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "transfer",
      args: [review.to, review.amount],
    }),
    nonce: review.nonce,
    gas: review.gas,
    maxFeePerGas: review.maxFeePerGas,
    maxPriorityFeePerGas: review.maxPriorityFeePerGas,
  });
  const txHash = keccak256(signed);
  // Store the known signed hash before the first send; an unanswered RPC must never cause a second transfer.
  await options.reserve(txHash, review, signed);
  assertCurrent();
  try {
    const returned = await client.sendRawTransaction({
      serializedTransaction: signed,
    });
    return {
      txHash,
      outcome:
        returned.toLowerCase() === txHash.toLowerCase()
          ? "submitted"
          : "unknown",
    };
  } catch {
    return { txHash, outcome: "unknown" };
  }
}
/** Explicit replay of identical signed bytes only. No new nonce, fee bump or destination can be introduced. */
export async function retryStealthSpend(
  client: PublicClient,
  pending: {
    address: string;
    txHash: string;
    nonce: number;
    to: string;
    amount: string;
    signedTransaction: string;
  },
  assertCurrent: () => void
) {
  const scope = clientScope(client);
  const signed = pending.signedTransaction as TransactionSerialized;
  fail(
    keccak256(signed) === pending.txHash,
    "Saved transfer hash does not match its signed bytes"
  );
  const transaction = parseTransaction(signed);
  const call = decodeFunctionData({ abi: erc20Abi, data: transaction.data! });
  fail(
    transaction.chainId === scope.chainId &&
      transaction.to?.toLowerCase() === scope.token.toLowerCase() &&
      (transaction.value ?? 0n) === 0n &&
      transaction.nonce === pending.nonce &&
      call.functionName === "transfer" &&
      call.args[0].toLowerCase() === pending.to.toLowerCase() &&
      call.args[1] === BigInt(pending.amount) &&
      (
        await recoverTransactionAddress({ serializedTransaction: signed })
      ).toLowerCase() === pending.address.toLowerCase(),
    "Saved transfer does not match its reviewed destination, amount or signer"
  );
  await checkedStealthChain(client);
  assertCurrent();
  const returned = await client.sendRawTransaction({
    serializedTransaction: signed,
  });
  fail(
    returned.toLowerCase() === pending.txHash.toLowerCase(),
    "RPC returned a different hash. Keep this transfer pending and reconcile the saved hash"
  );
  return returned;
}
export async function reconcileStealthSpend(
  client: PublicClient,
  txHash: Hex
): Promise<"pending" | "confirmed" | "reverted"> {
  const head = await checkedStealthChain(client);
  try {
    const receipt = await client.getTransactionReceipt({ hash: txHash });
    if (receipt.transactionHash.toLowerCase() !== txHash.toLowerCase())
      return "pending";
    if (
      receipt.blockNumber > head.number ||
      (await client.getBlock({ blockNumber: receipt.blockNumber })).hash !==
        receipt.blockHash
    )
      return "pending";
    return receipt.status === "success" ? "confirmed" : "reverted";
  } catch {
    return "pending";
  }
}
