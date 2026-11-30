/** Native XMR workspace; it mounts neither EVM wallets nor any Hylsia pool vault. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import { DashboardFrame } from "@/components/pools/PoolsShell";
import { Button } from "@/components/ui/button";
import {
  formatXmr,
  parseXmr,
  moneroAddressShape,
  type MoneroSnapshot,
  type MoneroReview,
  type MoneroTransfer,
} from "@shared/monero";
import { SITE_ORIGIN } from "@shared/siteMetadata";

const FIELD =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm disabled:opacity-60";
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-border/60 bg-card/60 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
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
export default function MoneroLocal() {
  const [snapshot, setSnapshot] = useState<MoneroSnapshot | null>(null);
  const [receive, setReceive] = useState<{
    address: string;
    index: number;
  } | null>(null);
  const [history, setHistory] = useState<{
    transfers: MoneroTransfer[];
    fromHeight: number;
    truncated: boolean;
  } | null>(null);
  const [destination, setDestination] = useState(""),
    [amount, setAmount] = useState("");
  const [confirmed, setConfirmed] = useState(false),
    [uncertainAttempt, setUncertainAttempt] = useState(false);
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const token = useRef(""),
    epoch = useRef(0),
    running = useRef(false),
    mounted = useRef(false);
  const local =
    typeof window !== "undefined" &&
    window.location.hostname === "127.0.0.1" &&
    window.location.protocol === "http:";
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      epoch.current++;
      token.current = "";
    };
  }, []);
  const execute = async (work: (assert: () => void) => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    const id = ++epoch.current;
    const assert = () => {
      if (!mounted.current || id !== epoch.current)
        throw new Error("Monero workspace changed");
    };
    try {
      await work(assert);
    } catch (error) {
      if (mounted.current && id === epoch.current)
        setMessage(
          error instanceof Error ? error.message : "Monero operation failed"
        );
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const call = async <T,>(operation: string, body: object = {}): Promise<T> => {
    if (!local)
      throw new Error("Open the local Monero app to connect your wallet");
    let response: Response;
    try {
      response = await fetch(`/api/monero/${operation}`, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: {
          "Content-Type": "application/json",
          "X-Hylsia-Monero": "1",
          ...(token.current
            ? { "X-Hylsia-Monero-Session": token.current }
            : {}),
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error(
        "The local app did not answer. If sending, it may already have been sent; reconnect and reconcile the saved hash before preparing another transfer"
      );
    }
    if (
      !response.headers.get("content-type")?.includes("application/json") ||
      response.status === 404
    )
      throw new Error(
        "Start the Monero companion with npm run monero:local and open its displayed local address"
      );
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error ?? "The Monero wallet refused this operation");
    return data as T;
  };
  const updateOutbox = (record: MoneroReview | null) => {
    setSnapshot(current =>
      current ? { ...current, outbox: record } : current
    );
    setConfirmed(false);
  };
  const outbox = snapshot?.outbox;
  const unresolved = !!outbox && outbox.status !== "confirmed";
  const review = outbox?.status === "review" ? outbox : null;
  let validInput = false;
  try {
    validInput = moneroAddressShape(destination) && parseXmr(amount) > 0n;
  } catch {
    /* Form remains disabled. */
  }

  return (
    <DashboardFrame
      pageTitle="Monero · Native XMR"
      contextLabel="Monero"
      networkLabel="Monero network"
      searchControl={null}
      homeHref={local ? "/pools/monero/local" : undefined}
      navigation={
        local ? (
          <nav
            aria-label="Dashboard"
            className="flex flex-1 flex-col gap-3 px-5 py-7 text-sm"
          >
            <a
              href="/pools/monero/local"
              aria-current="page"
              className="rounded-lg bg-primary/10 px-3 py-3 font-medium text-primary"
            >
              Monero · XMR
            </a>
            <a href="/docs/monero" className="px-3 py-3">
              Monero guide
            </a>
            <a
              href={`${SITE_ORIGIN}/pools`}
              rel="noreferrer"
              className="px-3 py-3"
            >
              Open Hylsia pools
            </a>
          </nav>
        ) : undefined
      }
      networkControl={
        <span className="text-sm font-medium">
          {snapshot ? `Monero ${snapshot.network}` : "Native XMR"}
        </span>
      }
      walletControl={
        snapshot ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              execute(async assert => {
                try {
                  await call("disconnect");
                } finally {
                  token.current = "";
                  assert();
                  setSnapshot(null);
                  setReceive(null);
                  setHistory(null);
                  setDestination("");
                  setAmount("");
                  setConfirmed(false);
                  setConsent(false);
                  setUncertainAttempt(false);
                }
              })
            }
          >
            Disconnect Monero
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            Your local wallet
          </span>
        )
      }
      footer={
        <p className="text-xs text-muted-foreground">
          XMR keys and backups belong to your Monero wallet.{" "}
          <a className="text-primary underline" href="/docs/monero">
            Read the Monero guide
          </a>
          .
        </p>
      }
    >
      <header className="mb-7 max-w-3xl">
        <p className="mb-2 text-sm font-medium text-primary">Monero · XMR</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Your Monero, in Hylsia.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Receive native XMR, check your wallet and review transfers before
          sending. Your seed and spending keys stay in your own Monero wallet.
        </p>
      </header>
      {!snapshot ? (
        <Card title="Connect your local Monero wallet">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Run the local Hylsia app alongside your Monero wallet. It uses the
            wallet's existing account 0 and its selected network. No seed,
            private key or wallet-file password is entered here.
          </p>
          {!local && (
            <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
              <p>Open the local app after following the setup guide.</p>
              <a
                className="inline-flex font-medium text-primary underline"
                href="http://127.0.0.1:4319/pools/monero/local"
                rel="noreferrer"
              >
                Open local Monero app
              </a>
              <p className="text-xs text-muted-foreground">
                Default address; use the address printed by your local app if
                you changed its port.
              </p>
            </div>
          )}
          <a
            href="/docs/monero"
            className="block text-sm text-primary underline"
          >
            Set up Monero
          </a>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy || !local}
              onChange={event => setConsent(event.target.checked)}
              className="mt-1"
            />
            <span>
              Connect to the wallet running on this computer and display its
              balance, address and network. I have retained its Monero backup.
            </span>
          </label>
          <Button
            disabled={busy || !consent || !local}
            onClick={() =>
              execute(async assert => {
                const result = await call<{
                  token: string;
                  snapshot: MoneroSnapshot;
                }>("connect");
                assert();
                token.current = result.token;
                setSnapshot(result.snapshot);
                setMessage(`Connected to Monero ${result.snapshot.network}.`);
              })
            }
          >
            Connect Monero wallet
          </Button>
        </Card>
      ) : (
        <div className="space-y-5">
          <Card title={`Monero ${snapshot.network} · account 0`}>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted-foreground">Total balance</dt>
                <dd className="mt-1 font-mono text-xl">
                  {formatXmr(snapshot.balance)} XMR
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">
                  Unlocked balance
                </dt>
                <dd className="mt-1 font-mono text-xl">
                  {formatXmr(snapshot.unlockedBalance)} XMR
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">
                  Wallet height / daemon height
                </dt>
                <dd className="mt-1 font-mono">
                  {snapshot.walletHeight} / {snapshot.daemonHeight}
                </dd>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {snapshot.walletType} wallet · {snapshot.blocksToUnlock} block(s)
              until currently locked outputs unlock. Heights come from your
              wallet and its daemon; they do not independently establish chain
              finality.
            </p>
            {!snapshot.canSend && (
              <p className="text-sm">
                Receiving and viewing remain available. Sending requires a
                synced ordinary spending wallet; hardware, multisig and
                view-only signing are outside this version.
              </p>
            )}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                execute(async assert => {
                  const result = await call<MoneroSnapshot>("snapshot");
                  assert();
                  setSnapshot(result);
                  setUncertainAttempt(false);
                  setConfirmed(false);
                  setMessage("Wallet refreshed. No transfer was created.");
                })
              }
            >
              Refresh wallet
            </Button>
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Receive XMR">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Create a new subaddress for a payment. Send only native XMR on{" "}
                {snapshot.network} to it. Your Ethereum vault backup does not
                recover this wallet.
              </p>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  execute(async assert => {
                    const result = await call<{
                      address: string;
                      index: number;
                    }>("receive");
                    assert();
                    setReceive(result);
                    setMessage(
                      "New receiving subaddress saved in your Monero wallet."
                    );
                  })
                }
              >
                Create receiving subaddress
              </Button>
              {receive && (
                <>
                  <ReceiveQR address={receive.address} />
                  <p className="break-all rounded-lg bg-background/60 p-3 font-mono text-xs">
                    {receive.address}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Subaddress {receive.index} · {snapshot.network}
                  </p>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      execute(async () => {
                        await navigator.clipboard.writeText(receive.address);
                        setMessage("Monero subaddress copied.");
                      })
                    }
                  >
                    Copy address
                  </Button>
                </>
              )}
            </Card>
            <Card title="Send XMR">
              <label className="block space-y-2 text-sm">
                <span>Recipient's standard address or subaddress</span>
                <textarea
                  className={`${FIELD} min-h-24 font-mono text-xs`}
                  value={destination}
                  disabled={busy || unresolved || uncertainAttempt}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={event => {
                    setDestination(event.target.value);
                    setConfirmed(false);
                  }}
                />
              </label>
              <label className="block space-y-2 text-sm">
                <span>Amount in XMR</span>
                <input
                  className={FIELD}
                  inputMode="decimal"
                  value={amount}
                  disabled={busy || unresolved || uncertainAttempt}
                  autoComplete="off"
                  onChange={event => {
                    setAmount(event.target.value);
                    setConfirmed(false);
                  }}
                />
              </label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Up to 12 decimal places. Review creates a signed transaction in
                your local wallet without broadcasting it. The exact network fee
                is shown before you confirm.
              </p>
              <Button
                disabled={
                  busy ||
                  !validInput ||
                  !snapshot.canSend ||
                  unresolved ||
                  uncertainAttempt
                }
                onClick={() =>
                  execute(async assert => {
                    const result = await call<MoneroReview>("prepare", {
                      address: destination,
                      amount,
                    });
                    assert();
                    updateOutbox(result);
                    setMessage(
                      "Transfer prepared without broadcast. Review the recipient, network, amount and fee below."
                    );
                  })
                }
              >
                Review XMR transfer
              </Button>
              {uncertainAttempt && (
                <p role="alert" className="text-sm">
                  A send request was attempted. Refresh the wallet and reconcile
                  its saved transfer before sending again.
                </p>
              )}
            </Card>
          </div>
          {outbox && (
            <Card title={review ? "Review before sending" : "Saved transfer"}>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Network</dt>
                  <dd>Monero {outbox.network}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>{outbox.status}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">Recipient</dt>
                  <dd className="break-all font-mono text-xs">
                    {outbox.address}
                  </dd>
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
                    {formatXmr(BigInt(outbox.amount) + BigInt(outbox.fee))} XMR
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">Transaction hash</dt>
                  <dd className="break-all font-mono text-xs">
                    {outbox.txHash}
                  </dd>
                </div>
              </dl>
              {review ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Review expires two minutes after preparation. Cancelling an
                    unbroadcast review does not send XMR.
                  </p>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy || uncertainAttempt}
                      onChange={event => setConfirmed(event.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      I checked the exact address, {formatXmr(review.amount)}{" "}
                      XMR amount, {formatXmr(review.fee)} XMR fee and Monero{" "}
                      {review.network} network. Broadcast this transfer.
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      disabled={busy || !confirmed || uncertainAttempt}
                      onClick={() =>
                        execute(async assert => {
                          setUncertainAttempt(true);
                          setConfirmed(false);
                          const result = await call<MoneroReview>("confirm", {
                            id: review.id,
                            confirmed: true,
                          });
                          assert();
                          updateOutbox(result);
                          setUncertainAttempt(false);
                          setMessage(
                            result.status === "submitted"
                              ? "Exact reviewed transfer submitted. Reconcile it below for confirmations."
                              : "Broadcast outcome is unknown; it may have been sent. Reconcile the saved hash. Do not create another transfer."
                          );
                        })
                      }
                    >
                      Confirm and send XMR
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || uncertainAttempt}
                      onClick={() =>
                        execute(async assert => {
                          await call("cancel", { id: review.id });
                          assert();
                          updateOutbox(null);
                          setMessage("Unbroadcast transfer review cancelled.");
                        })
                      }
                    >
                      Cancel review
                    </Button>
                  </div>
                </>
              ) : outbox.status !== "confirmed" ? (
                <>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    An unknown response may already have sent the payment. New
                    transfers stay blocked until this exact payment is found
                    with at least 10 confirmations. Rebroadcast sends only the
                    identical saved transaction.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        execute(async assert => {
                          const result = await call<MoneroReview>("reconcile", {
                            id: outbox.id,
                          });
                          assert();
                          updateOutbox(result);
                          setMessage(
                            result.status === "confirmed"
                              ? "Transfer found with at least 10 confirmations."
                              : "Transfer remains unresolved or has fewer than 10 confirmations. Its signed transaction is retained."
                          );
                        })
                      }
                    >
                      Reconcile saved transfer
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        execute(async assert => {
                          const result = await call<MoneroReview>(
                            "rebroadcast",
                            { id: outbox.id, confirmed: true }
                          );
                          assert();
                          updateOutbox(result);
                          setMessage(
                            "Identical transaction rebroadcast attempted. Reconcile its saved hash."
                          );
                        })
                      }
                    >
                      Rebroadcast identical transfer
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-sm">
                  This transfer has at least 10 confirmations according to your
                  wallet. Refresh the wallet before preparing another.
                </p>
              )}
            </Card>
          )}
          <Card title="Wallet history">
            <p className="text-sm text-muted-foreground">
              History is read only when requested. Shows up to 100 transfers
              within the last 10,000 wallet blocks, including pending payments.
            </p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                execute(async assert => {
                  const result =
                    await call<NonNullable<typeof history>>("history");
                  assert();
                  setHistory(result);
                })
              }
            >
              Load transfer history
            </Button>
            {history && (
              <>
                <p className="text-xs text-muted-foreground">
                  From wallet height {history.fromHeight}
                  {history.truncated ? " · first 100 latest entries" : ""}.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="py-3 pr-3">Transfer</th>
                        <th className="py-3 pr-3">XMR</th>
                        <th className="py-3">Confirmations</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.transfers.map((transfer, index) => (
                        <tr
                          key={`${transfer.txHash}-${transfer.type}-${index}`}
                          className="border-b border-border/50"
                        >
                          <td className="max-w-64 py-3 pr-3">
                            <p>{transfer.type}</p>
                            <p className="break-all font-mono text-xs text-muted-foreground">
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
                  {!history.transfers.length && (
                    <p className="mt-3 text-sm">
                      No transfers in this block window.
                    </p>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
      <p
        role="status"
        className="mt-6 break-words text-sm leading-relaxed text-muted-foreground"
      >
        {message}
      </p>
    </DashboardFrame>
  );
}
