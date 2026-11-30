import {
  parseXmr,
  type MoneroNetwork,
  type MoneroTransfer,
} from "@shared/monero";
import {
  browserOutboxSchema,
  browserWalletId,
  decodeBytes,
  encodeBytes,
  newBrowserWalletSession,
  openBrowserWalletSession,
  sealBrowserWallet,
  unresolvedBrowserOutbox,
  visibleBrowserReview,
  type BrowserBackup,
  type BrowserOutbox,
  type BrowserReview,
  type BrowserWalletSession,
  type BrowserWalletState,
} from "@shared/moneroBrowser";
import {
  MONERO_NETWORK_NUMBER,
  WorkerMoneroEngine,
  type MoneroEngine,
} from "./engine";
import { IndexedMoneroStore, type MoneroBrowserStore } from "./store";
import { checkBrowserNode } from "./node";

export interface BrowserMoneroView {
  id: string;
  address: string;
  network: MoneroNetwork;
  balance: string;
  unlocked: string;
  height: number;
  daemonHeight: number | null;
  synced: boolean;
  backupVerified: boolean;
  outbox: BrowserReview | null;
  addresses: { address: string; index: number }[];
  history: MoneroTransfer[];
}
async function holdWalletLock(id: string): Promise<() => void> {
  if (!navigator.locks)
    throw new Error(
      "This browser needs Web Locks to protect Monero wallet updates"
    );
  return new Promise((resolve, reject) => {
    let release!: () => void;
    const held = new Promise<void>(done => {
      release = done;
    });
    navigator.locks
      .request(
        `hylsia-monero-browser:${id}`,
        { ifAvailable: true },
        async lock => {
          if (!lock)
            throw new Error(
              "This Monero wallet is already open in another tab. Lock it there first"
            );
          resolve(release);
          await held;
        }
      )
      .catch(reject);
  });
}
const hexId = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
const confirmed = (tx: any) =>
  tx.isConfirmed === true &&
  tx.isFailed !== true &&
  Number.isSafeInteger(tx.numConfirmations) &&
  tx.numConfirmations >= 10;
const images = (tx: any): string[] =>
  (tx.inputs ?? [])
    .map((input: any) => input.keyImage?.hex)
    .filter(
      (image: unknown): image is string =>
        typeof image === "string" && /^[a-f0-9]{64}$/.test(image)
    );

/** All signing happens in the worker. Every outgoing attempt is encrypted and committed before relay. */
export class BrowserMoneroWallet {
  private session: BrowserWalletSession | null = null;
  private engine: MoneroEngine | null = null;
  private release: (() => void) | null = null;
  private epoch = 0;
  private queue: Promise<unknown> = Promise.resolve();
  view: BrowserMoneroView | null = null;
  progress:
    | ((height: number, end: number, percent: number) => void)
    | undefined;
  onChange: (() => void) | undefined;
  constructor(
    readonly store: MoneroBrowserStore = new IndexedMoneroStore(),
    private engineFactory: () => MoneroEngine = () => new WorkerMoneroEngine(),
    private checkNode = checkBrowserNode,
    private takeLock = holdWalletLock,
    private now = Date.now
  ) {}
  private task<T>(work: (assert: () => void) => Promise<T>): Promise<T> {
    const epoch = this.epoch;
    const assert = () => {
      if (epoch !== this.epoch)
        throw new Error("Monero wallet locked or changed");
    };
    const task = this.queue
      .catch(() => undefined)
      .then(async () => {
        assert();
        return work(assert);
      });
    this.queue = task;
    return task;
  }
  private current() {
    if (!this.session || !this.engine)
      throw new Error("Open your browser Monero wallet first");
    return { session: this.session, engine: this.engine };
  }
  lock() {
    this.epoch++;
    this.engine?.stop();
    this.engine = null;
    this.session = null;
    this.view = null;
    const release = this.release;
    this.release = null;
    void this.queue.catch(() => undefined).then(() => release?.());
    this.onChange?.();
  }
  private async save(state: BrowserWalletState, assert: () => void) {
    const { session } = this.current();
    const next = await sealBrowserWallet(
      session,
      state,
      session.envelope.revision + 1
    );
    assert();
    await this.store.save(next, session.envelope.revision);
    assert();
    session.state = state;
    session.envelope = next;
    if (this.view)
      this.view = {
        ...this.view,
        backupVerified: state.backupVerified,
        outbox: visibleBrowserReview(state.outbox),
      };
    this.onChange?.();
  }
  private async saveNative(
    assert: () => void,
    changes: Partial<BrowserWalletState> = {}
  ) {
    const { engine, session } = this.current();
    const data = await engine.call<Uint8Array[]>("getData");
    assert();
    if (
      !Array.isArray(data) ||
      data.length !== 2 ||
      !(data[0] instanceof Uint8Array) ||
      !(data[1] instanceof Uint8Array)
    )
      throw new Error("Invalid browser wallet files");
    await this.save(
      {
        ...session.state,
        keys: encodeBytes(data[0]),
        cache: encodeBytes(data[1]),
        ...changes,
      },
      assert
    );
  }
  private async readView(
    assert: () => void,
    daemonHeight: number | null = this.view?.daemonHeight ?? null
  ) {
    const { engine, session } = this.current();
    const balance = await engine.call<string>("getBalance", 0),
      unlocked = await engine.call<string>("getUnlockedBalance", 0);
    const height = await engine.call<number>("getHeight");
    const subs = await engine.call<any[]>("getSubaddresses", 0);
    assert();
    if (
      !/^\d+$/.test(balance) ||
      !/^\d+$/.test(unlocked) ||
      BigInt(unlocked) > BigInt(balance)
    )
      throw new Error("Invalid browser wallet balance");
    this.view = {
      id: session.envelope.id,
      address: session.state.address,
      network: session.state.network,
      balance,
      unlocked,
      height,
      daemonHeight,
      synced: daemonHeight !== null && height >= daemonHeight,
      backupVerified: session.state.backupVerified,
      outbox: visibleBrowserReview(session.state.outbox),
      addresses: subs.map(sub => ({ address: sub.address, index: sub.index })),
      history: this.view?.history ?? [],
    };
    this.onChange?.();
    return this.view;
  }
  create(
    network: MoneroNetwork,
    password: string,
    node: string,
    seed?: string,
    restoreHeight = 0
  ) {
    return this.task(async assert => {
      if (this.session) throw new Error("Lock the current wallet first");
      const head = await this.checkNode(node, network);
      assert();
      const engine = this.engineFactory();
      this.engine = engine;
      try {
        await engine.call("createWalletFull", {
          networkType: MONERO_NETWORK_NUMBER[network],
          password,
          ...(seed
            ? { seed: seed.trim(), restoreHeight }
            : { language: "English" }),
          isTrustedDaemon: false,
        });
        const birth = seed ? restoreHeight : Math.max(0, head.height - 20);
        await engine.call("setRestoreHeight", birth);
        const address = await engine.call<string>("getAddress", 0, 0),
          id = await browserWalletId(network, address);
        assert();
        this.release = await this.takeLock(id);
        assert();
        if (await this.store.read(id))
          throw new Error(
            "This wallet is already saved. Unlock it using the saved-wallet selector"
          );
        const data = await engine.call<Uint8Array[]>("getData");
        assert();
        const state: BrowserWalletState = {
          address,
          network,
          createdAt: new Date(this.now()).toISOString(),
          restoreHeight: birth,
          keys: encodeBytes(data[0]),
          cache: encodeBytes(data[1]),
          backupVerified: false,
          outbox: null,
        };
        const session = await newBrowserWalletSession(password, state);
        assert();
        await this.store.save(session.envelope, null);
        assert();
        this.session = session;
        return await this.readView(assert);
      } catch (error) {
        this.lock();
        throw error;
      }
    });
  }
  unlock(id: string, password: string) {
    return this.task(async assert => {
      if (this.session) throw new Error("Lock the current wallet first");
      try {
        this.release = await this.takeLock(id);
        assert();
        const envelope = await this.store.read(id);
        if (!envelope) throw new Error("Saved Monero wallet was not found");
        const session = await openBrowserWalletSession(
          JSON.stringify(envelope),
          password
        );
        assert();
        await this.openNative(session, password, assert);
        this.session = session;
        return await this.readView(assert);
      } catch (error) {
        this.lock();
        throw error;
      }
    });
  }
  private async openNative(
    session: BrowserWalletSession,
    password: string,
    assert: () => void
  ) {
    const engine = this.engineFactory();
    this.engine = engine;
    await engine.call(
      "openWalletData",
      "",
      password,
      MONERO_NETWORK_NUMBER[session.state.network],
      decodeBytes(session.state.keys),
      decodeBytes(session.state.cache)
    );
    const address = await engine.call<string>("getAddress", 0, 0);
    assert();
    if (address !== session.state.address)
      throw new Error("Monero backup does not match its native wallet files");
  }
  restore(text: string, password: string) {
    return this.task(async assert => {
      if (this.session)
        throw new Error("Lock the current wallet before restoring a backup");
      const session = await openBrowserWalletSession(text, password);
      assert();
      try {
        this.release = await this.takeLock(session.envelope.id);
        assert();
        if (await this.store.read(session.envelope.id))
          throw new Error(
            "This wallet is already stored here. Unlock it to retain its latest transfer journal; use this file to verify its backup"
          );
        await this.openNative(session, password, assert);
        session.state.backupVerified = true;
        // A restored review may have been broadcast on its original device after this file was saved.
        if (session.state.outbox?.status === "review")
          session.state.outbox.status = "unknown";
        session.envelope = await sealBrowserWallet(session, session.state, 0);
        assert();
        await this.store.save(session.envelope, null);
        assert();
        this.session = session;
        return await this.readView(assert);
      } catch (error) {
        this.lock();
        throw error;
      }
    });
  }
  exportBackup(): string {
    return JSON.stringify(this.current().session.envelope, null, 2);
  }
  verifyBackup(text: string, password: string) {
    return this.task(async assert => {
      const { session } = this.current(),
        restored = await openBrowserWalletSession(text, password);
      assert();
      if (restored.envelope.id !== session.envelope.id)
        throw new Error("This backup belongs to another Monero wallet");
      const verifier = this.engineFactory();
      try {
        await verifier.call(
          "openWalletData",
          "",
          password,
          MONERO_NETWORK_NUMBER[restored.state.network],
          decodeBytes(restored.state.keys),
          decodeBytes(restored.state.cache)
        );
        if ((await verifier.call("getAddress", 0, 0)) !== session.state.address)
          throw new Error("The backup's native Monero keys do not match");
      } finally {
        verifier.stop();
      }
      assert();
      await this.save({ ...session.state, backupVerified: true }, assert);
      return this.readView(assert);
    });
  }
  private async connectNode(node: string, assert: () => void) {
    const { engine, session } = this.current(),
      head = await this.checkNode(node, session.state.network);
    assert();
    await engine.call("hylsiaNode", head.url);
    await engine.call(
      "setDaemonConnection",
      { uri: head.url, rejectUnauthorized: true },
      false
    );
    assert();
    return head;
  }
  private async syncInternal(node: string, assert: () => void) {
    const { engine, session } = this.current(),
      head = await this.connectNode(node, assert);
    engine.progress = (height, end, percent) => {
      if (this.engine === engine) this.progress?.(height, end, percent);
    };
    await engine.call("addListener", "hylsia-progress");
    const batch = setTimeout(() => {
      void engine.call("stopSyncing").catch(() => undefined);
    }, 90_000);
    try {
      await engine.call("sync");
    } finally {
      clearTimeout(batch);
      await engine
        .call("removeListener", "hylsia-progress")
        .catch(() => undefined);
    }
    assert();
    await this.saveNative(assert);
    return this.readView(assert, head.height);
  }
  sync(node: string) {
    return this.task(assert => this.syncInternal(node, assert));
  }
  pauseSync() {
    return this.engine?.call("stopSyncing");
  }
  receive() {
    return this.task(async assert => {
      const { engine, session } = this.current();
      if (!session.state.backupVerified)
        throw new Error(
          "Export and verify your Monero backup before receiving"
        );
      const result = await engine.call<{ address: string; index: number }>(
        "createSubaddress",
        0,
        "Hylsia receive"
      );
      assert();
      await this.saveNative(assert);
      await this.readView(assert);
      return result;
    });
  }
  private async transactions(): Promise<any[]> {
    const result = await this.current().engine.call<any>("getTxs", {
      txs: [{ minHeight: 0, includeOutputs: true }],
    });
    return (result.blocks ?? []).flatMap((block: any) =>
      (block.txs ?? []).map((tx: any) => ({
        ...tx,
        blockHeight: block.height,
        timestamp: block.timestamp,
      }))
    );
  }
  history() {
    return this.task(async assert => {
      const transactions = await this.transactions();
      assert();
      transactions.sort(
        (a, b) =>
          (b.timestamp ?? 0) - (a.timestamp ?? 0) ||
          (b.blockHeight ?? 0) - (a.blockHeight ?? 0)
      );
      const history: MoneroTransfer[] = [];
      for (const tx of transactions) {
        if (tx.outgoingTransfer)
          history.push({
            txHash: tx.hash,
            type: tx.isFailed ? "failed" : tx.isConfirmed ? "out" : "pending",
            amount: tx.outgoingTransfer.amount,
            fee: tx.fee ?? "0",
            confirmations: tx.numConfirmations ?? 0,
            timestamp: tx.timestamp ?? 0,
          });
        for (const transfer of tx.incomingTransfers ?? [])
          history.push({
            txHash: tx.hash,
            type: tx.isConfirmed ? "in" : "pool",
            amount: transfer.amount,
            fee: "0",
            confirmations: tx.numConfirmations ?? 0,
            timestamp: tx.timestamp ?? 0,
          });
      }
      history.sort((a, b) => b.timestamp - a.timestamp);
      if (this.view)
        this.view = { ...this.view, history: history.slice(0, 100) };
      this.onChange?.();
      return history.slice(0, 100);
    });
  }
  prepare(node: string, address: string, amountText: string) {
    return this.task(async assert => {
      const { session, engine } = this.current();
      if (!session.state.backupVerified)
        throw new Error("Export and verify your Monero backup before sending");
      if (unresolvedBrowserOutbox(session.state.outbox))
        throw new Error(
          "Cancel the unbroadcast review or reconcile the saved transfer first"
        );
      const amount = parseXmr(amountText);
      await this.syncInternal(node, assert);
      if (!this.view?.synced)
        throw new Error(
          "Continue syncing until the wallet has reached the node height before preparing a transfer"
        );
      await engine.call(
        "moneroUtilsValidateAddress",
        address,
        MONERO_NETWORK_NUMBER[session.state.network]
      );
      if (amount > BigInt(this.view!.unlocked))
        throw new Error("Amount exceeds the unlocked XMR balance");
      const set = await engine.call<any>("createTxs", {
        accountIndex: 0,
        destinations: [{ address, amount: amount.toString() }],
        relay: false,
        canSplit: false,
        unlockTime: "0",
      });
      assert();
      if (set.unsignedTxHex || set.multisigTxHex || set.txs?.length !== 1)
        throw new Error(
          "This wallet or transfer requires an unsupported signing flow"
        );
      const tx = set.txs[0],
        destinations = tx.outgoingTransfer?.destinations;
      if (
        destinations?.length !== 1 ||
        destinations[0].address !== address ||
        String(destinations[0].amount) !== amount.toString() ||
        amount + BigInt(tx.fee) > BigInt(this.view!.unlocked)
      )
        throw new Error(
          "The prepared transfer does not match the requested recipient, amount or available fee"
        );
      const createdAt = this.now();
      const outbox = browserOutboxSchema.parse({
        id: hexId(),
        network: session.state.network,
        walletAddress: session.state.address,
        address,
        amount: amount.toString(),
        fee: String(tx.fee),
        txHash: tx.hash,
        metadata: tx.metadata,
        inputKeyImages: images(tx),
        createdAt,
        expiresAt: createdAt + 120_000,
        status: "review",
      });
      await this.saveNative(assert, { outbox });
      return (await this.readView(assert)).outbox!;
    });
  }
  cancel(id: string) {
    return this.task(async assert => {
      const { session } = this.current();
      if (
        session.state.outbox?.id !== id ||
        session.state.outbox.status !== "review"
      )
        throw new Error("Only an unattempted review can be cancelled");
      await this.save({ ...session.state, outbox: null }, assert);
      return this.readView(assert);
    });
  }
  send(node: string, id: string, rebroadcast = false) {
    return this.task(async assert => {
      const { session, engine } = this.current(),
        outbox = session.state.outbox;
      if (!outbox || outbox.id !== id)
        throw new Error("The reviewed transfer changed");
      if (
        rebroadcast
          ? !["unknown", "submitted"].includes(outbox.status)
          : outbox.status !== "review"
      )
        throw new Error(
          "Reconcile this transfer before attempting another send"
        );
      if (
        !rebroadcast &&
        (this.now() < outbox.createdAt || this.now() > outbox.expiresAt)
      )
        throw new Error("Transfer review expired. Cancel it and review again");
      await this.connectNode(node, assert);
      if (
        !rebroadcast &&
        (this.now() < outbox.createdAt || this.now() > outbox.expiresAt)
      )
        throw new Error("Transfer review expired. Cancel it and review again");
      const attempted: BrowserOutbox = { ...outbox, status: "unknown" };
      await this.save({ ...session.state, outbox: attempted }, assert);
      assert();
      if (
        !rebroadcast &&
        (this.now() < outbox.createdAt || this.now() > outbox.expiresAt)
      ) {
        await this.save({ ...session.state, outbox }, assert);
        throw new Error("Transfer review expired. Cancel it and review again");
      }
      try {
        const hashes = await engine.call<string[]>("relayTxs", [
          attempted.metadata,
        ]);
        assert();
        if (hashes.length !== 1 || hashes[0] !== attempted.txHash)
          throw new Error("Unexpected relay response");
        await this.saveNative(assert, {
          outbox: { ...attempted, status: "submitted" },
        });
      } catch {
        assert(); /* Unknown remains durable; no automatic retry or replacement is possible. */
      }
      return this.readView(assert);
    });
  }
  reconcile(node: string) {
    return this.task(async assert => {
      await this.syncInternal(node, assert);
      const { session } = this.current(),
        outbox = session.state.outbox;
      if (!outbox || outbox.status === "review") return this.readView(assert);
      const txs = await this.transactions();
      assert();
      const tx = txs.find(tx => tx.hash === outbox.txHash),
        destinations = tx?.outgoingTransfer?.destinations;
      let next = outbox;
      if (
        tx &&
        confirmed(tx) &&
        destinations?.length === 1 &&
        destinations[0].address === outbox.address &&
        String(destinations[0].amount) === outbox.amount &&
        String(tx.fee) === outbox.fee
      )
        next = { ...outbox, status: "confirmed" };
      else if (
        outbox.inputKeyImages.length &&
        txs.some(
          tx =>
            tx.hash !== outbox.txHash &&
            confirmed(tx) &&
            images(tx).some(image => outbox.inputKeyImages.includes(image))
        )
      )
        next = { ...outbox, status: "invalidated" };
      await this.save({ ...session.state, outbox: next }, assert);
      return this.readView(assert);
    });
  }
}
