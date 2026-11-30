import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import { DashboardFrame } from "@/components/pools/PoolsShell";
import { Button } from "@/components/ui/button";
import { useBrowserMonero } from "@/monero/useBrowserMonero";
import {
  formatXmr,
  moneroAddressShape,
  parseXmr,
  type MoneroNetwork,
} from "@shared/monero";
import { MONERO_BROWSER_MAX_BYTES } from "@shared/moneroBrowser";

const FIELD =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-60";
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-border/60 bg-card/60 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function nodeFor(network: MoneroNetwork) {
  const env = import.meta.env;
  return network === "mainnet"
    ? env.VITE_MONERO_MAINNET_NODE_URL || "https://xmr.nodely.dev:18089"
    : network === "stagenet"
      ? env.VITE_MONERO_STAGENET_NODE_URL || ""
      : env.VITE_MONERO_TESTNET_NODE_URL || "";
}
function ReceiveQR({ address }: { address: string }) {
  const qr = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(`monero:${address}`, "Byte");
    code.make();
    const size = code.getModuleCount();
    let path = "";
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { size: size + 8, path };
  }, [address]);
  return (
    <svg
      role="img"
      aria-label="Monero receive address QR code"
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      className="h-auto w-48 max-w-full rounded-lg"
      shapeRendering="crispEdges"
    >
      <rect width={qr.size} height={qr.size} fill="white" />
      <path d={qr.path} fill="black" />
    </svg>
  );
}
async function readBackup(file?: File) {
  if (!file || file.size > MONERO_BROWSER_MAX_BYTES)
    throw new Error("Choose a Monero backup smaller than 64 MiB");
  return file.text();
}
function downloadBackup(text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "hylsia-monero-browser-backup.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Monero() {
  const { wallet, view, profiles, refreshProfiles, progress, clearProgress } =
    useBrowserMonero();
  const [network, setNetwork] = useState<MoneroNetwork>("mainnet"),
    [node, setNode] = useState(nodeFor("mainnet")),
    [consent, setConsent] = useState(false);
  const [password, setPassword] = useState(""),
    [seed, setSeed] = useState(""),
    [restoreHeight, setRestoreHeight] = useState("0"),
    [selected, setSelected] = useState("");
  const [backupText, setBackupText] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [address, setAddress] = useState(""),
    [amount, setAmount] = useState(""),
    [receive, setReceive] = useState("");
  const [acknowledge, setAcknowledge] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const running = useRef(false),
    mounted = useRef(false),
    generation = useRef(0);
  const previousId = useRef<string | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (previousId.current !== view?.id) {
      setPassword("");
      setSeed("");
      setBackupText("");
      setReceive("");
      setAddress("");
      setAmount("");
      setAcknowledge(false);
      setUncertain(false);
      previousId.current = view?.id;
    }
    if (view && network !== view.network) {
      setNetwork(view.network);
      setNode(nodeFor(view.network));
      setConsent(false);
    }
  }, [view?.id]);
  useEffect(() => {
    if (!selected && profiles[0]) setSelected(profiles[0].id);
  }, [profiles, selected]);
  const execute = async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    const id = generation.current;
    setBusy(true);
    setMessage("");
    clearProgress();
    try {
      await action();
      if (mounted.current && id === generation.current) await refreshProfiles();
    } catch (error) {
      if (mounted.current && id === generation.current) {
        if (wallet.view?.outbox?.status === "review") setUncertain(false);
        setMessage(
          error instanceof Error ? error.message : "Monero operation failed"
        );
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const lock = () => {
    generation.current++;
    wallet.lock();
    setPassword("");
    setSeed("");
    setBackupText("");
    setConsent(false);
    setMessage("Browser wallet locked.");
  };
  const nodeRequired = () => {
    if (!consent) throw new Error("Approve the selected Monero node first");
    return node;
  };
  const outbox = view?.outbox,
    pending = !!outbox && !["confirmed", "invalidated"].includes(outbox.status);
  const review = outbox?.status === "review" ? outbox : null;
  let validAmount = false;
  try {
    validAmount = moneroAddressShape(address.trim()) && parseXmr(amount) > 0n;
  } catch {
    /* The form stays disabled until valid. */
  }
  const receiveAddress = receive || view?.addresses.at(-1)?.address || "";
  return (
    <DashboardFrame
      pageTitle="Monero · Browser wallet"
      contextLabel="Monero browser wallet"
      networkLabel="Monero network"
      searchControl={null}
      networkControl={
        <span className="text-sm font-medium">
          Monero {view?.network ?? network}
        </span>
      }
      walletControl={
        view ? (
          <Button variant="outline" onClick={lock}>
            Lock Monero wallet
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">
            Keys on your device
          </span>
        )
      }
      footer={
        <p className="text-sm text-muted-foreground">
          Keep your encrypted Monero backup.{" "}
          <a href="/docs/monero" className="text-primary underline">
            Wallet, recovery and privacy guide
          </a>
          .
        </p>
      }
    >
      <header className="mb-7 max-w-3xl">
        <p className="mb-2 text-sm font-medium text-primary">
          Monero · Native XMR
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Your Monero wallet, in your browser.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Create or restore a wallet, receive XMR and review payments here.
          Wallet keys and signing stay on this device. Your encrypted backup is
          separate from Hylsia pool notes.
        </p>
      </header>
      <div className="space-y-5">
        <Card title="Network and connection">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-2 text-sm">
              <span>Monero network</span>
              <select
                className={FIELD}
                value={network}
                disabled={busy || !!view}
                onChange={event => {
                  const next = event.target.value as MoneroNetwork;
                  setNetwork(next);
                  setNode(nodeFor(next));
                  setConsent(false);
                }}
              >
                <option value="mainnet">Mainnet · real XMR</option>
                <option value="stagenet">Stagenet · test XMR</option>
                <option value="testnet">Testnet · test XMR</option>
              </select>
            </label>
            <label className="block space-y-2 text-sm">
              <span>HTTPS node</span>
              <input
                className={FIELD}
                value={node}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                onChange={event => {
                  setNode(event.target.value);
                  setConsent(false);
                  setAcknowledge(false);
                }}
              />
            </label>
          </div>
          <label className="flex items-start gap-3 text-sm leading-relaxed">
            <input
              className="mt-1"
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={event => setConsent(event.target.checked)}
            />
            <span>
              Allow the selected node to receive public chain requests and any
              transaction I explicitly send. It can observe my IP and request
              timing. My seed and private keys stay in this browser.
            </span>
          </label>
          <p className="text-sm text-muted-foreground">
            Use a node you trust with HTTPS and browser access enabled.
            Connection checks and synchronization run only when you request an
            action.
          </p>
        </Card>
        {!view ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Create a Monero browser wallet">
              <label className="block space-y-2 text-sm">
                <span>Wallet password</span>
                <input
                  type="password"
                  className={FIELD}
                  autoComplete="new-password"
                  value={password}
                  disabled={busy}
                  onChange={event => setPassword(event.target.value)}
                />
              </label>
              <p className="text-sm text-muted-foreground">
                Use at least 12 characters. Export and verify your backup before
                receiving funds. Your wallet locks after five idle minutes.
              </p>
              <Button
                disabled={busy || password.length < 12 || !consent || !node}
                onClick={() =>
                  execute(async () => {
                    await wallet.create(network, password, nodeRequired());
                    setMessage(
                      "Browser wallet created. Export and verify its encrypted backup before receiving XMR."
                    );
                  })
                }
              >
                Create browser wallet
              </Button>
              <details className="space-y-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Restore from a Monero recovery phrase
                </summary>
                <label className="block space-y-2 pt-3 text-sm">
                  <span>Recovery phrase</span>
                  <textarea
                    className={`${FIELD} min-h-28`}
                    value={seed}
                    disabled={busy}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={event => setSeed(event.target.value)}
                  />
                </label>
                <label className="block space-y-2 text-sm">
                  <span>Restore block height</span>
                  <input
                    className={FIELD}
                    inputMode="numeric"
                    value={restoreHeight}
                    disabled={busy}
                    onChange={event => setRestoreHeight(event.target.value)}
                  />
                </label>
                <p className="text-sm text-muted-foreground">
                  Use a height before the wallet's first payment. Zero scans
                  from genesis and can take a long time. Enter the phrase only
                  on the Hylsia origin you trust.
                </p>
                <Button
                  variant="outline"
                  disabled={
                    busy ||
                    password.length < 12 ||
                    !seed.trim() ||
                    !consent ||
                    !/^\d{1,10}$/.test(restoreHeight)
                  }
                  onClick={() =>
                    execute(async () => {
                      await wallet.create(
                        network,
                        password,
                        nodeRequired(),
                        seed,
                        Number(restoreHeight)
                      );
                      setMessage(
                        "Recovery phrase restored locally. Export and verify the encrypted backup, then synchronize to find payments."
                      );
                    })
                  }
                >
                  Restore recovery phrase
                </Button>
              </details>
            </Card>
            <Card title="Open or restore a saved wallet">
              {profiles.length > 0 && (
                <>
                  <label className="block space-y-2 text-sm">
                    <span>Saved browser wallet</span>
                    <select
                      className={FIELD}
                      value={selected}
                      disabled={busy}
                      onChange={event => setSelected(event.target.value)}
                    >
                      {profiles.map(profile => (
                        <option key={profile.id} value={profile.id}>
                          {profile.network} · {profile.id.slice(0, 12)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    variant="outline"
                    disabled={busy || password.length < 12 || !selected}
                    onClick={() =>
                      execute(async () => {
                        await wallet.unlock(selected, password);
                        setMessage(
                          "Browser wallet opened locally. Synchronize to update its balance."
                        );
                      })
                    }
                  >
                    Unlock saved wallet
                  </Button>
                </>
              )}
              <label className="block space-y-2 text-sm">
                <span>Encrypted Monero backup</span>
                <input
                  className={FIELD}
                  type="file"
                  accept=".json,application/json"
                  disabled={busy}
                  onChange={event => {
                    const file = event.target.files?.[0];
                    void execute(async () =>
                      setBackupText(await readBackup(file))
                    );
                  }}
                />
              </label>
              <p className="text-sm text-muted-foreground">
                Enter the backup password in Wallet password, then restore the
                file. An existing wallet is preserved with its latest transfer
                journal.
              </p>
              <Button
                variant="outline"
                disabled={busy || !backupText || password.length < 12}
                onClick={() =>
                  execute(async () => {
                    await wallet.restore(backupText, password);
                    setMessage(
                      "Monero backup restored. Synchronize before spending; an older backup may omit recent transfer records."
                    );
                  })
                }
              >
                Restore encrypted backup
              </Button>
            </Card>
          </div>
        ) : (
          <>
            <Card title={`Your ${view.network} wallet`}>
              <dl className="grid gap-4 sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-muted-foreground">
                    Total balance
                  </dt>
                  <dd
                    className="mt-1 font-mono text-xl"
                    data-testid="monero-balance"
                  >
                    {formatXmr(view.balance)} XMR
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">
                    Unlocked balance
                  </dt>
                  <dd
                    className="mt-1 font-mono text-xl"
                    data-testid="monero-unlocked"
                  >
                    {formatXmr(view.unlocked)} XMR
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">
                    Wallet / node height
                  </dt>
                  <dd className="mt-1 font-mono">
                    {view.height} / {view.daemonHeight ?? "not checked"}
                  </dd>
                </div>
              </dl>
              <p className="text-sm text-muted-foreground">
                {view.synced
                  ? "Wallet synchronized to the checked node height."
                  : "Synchronize to discover new payments and update spendable funds."}{" "}
                Long scans save progress in batches; continue until
                synchronized.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  disabled={busy || !consent}
                  onClick={() =>
                    execute(async () => {
                      const result = await wallet.sync(nodeRequired());
                      setUncertain(false);
                      setMessage(
                        result.synced
                          ? "Wallet synchronized and saved on this device."
                          : "Partial synchronization saved. Continue syncing to reach the node height."
                      );
                    })
                  }
                >
                  Synchronize wallet
                </Button>
                {busy && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      void wallet.pauseSync();
                    }}
                  >
                    Pause sync and save
                  </Button>
                )}
              </div>
              {progress && (
                <p role="status" className="text-sm">
                  Scanning block {progress.height} of {progress.end} ·{" "}
                  {Math.min(100, Math.max(0, progress.percent * 100)).toFixed(
                    1
                  )}
                  %
                </p>
              )}
            </Card>
            <div className="grid gap-5 lg:grid-cols-2">
              <Card title="Encrypted wallet backup">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    try {
                      downloadBackup(wallet.exportBackup());
                      setMessage(
                        "Encrypted Monero backup downloaded. Import that saved file below to verify it."
                      );
                    } catch (error) {
                      setMessage((error as Error).message);
                    }
                  }}
                >
                  Export encrypted backup
                </Button>
                <p className="text-sm text-muted-foreground">
                  {view.backupVerified
                    ? "Backup verified for this wallet. Export an updated copy after transfers to retain the latest recovery journal."
                    : "Save the encrypted backup and verify that the file can open this wallet before receiving or sending XMR."}
                </p>
                <label className="block space-y-2 text-sm">
                  <span>Saved backup file</span>
                  <input
                    type="file"
                    className={FIELD}
                    accept=".json,application/json"
                    disabled={busy}
                    onChange={event => {
                      const file = event.target.files?.[0];
                      void execute(async () =>
                        setBackupText(await readBackup(file))
                      );
                    }}
                  />
                </label>
                <label className="block space-y-2 text-sm">
                  <span>Backup password</span>
                  <input
                    className={FIELD}
                    type="password"
                    autoComplete="off"
                    disabled={busy}
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={busy || !backupText || password.length < 12}
                  onClick={() =>
                    execute(async () => {
                      await wallet.verifyBackup(backupText, password);
                      setPassword("");
                      setBackupText("");
                      setMessage(
                        "Monero backup verified against its native wallet keys."
                      );
                    })
                  }
                >
                  Verify saved backup
                </Button>
              </Card>
              <Card title="Receive XMR">
                {view.backupVerified ? (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        execute(async () => {
                          const result = await wallet.receive();
                          setReceive(result.address);
                          setMessage(
                            "New receiving subaddress saved in your encrypted browser wallet."
                          );
                        })
                      }
                    >
                      Create receiving subaddress
                    </Button>
                    {receiveAddress && (
                      <>
                        <ReceiveQR address={receiveAddress} />
                        <p
                          className="break-all rounded-lg bg-background/60 p-3 font-mono text-sm"
                          data-testid="monero-receive-address"
                        >
                          {receiveAddress}
                        </p>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            execute(async () => {
                              await navigator.clipboard.writeText(
                                receiveAddress
                              );
                              setMessage("Receiving address copied.");
                            })
                          }
                        >
                          Copy receiving address
                        </Button>
                        <label className="block space-y-2 text-sm">
                          <span>Saved receiving addresses</span>
                          <select
                            className={`${FIELD} font-mono text-sm`}
                            value={receiveAddress}
                            disabled={busy}
                            onChange={event => setReceive(event.target.value)}
                          >
                            {view.addresses.map(sub => (
                              <option key={sub.index} value={sub.address}>
                                {sub.index === 0
                                  ? "Primary"
                                  : `Subaddress ${sub.index}`}{" "}
                                · {sub.address.slice(0, 16)}…
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Verify your encrypted backup to reveal a receiving address
                    and QR.
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Send only native XMR on {view.network}. Incoming funds become
                  spendable according to Monero's unlock rules.
                </p>
              </Card>
            </div>
            <Card title="Send XMR">
              <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
                <label className="block space-y-2 text-sm">
                  <span>Recipient's standard address or subaddress</span>
                  <textarea
                    className={`${FIELD} min-h-24 font-mono text-sm`}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={busy || pending || uncertain}
                    value={address}
                    onChange={event => {
                      setAddress(event.target.value);
                      setAcknowledge(false);
                    }}
                  />
                </label>
                <label className="block space-y-2 text-sm">
                  <span>Amount in XMR</span>
                  <input
                    className={FIELD}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={busy || pending || uncertain}
                    value={amount}
                    onChange={event => {
                      setAmount(event.target.value);
                      setAcknowledge(false);
                    }}
                  />
                </label>
              </div>
              <p className="text-sm text-muted-foreground">
                Review signs a transaction locally without broadcasting. It
                includes the exact recipient, amount and network fee. Only one
                unresolved payment can be active for this wallet.
              </p>
              <Button
                disabled={
                  busy ||
                  !view.backupVerified ||
                  !consent ||
                  !validAmount ||
                  pending ||
                  uncertain
                }
                onClick={() =>
                  execute(async () => {
                    await wallet.prepare(
                      nodeRequired(),
                      address.trim(),
                      amount
                    );
                    setAcknowledge(false);
                    setMessage(
                      "Transfer prepared without broadcast. Review its details below."
                    );
                  })
                }
              >
                Review XMR transfer
              </Button>
              {uncertain && (
                <p role="alert" className="text-sm">
                  The last send request had an uncertain outcome. Synchronize
                  and reconcile its saved transfer before preparing another.
                </p>
              )}
            </Card>
            {outbox && (
              <Card title={review ? "Review before sending" : "Saved transfer"}>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Network</dt>
                    <dd>Monero {outbox.network}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Status</dt>
                    <dd data-testid="monero-transfer-status">
                      {outbox.status}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Recipient</dt>
                    <dd className="break-all font-mono">{outbox.address}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Amount</dt>
                    <dd>{formatXmr(outbox.amount)} XMR</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Network fee</dt>
                    <dd>{formatXmr(outbox.fee)} XMR</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total</dt>
                    <dd>
                      {formatXmr(BigInt(outbox.amount) + BigInt(outbox.fee))}{" "}
                      XMR
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Transaction hash</dt>
                    <dd className="break-all font-mono">{outbox.txHash}</dd>
                  </div>
                </dl>
                {review ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      This review expires two minutes after preparation. It has
                      not been broadcast.
                    </p>
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        className="mt-1"
                        type="checkbox"
                        checked={acknowledge}
                        disabled={busy || uncertain}
                        onChange={event => setAcknowledge(event.target.checked)}
                      />
                      <span>
                        I checked this recipient, {formatXmr(review.amount)}{" "}
                        XMR, {formatXmr(review.fee)} XMR fee and{" "}
                        {review.network}. Broadcast this payment.
                      </span>
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <Button
                        disabled={busy || !acknowledge || !consent || uncertain}
                        onClick={() =>
                          execute(async () => {
                            setUncertain(true);
                            setAcknowledge(false);
                            const result = await wallet.send(
                              nodeRequired(),
                              review.id
                            );
                            setUncertain(false);
                            setMessage(
                              result.outbox?.status === "submitted"
                                ? "Reviewed transfer submitted. Reconcile its hash for confirmations."
                                : "The payment may already have been sent. Reconcile the saved hash before doing anything else."
                            );
                          })
                        }
                      >
                        Confirm and send XMR
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy || uncertain}
                        onClick={() =>
                          execute(async () => {
                            await wallet.cancel(review.id);
                            setMessage("Unbroadcast review cancelled.");
                          })
                        }
                      >
                        Cancel review
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {outbox.status === "invalidated"
                        ? "A different confirmed wallet transaction spent an input of this payment. This saved transaction can no longer pay the recipient on that chain view. Check history before preparing a replacement."
                        : outbox.status === "confirmed"
                          ? "Payment found with at least 10 confirmations according to your node."
                          : "New payments stay blocked while this transaction is unresolved. Reconciliation scans the wallet; rebroadcast sends only the exact saved transaction."}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button
                        variant="outline"
                        disabled={busy || !consent}
                        onClick={() =>
                          execute(async () => {
                            const result =
                              await wallet.reconcile(nodeRequired());
                            setUncertain(false);
                            setMessage(
                              `Saved transfer status: ${result.outbox?.status ?? "none"}.`
                            );
                          })
                        }
                      >
                        Reconcile saved transfer
                      </Button>
                      {["unknown", "submitted"].includes(outbox.status) && (
                        <Button
                          variant="outline"
                          disabled={busy || !consent}
                          onClick={() =>
                            execute(async () => {
                              await wallet.send(
                                nodeRequired(),
                                outbox.id,
                                true
                              );
                              setUncertain(false);
                              setMessage(
                                "Identical saved transaction rebroadcast attempted. Reconcile its hash."
                              );
                            })
                          }
                        >
                          Rebroadcast identical transfer
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </Card>
            )}
            <Card title="Wallet history">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  execute(async () => {
                    await wallet.history();
                    setMessage(
                      "Showing up to 100 latest transfers from this wallet's saved scan. Synchronize for newer payments."
                    );
                  })
                }
              >
                Load transfer history
              </Button>
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="py-3 pr-3">Transfer</th>
                      <th className="py-3 pr-3">XMR</th>
                      <th className="py-3">Confirmations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.history.map((transfer, index) => (
                      <tr
                        key={`${transfer.txHash}-${index}`}
                        className="border-b border-border/50"
                      >
                        <td className="max-w-64 py-3 pr-3">
                          <p>{transfer.type}</p>
                          <p className="break-all font-mono text-xs">
                            {transfer.txHash}
                          </p>
                        </td>
                        <td className="py-3 pr-3 font-mono">
                          {formatXmr(transfer.amount)}
                        </td>
                        <td className="py-3">{transfer.confirmations}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
      <p
        role="status"
        className="mt-6 break-words text-sm leading-relaxed text-muted-foreground"
      >
        {busy && !message ? "Working on this device…" : message}
      </p>
    </DashboardFrame>
  );
}
