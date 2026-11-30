import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  moneroAddressShape,
  parseXmr,
  type MoneroNetwork,
  type MoneroSnapshot,
  type MoneroTransfer,
} from "../../shared/monero";
import {
  publicReview,
  recordSchema,
  type MoneroJournal,
  type MoneroRecord,
} from "./journal";
import { MoneroError, MoneroRpcFault, type MoneroRpc } from "./rpc";

const atomic = z
  .string()
  .regex(/^(0|[1-9]\d{0,19})$/)
  .refine(value => BigInt(value) < 2n ** 64n);
const count = z
  .string()
  .regex(/^(0|[1-9]\d{0,14})$/)
  .transform(Number);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const address = z
  .string()
  .refine(moneroAddressShape, "Enter a full Monero address");
const infoSchema = z.object({
  address,
  network_type: z.enum(["Mainnet", "Testnet", "Stagenet"]),
  wallet_type: z.string().max(40),
  wallet_block_height: count,
  daemon_block_height: count,
});
const balanceSchema = z.object({
  balance: atomic,
  unlocked_balance: atomic,
  blocks_to_unlock: count.optional(),
});
export const moneroPrepareSchema = z
  .object({ address, amount: z.string().max(32) })
  .strict();
export const moneroConfirmSchema = z
  .object({ id: hash, confirmed: z.literal(true) })
  .strict();
export const moneroIdSchema = z.object({ id: hash }).strict();

/** One user's local wallet, account 0. No seed, wallet-password, key export or arbitrary-RPC operation. */
export class MoneroService {
  private sessions = new Map<string, { address: string; touched: number }>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private rpc: MoneroRpc,
    private journal: MoneroJournal,
    readonly network: MoneroNetwork,
    private now = Date.now,
    private daemon?: MoneroRpc
  ) {}
  exclusive<T>(work: () => Promise<T>): Promise<T> {
    const task = this.queue.catch(() => undefined).then(work);
    this.queue = task;
    return task;
  }
  private session(token: string): string {
    const session = this.sessions.get(token);
    if (!session || this.now() - session.touched > 15 * 60_000) {
      this.sessions.delete(token);
      throw new MoneroError(
        "Connect the local Monero wallet again; this session expired",
        401
      );
    }
    session.touched = this.now();
    return session.address;
  }
  private async validateAddress(value: string) {
    if (!moneroAddressShape(value))
      throw new MoneroError(
        "Enter a full Monero address; aliases are not supported"
      );
    const validation = await this.rpc.call("validate_address", {
      address: value,
      any_net_type: true,
      allow_openalias: false,
    });
    if (
      validation.valid !== true ||
      validation.nettype !== this.network ||
      validation.openalias_address
    )
      throw new MoneroError(
        "The address is invalid or belongs to a different Monero network"
      );
  }
  private async snapshotFor(expectedAddress?: string): Promise<MoneroSnapshot> {
    let info: z.infer<typeof infoSchema>;
    try {
      info = infoSchema.parse(await this.rpc.call("get_wallet_info"));
    } catch (error) {
      if (
        !(error instanceof MoneroRpcFault) ||
        error.code !== -32601 ||
        !this.daemon
      )
        throw error;
      // Stable 0.18.x lacks get_wallet_info. Read only the established wallet/daemon methods instead.
      const wallet = z.object({ address }).parse(
        await this.rpc.call("get_address", {
          account_index: 0,
          address_index: [0],
        })
      );
      const height = z
        .object({ height: count })
        .parse(await this.rpc.call("get_height"));
      const node = z
        .object({
          nettype: z.enum(["mainnet", "stagenet", "testnet"]),
          height: count,
          synchronized: z.boolean(),
        })
        .parse(await this.daemon.call("get_info"));
      if (node.nettype !== this.network)
        throw new MoneroError(
          "The daemon is connected to a different Monero network",
          409
        );
      info = {
        address: wallet.address,
        network_type: (
          {
            mainnet: "Mainnet",
            stagenet: "Stagenet",
            testnet: "Testnet",
          } as const
        )[node.nettype],
        wallet_type: node.synchronized ? "Wallet RPC" : "Syncing wallet",
        wallet_block_height: height.height,
        daemon_block_height: node.height,
      };
    }
    if (
      info.network_type.toLowerCase() !== this.network ||
      (expectedAddress && expectedAddress !== info.address)
    )
      throw new MoneroError(
        "The Monero wallet or network changed. Reconnect before continuing",
        409
      );
    await this.validateAddress(info.address);
    const balance = balanceSchema.parse(
      await this.rpc.call("get_balance", {
        account_index: 0,
        all_accounts: false,
      })
    );
    if (BigInt(balance.unlocked_balance) > BigInt(balance.balance))
      throw new MoneroError("Invalid wallet balance", 502);
    const record = this.journal.read();
    if (
      record &&
      (record.walletAddress !== info.address || record.network !== this.network)
    )
      throw new MoneroError(
        "Saved outbox belongs to a different wallet or network. Restore its original wallet to reconcile it",
        409
      );
    return {
      network: this.network,
      walletAddress: info.address,
      walletHeight: info.wallet_block_height,
      daemonHeight: info.daemon_block_height,
      walletType: info.wallet_type,
      canSend:
        ["Normal", "Non-deterministic", "Wallet RPC"].includes(
          info.wallet_type
        ) &&
        info.daemon_block_height > 0 &&
        info.wallet_block_height >= info.daemon_block_height,
      balance: balance.balance,
      unlockedBalance: balance.unlocked_balance,
      blocksToUnlock: balance.blocks_to_unlock ?? 0,
      outbox: publicReview(record),
    };
  }
  async connect() {
    const snapshot = await this.snapshotFor();
    for (const [key, value] of this.sessions)
      if (this.now() - value.touched > 15 * 60_000) this.sessions.delete(key);
    // Refresh/navigation can discard a tab's token. Evict the oldest session instead of locking out its owner.
    if (this.sessions.size >= 8) {
      const oldest = [...this.sessions].sort((a, b) => a[1].touched - b[1].touched)[0];
      this.sessions.delete(oldest[0]);
    }
    const token = randomBytes(32).toString("hex");
    this.sessions.set(token, {
      address: snapshot.walletAddress,
      touched: this.now(),
    });
    return { token, snapshot };
  }
  disconnect(token: string) {
    this.sessions.delete(token);
    return { disconnected: true };
  }
  snapshot(token: string) {
    return this.snapshotFor(this.session(token));
  }
  async receive(token: string) {
    const snapshot = await this.snapshot(token);
    const result = z.object({ address, address_index: count }).parse(
      await this.rpc.call("create_address", {
        account_index: 0,
        label: "Hylsia receive",
      })
    );
    await this.validateAddress(result.address);
    await this.rpc.call("store");
    return {
      address: result.address,
      index: result.address_index,
      network: snapshot.network,
    };
  }
  async history(token: string): Promise<{
    transfers: MoneroTransfer[];
    fromHeight: number;
    truncated: boolean;
  }> {
    const snapshot = await this.snapshot(token),
      fromHeight = Math.max(0, snapshot.walletHeight - 10_000);
    const result = await this.rpc.call("get_transfers", {
      in: true,
      out: true,
      pending: true,
      failed: true,
      pool: true,
      account_index: 0,
      filter_by_height: true,
      min_height: fromHeight,
    });
    const entry = z.object({
      txid: hash,
      amount: atomic,
      fee: atomic.optional(),
      confirmations: count.optional(),
      timestamp: count,
    });
    const transfers: MoneroTransfer[] = [];
    for (const type of ["in", "out", "pending", "failed", "pool"] as const) {
      const rows = z
        .array(entry)
        .max(10_000)
        .parse(result[type] ?? []);
      for (const row of rows)
        transfers.push({
          txHash: row.txid,
          amount: row.amount,
          fee: row.fee ?? "0",
          confirmations: row.confirmations ?? 0,
          timestamp: row.timestamp,
          type,
        });
    }
    transfers.sort((a, b) => b.timestamp - a.timestamp);
    return {
      transfers: transfers.slice(0, 100),
      fromHeight,
      truncated: transfers.length > 100,
    };
  }
  private pending(id: string): MoneroRecord {
    const record = this.journal.read();
    if (!record || record.id !== id)
      throw new MoneroError("This transfer review no longer exists", 409);
    return record;
  }
  async prepare(token: string, input: unknown) {
    const request = moneroPrepareSchema.parse(input),
      amount = parseXmr(request.amount);
    const snapshot = await this.snapshot(token),
      previous = this.journal.read();
    if (
      previous &&
      previous.status !== "confirmed" &&
      !(previous.status === "review" && this.now() > previous.expiresAt)
    )
      throw new MoneroError(
        "Cancel the current review or reconcile the saved transfer before creating another",
        409
      );
    if (!snapshot.canSend)
      throw new MoneroError(
        "Sending requires a synced, ordinary spending wallet"
      );
    await this.validateAddress(request.address);
    if (amount > BigInt(snapshot.unlockedBalance))
      throw new MoneroError("Amount exceeds the unlocked XMR balance");
    const prepared = await this.rpc.call("transfer", {
      destinations: [{ address: request.address, amount }],
      account_index: 0,
      priority: 0,
      unlock_time: 0,
      do_not_relay: true,
      get_tx_metadata: true,
      get_tx_key: false,
      get_tx_hex: false,
    });
    if (prepared.unsigned_txset || prepared.multisig_txset)
      throw new MoneroError(
        "This wallet requires external signing. Use an ordinary spending wallet for this version"
      );
    const result = z
      .object({
        tx_hash: hash,
        amount: atomic,
        fee: atomic,
        tx_metadata: z
          .string()
          .min(2)
          .max(1_048_576)
          .regex(/^(?:[a-f0-9]{2})+$/),
        unsigned_txset: z.string().optional(),
        multisig_txset: z.string().optional(),
      })
      .parse(prepared);
    if (
      BigInt(result.amount) !== amount ||
      result.unsigned_txset ||
      result.multisig_txset ||
      amount + BigInt(result.fee) > BigInt(snapshot.unlockedBalance)
    )
      throw new MoneroError(
        "Wallet returned an unsupported transfer or insufficient funds for its fee",
        502
      );
    const createdAt = this.now();
    const record = recordSchema.parse({
      id: randomBytes(32).toString("hex"),
      network: this.network,
      walletAddress: snapshot.walletAddress,
      address: request.address,
      amount: result.amount,
      fee: result.fee,
      txHash: result.tx_hash,
      metadata: result.tx_metadata,
      createdAt,
      expiresAt: createdAt + 120_000,
      status: "review",
    });
    this.journal.write(record);
    return publicReview(record)!;
  }
  cancel(token: string, input: unknown) {
    const wallet = this.session(token),
      { id } = moneroIdSchema.parse(input),
      record = this.pending(id);
    if (record.walletAddress !== wallet || record.status !== "review")
      throw new MoneroError(
        "An attempted transfer cannot be cancelled locally; reconcile its saved hash",
        409
      );
    this.journal.write(null);
    return { cancelled: true };
  }
  async send(token: string, input: unknown, rebroadcast = false) {
    const { id } = moneroConfirmSchema.parse(input),
      record = this.pending(id);
    const snapshot = await this.snapshot(token);
    if (
      record.walletAddress !== snapshot.walletAddress ||
      record.network !== snapshot.network
    )
      throw new MoneroError("Saved transfer scope changed", 409);
    if (rebroadcast) {
      if (!["unknown", "submitted"].includes(record.status))
        throw new MoneroError(
          "Only an attempted transfer can be rebroadcast",
          409
        );
    } else {
      if (record.status !== "review")
        throw new MoneroError(
          "This transfer was already attempted; reconcile its saved hash",
          409
        );
      if (this.now() < record.createdAt || this.now() > record.expiresAt)
        throw new MoneroError(
          "Transfer review expired. Cancel it and prepare again",
          409
        );
      if (
        !snapshot.canSend ||
        BigInt(snapshot.unlockedBalance) <
          BigInt(record.amount) + BigInt(record.fee)
      )
        throw new MoneroError(
          "Wallet sync or unlocked balance changed; review again",
          409
        );
    }
    const attempted: MoneroRecord = { ...record, status: "unknown" };
    this.journal.write(attempted); // Durable before the very first network attempt. Never roll this back on errors.
    try {
      const result = await this.rpc.call("relay_tx", { hex: record.metadata });
      if (result.tx_hash !== record.txHash) throw new Error("hash mismatch");
      const submitted: MoneroRecord = { ...attempted, status: "submitted" };
      this.journal.write(submitted);
      return publicReview(submitted)!;
    } catch {
      /* Unknown means potentially sent. Keep exact metadata and block any replacement transfer. */
    }
    return publicReview(attempted)!;
  }
  async reconcile(token: string, input: unknown) {
    const { id } = moneroIdSchema.parse(input),
      record = this.pending(id);
    await this.snapshot(token);
    if (record.status === "review" || record.status === "confirmed")
      return publicReview(record)!;
    try {
      const result = await this.rpc.call("get_transfer_by_txid", {
        txid: record.txHash,
        account_index: 0,
      });
      const transfer = z
        .object({
          txid: hash,
          type: z.string(),
          amount: atomic,
          fee: atomic,
          confirmations: count,
          destinations: z.array(z.object({ address, amount: atomic })),
        })
        .parse(result.transfer);
      // Monero reports net outgoing amount 0 for a transfer back into this same wallet.
      if (
        transfer.txid !== record.txHash ||
        (transfer.amount !== record.amount && transfer.amount !== "0") ||
        transfer.fee !== record.fee ||
        transfer.destinations.length !== 1 ||
        transfer.destinations[0].address !== record.address ||
        transfer.destinations[0].amount !== record.amount
      )
        throw new Error("transfer mismatch");
      if (transfer.type === "out" && transfer.confirmations >= 10) {
        const confirmed: MoneroRecord = { ...record, status: "confirmed" };
        this.journal.write(confirmed);
        return publicReview(confirmed)!;
      }
    } catch {
      /* Missing, failed, mismatched or unconfirmed records remain unresolved; none authorizes a new transfer. */
    }
    return publicReview(record)!;
  }
}
