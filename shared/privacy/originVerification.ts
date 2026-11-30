/** Historical verification through a caller-selected Ethereum reader. No Hylsia APIs or secret inputs. */
import {
  decodeEventLog,
  decodeFunctionData,
  encodeFunctionData,
  keccak256,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import deployment from "../../contracts/deployments/erc20/1-usdc.json";
import { PRIVACY_POOL_V2_ERC20_ABI } from "./v2/abi";
import { computeContext } from "./context";
import { checkRoot, parseRecipe } from "./screening";
import type { PoolEvent } from "./types";
import {
  ORIGIN_POOL,
  ORIGIN_ASSET,
  OriginError,
  originAssert,
  parseOriginCertificate,
  parseOriginPayload,
  verifyOriginAttestation,
  validateOriginChallenge,
  type OriginPayload,
  type OriginCertificate,
  type OriginChallenge,
} from "./originCertificate";

export type OriginStep = {
  label: string;
  status: "passed" | "failed" | "incomplete" | "unsupported";
  detail: string;
};
export type OriginProgress = (step: OriginStep) => void;
const abi = [
  ...PRIVACY_POOL_V2_ERC20_ABI,
  ...parseAbi(["function WITHDRAW_VERIFIER() view returns (address)"]),
] as const;
type RawLog = {
  address: Address;
  data: Hex;
  topics: readonly Hex[];
  blockNumber: bigint | null;
  blockHash: Hex | null;
  transactionHash: Hex | null;
  transactionIndex: number | null;
  logIndex: number | null;
  removed?: boolean;
};
type Position = {
  blockNumber: bigint;
  transactionIndex: number;
  logIndex: number;
  blockHash: Hex;
  txHash: Hex;
};
type HistoricalEvent = Position & { name: string; args: Record<string, any> };
const lower = (a: string) => a.toLowerCase();
const before = (
  a: Position,
  b: Pick<Position, "blockNumber" | "transactionIndex" | "logIndex">
) =>
  a.blockNumber < b.blockNumber ||
  (a.blockNumber === b.blockNumber &&
    (a.transactionIndex < b.transactionIndex ||
      (a.transactionIndex === b.transactionIndex && a.logIndex < b.logIndex)));
const ordered = (a: Position, b: Position) =>
  before(a, b) ? -1 : before(b, a) ? 1 : 0;
function event(log: RawLog): HistoricalEvent | null {
  originAssert(
    lower(log.address) === ORIGIN_POOL &&
      !log.removed &&
      log.blockNumber !== null &&
      log.blockHash !== null &&
      log.transactionHash !== null &&
      log.transactionIndex !== null &&
      log.logIndex !== null,
    "Pool history has incomplete or removed log positions.",
    "incomplete"
  );
  try {
    const d = decodeEventLog({
      abi,
      data: log.data,
      topics: log.topics as [Hex, ...Hex[]],
      strict: true,
    });
    return {
      name: d.eventName,
      args: d.args as Record<string, any>,
      blockNumber: log.blockNumber,
      blockHash: log.blockHash,
      txHash: log.transactionHash,
      transactionIndex: log.transactionIndex,
      logIndex: log.logIndex,
    };
  } catch {
    throw new OriginError(
      "incomplete",
      "A pool log could not be decoded with the pinned ABI."
    );
  }
}
function asPoolEvent(e: HistoricalEvent): PoolEvent | null {
  const a = e.args,
    base = {
      blockNumber: e.blockNumber,
      txHash: e.txHash,
      logIndex: e.logIndex,
    };
  if (e.name === "Deposited")
    return {
      kind: "deposit",
      depositor: a.depositor,
      commitment: a.commitment,
      label: a.label,
      value: a.value,
      precommitment: a.precommitment,
      recoveryNonce: a.recoveryNonce,
      leafIndex: a.leafIndex,
      ...base,
    };
  if (e.name === "Withdrawn")
    return {
      kind: "withdraw",
      recipient: a.recipient,
      relayer: a.relayer,
      value: a.value,
      fee: a.fee,
      spentNullifier: a.spentNullifier,
      newCommitment: a.newCommitment,
      leafIndex: a.leafIndex,
      ...base,
    };
  if (e.name === "Ragequit")
    return {
      kind: "ragequit",
      ragequitter: a.ragequitter,
      commitment: a.commitment,
      label: a.label,
      value: a.value,
      ...base,
    };
  if (e.name === "ASPRootUpdated")
    return { kind: "asproot", root: a.root, cid: a.cid, ...base };
  return null;
}
async function history(
  client: PublicClient,
  to: bigint
): Promise<HistoricalEvent[]> {
  const out: HistoricalEvent[] = [];
  let cursor = BigInt(deployment.deployBlock),
    size = 10_000n;
  while (cursor <= to) {
    const end = cursor + size - 1n < to ? cursor + size - 1n : to;
    try {
      const logs = await client.getLogs({
        address: ORIGIN_POOL,
        fromBlock: cursor,
        toBlock: end,
      });
      for (const log of logs) {
        const e = event(log);
        if (e) out.push(e);
      }
      cursor = end + 1n;
    } catch (e) {
      if (e instanceof OriginError || size <= 64n) throw e;
      size /= 2n;
    }
  }
  out.sort(ordered);
  const keys = out.map(e => `${e.blockNumber}:${e.logIndex}`);
  originAssert(
    new Set(keys).size === keys.length,
    "RPC returned duplicate or ambiguous history.",
    "incomplete"
  );
  return out;
}
const pass = (
  onStep: OriginProgress | undefined,
  label: string,
  detail: string
) => onStep?.({ label, detail, status: "passed" });

/** Hard-coded production scope. No URL/config can replace deployment pins or inject a different pool. */
export async function readOriginPayload(
  client: PublicClient,
  hash: Hex,
  onStep?: OriginProgress
): Promise<OriginPayload> {
  try {
    originAssert(
      /^0x[0-9a-fA-F]{64}$/.test(hash),
      "Enter a valid withdrawal transaction hash."
    );
    originAssert(
      (await client.getChainId()) === 1,
      "The selected RPC is not Ethereum Mainnet."
    );
    const tx = await client.getTransaction({ hash }),
      receipt = await client.getTransactionReceipt({ hash });
    originAssert(
      receipt.status === "success",
      "The transaction failed or is not a confirmed withdrawal."
    );
    originAssert(
      tx.to && lower(tx.to) === ORIGIN_POOL,
      "Only direct calls to the Ethereum USDC pool are supported.",
      "unsupported"
    );
    originAssert(
      tx.blockNumber !== null &&
        tx.blockHash &&
        tx.transactionIndex !== null &&
        tx.blockNumber >= BigInt(deployment.deployBlock),
      "Withdrawal is pending or predates this pool."
    );
    originAssert(
      lower(tx.hash) === lower(hash) &&
        lower(receipt.transactionHash) === lower(hash) &&
        receipt.blockNumber === tx.blockNumber &&
        lower(receipt.blockHash) === lower(tx.blockHash) &&
        receipt.transactionIndex === tx.transactionIndex,
      "Transaction and receipt positions disagree."
    );
    const block = await client.getBlock({ blockNumber: tx.blockNumber });
    const finalized = await client.getBlock({ blockTag: "finalized" });
    originAssert(
      block.hash &&
        block.number === tx.blockNumber &&
        lower(block.hash) === lower(tx.blockHash),
      "Withdrawal block is not canonical."
    );
    originAssert(
      finalized.number !== null &&
        finalized.hash &&
        finalized.number >= tx.blockNumber,
      "Withdrawal is not finalized on this RPC.",
      "incomplete"
    );
    let decoded;
    try {
      decoded = decodeFunctionData({ abi, data: tx.input });
    } catch {
      throw new OriginError(
        "unsupported",
        "Transaction does not decode as a supported pool action."
      );
    }
    if (decoded.functionName === "ragequit")
      throw new OriginError(
        "failed",
        "This transaction is a public exit (ragequit), not an association-set withdrawal."
      );
    originAssert(
      decoded.functionName === "withdraw",
      "Transaction is not a private withdrawal."
    );
    const [w, proof, signals] = decoded.args;
    originAssert(
      encodeFunctionData({
        abi,
        functionName: "withdraw",
        args: [w, proof, signals],
      }).toLowerCase() === tx.input.toLowerCase(),
      "Withdrawal calldata is not canonical."
    );
    const ownLogs = receipt.logs
      .filter(l => lower(l.address) === ORIGIN_POOL)
      .map(l => event(l)!);
    const withdrawals = ownLogs.filter(e => e.name === "Withdrawn");
    originAssert(
      withdrawals.length === 1,
      "The receipt must contain exactly one matching private withdrawal."
    );
    const withdrawal = withdrawals[0],
      a = withdrawal.args;
    originAssert(
      withdrawal.blockNumber === tx.blockNumber &&
        withdrawal.transactionIndex === tx.transactionIndex &&
        lower(withdrawal.blockHash) === lower(tx.blockHash) &&
        lower(withdrawal.txHash) === lower(hash),
      "Withdrawal event locator disagrees with its receipt."
    );
    originAssert(
      lower(a.recipient) === lower(w.recipient) &&
        lower(a.relayer) === lower(w.relayer) &&
        a.value === signals[2] &&
        a.fee === w.fee &&
        a.spentNullifier === signals[1] &&
        a.newCommitment === signals[0],
      "Withdrawal calldata, public signals and event disagree."
    );
    originAssert(
      signals[2] > 0n &&
        w.fee <= signals[2] &&
        (w.deadline === 0n || w.deadline >= block.timestamp) &&
        (w.fee === 0n || lower(w.relayer) !== zeroAddress),
      "Withdrawal value, fee or deadline is invalid."
    );
    originAssert(
      signals[5] === computeContext(BigInt(deployment.scope), w),
      "Withdrawal context does not match the fixed pool and recipient."
    );
    pass(
      onStep,
      "Withdrawal and finality",
      "Successful direct private withdrawal; calldata, event, context and finalized block match."
    );

    const checkIdentity = async (at: bigint) => {
      const code = await client.getCode({
        address: ORIGIN_POOL,
        blockNumber: at,
      });
      originAssert(
        code && keccak256(code) === deployment.runtimeCodeHash,
        "Pool runtime does not match the pinned deployment."
      );
      const read = <
        T extends "ASSET" | "SCOPE" | "PROTOCOL_VERSION" | "WITHDRAW_VERIFIER",
      >(
        functionName: T
      ) =>
        client.readContract({
          address: ORIGIN_POOL,
          abi,
          functionName,
          blockNumber: at,
        });
      originAssert(
        lower((await read("ASSET")) as string) === ORIGIN_ASSET &&
          (await read("SCOPE")) === BigInt(deployment.scope) &&
          (await read("PROTOCOL_VERSION")) === "hylsia-pp-v2-erc20",
        "Pool asset, scope or protocol is incorrect."
      );
      const verifier = (await read("WITHDRAW_VERIFIER")) as Address;
      const vCode = await client.getCode({
        address: verifier,
        blockNumber: at,
      });
      originAssert(
        lower(verifier) === lower(deployment.withdrawVerifier) &&
          vCode &&
          keccak256(vCode) === deployment.verifierCodeHash.withdraw,
        "Withdrawal verifier does not match the pinned deployment."
      );
    };
    await checkIdentity(tx.blockNumber);
    pass(
      onStep,
      "Deployment identity",
      "Pool runtime, token, scope, protocol and withdrawal verifier match fixed release pins."
    );
    const events = await history(client, tx.blockNumber);
    const start = {
      blockNumber: tx.blockNumber,
      transactionIndex: tx.transactionIndex,
      logIndex: -1,
    };
    const earlier = events.filter(e => before(e, start));
    const posts = earlier.filter(e => e.name === "ASPRootUpdated");
    const ring = posts.slice(-16); // Duplicate publications count as separate ring slots.
    const publication = [...ring]
      .reverse()
      .find(e => e.args.root === signals[4]);
    originAssert(
      publication,
      "The withdrawal ASP root is absent from its historical 16-publication ring."
    );
    // Cross-check the log-derived ring against archival state at the parent block.
    const parent = tx.blockNumber - 1n;
    const parentPosts = posts.filter(e => e.blockNumber <= parent).slice(-16);
    const parentRootValues = parentPosts
      .map(e => e.args.root as bigint)
      .sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    const stored: bigint[] = [];
    for (let i = 0; i < 16; i++) {
      const root = await client.readContract({
        address: ORIGIN_POOL,
        abi,
        functionName: "aspRoots",
        args: [BigInt(i)],
        blockNumber: parent,
      });
      if (root !== 0n) stored.push(root);
    }
    stored.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    originAssert(
      stored.length === parentRootValues.length &&
        stored.every((v, i) => v === parentRootValues[i]),
      "ASP log history does not match archival ring state.",
      "incomplete"
    );
    const publicationReceipt = await client.getTransactionReceipt({
      hash: publication.txHash,
    });
    const pubBlock = await client.getBlock({
      blockNumber: publication.blockNumber,
    });
    originAssert(
      publicationReceipt.status === "success" &&
        publicationReceipt.blockNumber === publication.blockNumber &&
        lower(publicationReceipt.transactionHash) ===
          lower(publication.txHash) &&
        publicationReceipt.transactionIndex === publication.transactionIndex &&
        pubBlock.hash &&
        lower(pubBlock.hash) === lower(publication.blockHash) &&
        lower(publicationReceipt.blockHash) === lower(publication.blockHash),
      "Root publication receipt or canonical block does not match."
    );
    const pubLog = publicationReceipt.logs
      .filter(
        l =>
          lower(l.address) === ORIGIN_POOL &&
          l.logIndex === publication.logIndex
      )
      .map(l => event(l)!);
    originAssert(
      pubLog.length === 1 &&
        pubLog[0].name === "ASPRootUpdated" &&
        pubLog[0].args.root === publication.args.root &&
        pubLog[0].args.cid === publication.args.cid,
      "Root publication record differs from its receipt."
    );
    await checkIdentity(publication.blockNumber);
    pass(
      onStep,
      "Historical ASP acceptance",
      "Root was accepted at withdrawal entry; duplicate posts and same-block transaction order are preserved."
    );

    const roles = events.filter(
      e => e.name === "ASPPostmanUpdated" && before(e, publication)
    );
    originAssert(
      roles.length &&
        roles[0].blockNumber === BigInt(deployment.deployBlock) &&
        lower(roles[0].args.postman) === lower(deployment.aspPostman),
      "Initial publisher role history is missing.",
      "incomplete"
    );
    const publisher = roles[roles.length - 1].args.postman as Address;
    let archivalPublisher =
      publication.blockNumber === BigInt(deployment.deployBlock)
        ? (deployment.aspPostman as Address)
        : await client.readContract({
            address: ORIGIN_POOL,
            abi,
            functionName: "aspPostman",
            blockNumber: publication.blockNumber - 1n,
          });
    for (const role of roles.filter(
      e => e.blockNumber === publication.blockNumber
    ))
      archivalPublisher = role.args.postman;
    originAssert(
      lower(archivalPublisher) === lower(publisher),
      "Publisher event history and archival role disagree.",
      "incomplete"
    );
    pass(
      onStep,
      "Authorized historical publisher",
      "Publisher role reconstructed at publication, independent of today's owner/publisher or transaction origin."
    );

    const cid = publication.args.cid as string,
      recipe = parseRecipe(cid);
    originAssert(
      recipe && recipe.version === 1,
      "This certificate version supports screening policy v1 only.",
      "unsupported"
    );
    const prefix = events.filter(
      e =>
        before(e, publication) ||
        (e.blockNumber === publication.blockNumber &&
          e.logIndex === publication.logIndex)
    );
    const poolEvents = prefix
      .map(asPoolEvent)
      .filter((e): e is PoolEvent => e !== null);
    const rootCheck = checkRoot({
      root: publication.args.root,
      cid,
      events: poolEvents,
      at: publication,
    });
    originAssert(
      rootCheck.status === "verified",
      rootCheck.status === "unknown"
        ? "Pool history is incomplete for rebuilding this recipe."
        : "The historical screening recipe does not rebuild to its published root.",
      rootCheck.status === "unknown"
        ? "incomplete"
        : rootCheck.status === "outdated"
          ? "unsupported"
          : "failed"
    );
    originAssert(
      recipe.asOfBlock !== null &&
        recipe.asOfTime !== null &&
        recipe.asOfBlock <= publication.blockNumber,
      "Recipe snapshot is missing or in the future."
    );
    const snapshot = await client.getBlock({ blockNumber: recipe.asOfBlock });
    originAssert(
      snapshot.timestamp === BigInt(recipe.asOfTime),
      "Recipe snapshot timestamp does not match the chain."
    );
    pass(
      onStep,
      "Root membership recipe matches",
      "Policy-v1 member list rebuilds to the root. Operator exclusion reasons and completeness are not independently audited."
    );
    const recipientCode = await client.getCode({
      address: w.recipient,
      blockNumber: finalized.number,
    });
    originAssert(
      !recipientCode || recipientCode === "0x",
      "Contract/delegated recipients require unsupported contract-signature attestation.",
      "unsupported"
    );
    // Recheck canonical hashes after the potentially long historical scan.
    originAssert(
      (await client.getBlock({ blockNumber: block.number! })).hash ===
        block.hash &&
        (await client.getBlock({ blockNumber: pubBlock.number! })).hash ===
          pubBlock.hash,
      "Canonical blocks changed while checking history.",
      "incomplete"
    );
    const position = (e: Position, timestamp: bigint) => ({
      transactionHash: e.txHash,
      transactionIndex: e.transactionIndex,
      logIndex: e.logIndex,
      blockNumber: e.blockNumber.toString(),
      blockHash: e.blockHash,
      blockTimestamp: timestamp.toString(),
    });
    return parseOriginPayload({
      chainId: 1,
      pool: ORIGIN_POOL,
      protocol: "hylsia-pp-v2-erc20",
      asset: ORIGIN_ASSET,
      assetDecimals: 6,
      action: "private-withdrawal",
      withdrawal: {
        ...position(withdrawal, block.timestamp),
        recipient: w.recipient,
        relayer: w.relayer,
        grossBaseUnits: signals[2].toString(),
        feeBaseUnits: w.fee.toString(),
        deadline: w.deadline.toString(),
      },
      asp: {
        root: signals[4].toString(),
        publication: {
          ...position(publication, pubBlock.timestamp),
          publisher,
        },
        record: { encoding: "hylsia-asp-recipe", policyVersion: 1, cid },
      },
    });
  } catch (error) {
    if (error instanceof OriginError) throw error;
    // RPC/provider error messages may echo URL credentials, calldata or imported content. Never propagate them.
    throw new OriginError(
      "incomplete",
      "The selected RPC did not provide the required canonical history or archival reads. Choose a suitable Ethereum RPC and retry."
    );
  }
}

export interface OriginNonceLedger {
  consume(challenge: OriginChallenge): Promise<boolean>;
}
export async function verifyOriginCertificate(options: {
  certificate: unknown;
  expectedChallenge: OriginChallenge;
  client: PublicClient;
  ledger: OriginNonceLedger;
  onStep?: OriginProgress;
  now?: () => number;
}): Promise<OriginCertificate> {
  const c = parseOriginCertificate(options.certificate);
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  await verifyOriginAttestation(c, options.expectedChallenge, now());
  pass(
    options.onStep,
    "Recipient signature and expected challenge",
    "The full certificate is signed by the recipient for your independent challenge."
  );
  const actual = await readOriginPayload(
    options.client,
    c.payload.withdrawal.transactionHash,
    options.onStep
  );
  originAssert(
    JSON.stringify(c.payload) === JSON.stringify(actual),
    "Certificate fields differ from canonical withdrawal or publication evidence."
  );
  validateOriginChallenge(options.expectedChallenge, now());
  originAssert(
    await options.ledger.consume(options.expectedChallenge),
    "This challenge has already been accepted. Issue a new nonce."
  );
  pass(
    options.onStep,
    "Single-use challenge accepted",
    "Nonce consumed atomically on this verifier device. Other devices must share their own ledger."
  );
  return c;
}
