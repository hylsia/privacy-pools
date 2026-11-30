/** Independent stealth profile; shared EVM connection, no pool vault, Hylsia API or analytics. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createWalletClient,
  custom,
  formatEther,
  formatUnits,
  parseUnits,
  type Hex,
} from "viem";
import { useLocation, useSearch } from "wouter";
import { getPrivacyChain } from "@shared/privacy/chains";
import {
  STEALTH_SCOPES,
  stealthScope,
  stealthScopeForPayment,
  stealthScopeFromSearch,
  stealthScopeQuery,
  type StealthScopeId,
} from "@shared/privacy/stealthScopes";
import qrcode from "qrcode-generator";
import { DashboardFrame, DashboardSearch } from "@/components/pools/PoolsShell";
import { Button } from "@/components/ui/button";
import StealthRecipient, {
  downloadStealthJSON,
  type StealthRecipientChoice,
} from "@/components/privacy/StealthRecipient";
import { useWalletSession } from "@/privacy/useWalletSession";
import WalletControl from "@/components/pools/WalletControl";
import { useStealthVault } from "@/privacy/useStealthVault";
import {
  checkedStealthChain,
  prepareStealthAnnouncement,
  readStealthBalances,
  reconcileStealthSpend,
  retryStealthSpend,
  reviewStealthSpend,
  scanStealthAnnouncements,
  stealthRpcClient,
  submitStealthSpend,
  verifyStealthPayment,
  type StealthSpendReview,
} from "@/privacy/stealthChain";
import {
  deriveStealthKeys,
  matchesStealthDestination,
  parseStealthPaymentPacket,
  parseStealthMetaAddress,
  STEALTH_ANNOUNCER,
  stealthReceiveLink,
  type StealthPaymentPacket,
} from "@shared/privacy/stealth";
import { reserveStealthSpend } from "@shared/privacy/stealthVault";
import { hexToBytes } from "viem";

const FIELD =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary disabled:opacity-60";
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-5 rounded-xl border border-border/60 bg-card/60 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
async function fileText(file?: File) {
  if (!file || file.size > 65_536)
    throw new Error("Choose a JSON file smaller than 64 KiB");
  return file.text();
}
function mergePayments(
  old: StealthPaymentPacket[],
  added: StealthPaymentPacket[]
) {
  const merged = [
    ...new Map(
      [...old, ...added].map(packet => [packet.address.toLowerCase(), packet])
    ).values(),
  ];
  if (merged.length > 500)
    throw new Error(
      "This profile reached its local payment-history limit. Retain its backup before creating another profile"
    );
  return merged;
}
function ReceiveQR({ value }: { value: string }) {
  const qr = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(value, "Byte");
    code.make();
    const size = code.getModuleCount();
    let path = "";
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { size: size + 8, path };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label="Hylsia Stealth public receive link QR code"
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      className="h-auto w-48 max-w-full rounded-lg"
      shapeRendering="crispEdges"
    >
      <rect width={qr.size} height={qr.size} fill="white" />
      <path d={qr.path} fill="black" />
    </svg>
  );
}

export default function Stealth() {
  const search = useSearch(),
    [, navigate] = useLocation();
  let scopeId: StealthScopeId;
  try {
    scopeId = stealthScopeFromSearch(search);
  } catch {
    return (
      <DashboardFrame
        pageTitle="Hylsia Stealth"
        contextLabel="Hylsia Stealth"
        searchControl={null}
        walletControl={null}
        networkControl={null}
        footer={null}
      >
        <p role="alert">
          Unsupported stealth network or asset.{" "}
          <a href="/pools/stealth">Choose Ethereum USDC or Robinhood USDG</a>.
        </p>
      </DashboardFrame>
    );
  }
  return (
    <StealthWorkspace
      key={scopeId}
      scopeId={scopeId}
      onScopeChange={id => navigate(`/pools/stealth${stealthScopeQuery(id)}`)}
    />
  );
}
function StealthWorkspace({
  scopeId,
  onScopeChange,
}: {
  scopeId: StealthScopeId;
  onScopeChange: (id: StealthScopeId) => void;
}) {
  const scope = stealthScope(scopeId),
    chain = getPrivacyChain(scope.chainId);
  const vault = useStealthVault(scopeId);
  const [tab, setTab] = useState("receive"),
    [password, setPassword] = useState("");
  const [backupFile, setBackupFile] = useState(""),
    [packetText, setPacketText] = useState("");
  const [paymentHash, setPaymentHash] = useState("");
  const inboxRecoveryInput = useRef<HTMLInputElement>(null);
  const [rpc, setRPC] = useState(
      scope.chainId === 1
        ? import.meta.env.VITE_STEALTH_RPC_URL_1 || scope.rpc
        : import.meta.env.VITE_STEALTH_RPC_URL_4663 || scope.rpc
    ),
    [consent, setConsent] = useState(false);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [balances, setBalances] = useState<Awaited<
    ReturnType<typeof readStealthBalances>
  > | null>(null);
  const [payTo, setPayTo] = useState(""),
    [payChoice, setPayChoice] = useState<StealthRecipientChoice | null>(null);
  const [selected, setSelected] = useState(""),
    [destination, setDestination] = useState(""),
    [amount, setAmount] = useState("");
  const [review, setReview] = useState<StealthSpendReview | null>(null);
  const [announcement, setAnnouncement] = useState<{
    packet: StealthPaymentPacket;
    amount: bigint;
    reviewedAt: number;
  } | null>(null);
  const walletSession = useWalletSession();
  const wallet = walletSession.address ?? "";
  const run = useRef(0),
    running = useRef(false),
    mounted = useRef(false);
  const state = vault.state;
  const keys = useMemo(
    () => (state ? deriveStealthKeys(hexToBytes(state.seed)) : null),
    [state?.seed]
  );
  const receiveLink =
    keys && state?.backupVerified && typeof window !== "undefined"
      ? stealthReceiveLink(window.location.origin, keys.metaAddress, scopeId)
      : "";

  useEffect(() => {
    mounted.current = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    try {
      if (
        window.location.hash.length > 8192 ||
        [...fragment.keys()].some(
          key => !["receive", "payment"].includes(key)
        ) ||
        fragment.getAll("receive").length > 1 ||
        fragment.getAll("payment").length > 1 ||
        (fragment.has("receive") && fragment.has("payment"))
      )
        throw new Error("Invalid stealth link");
      if (fragment.has("receive")) {
        setPayTo(parseStealthMetaAddress(fragment.get("receive")!).canonical);
        setTab("pay");
      }
      if (fragment.has("payment")) {
        setPacketText(
          JSON.stringify(
            parseStealthPaymentPacket(fragment.get("payment")!),
            null,
            2
          )
        );
        setTab("announce");
      }
    } catch {
      setMessage(
        "The link could not be read. Paste a valid public receive link or payment recovery file."
      );
    }
    if (window.location.hash)
      history.replaceState(
        history.state,
        "",
        window.location.pathname + window.location.search
      );
    return () => {
      mounted.current = false;
      run.current++;
    };
  }, []);
  useEffect(() => {
    setReview(null);
    setBalances(null);
    setSelected("");
  }, [state?.seed]);
  useEffect(() => {
    setPassword("");
    setBackupFile("");
  }, [vault.lockVersion]);
  useEffect(() => {
    setAnnouncement(null);
  }, [
    walletSession.address,
    walletSession.connector?.uid,
    walletSession.chainId,
  ]);
  const lock = () => {
    run.current++;
    vault.lock();
    setBalances(null);
    setReview(null);
    setPassword("");
    setBackupFile("");
  };
  const execute = async (work: (assert: () => void) => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    const id = ++run.current;
    setBusy(true);
    setMessage("");
    const assert = () => {
      if (!mounted.current || run.current !== id)
        throw new Error("Operation cancelled after the workspace changed");
    };
    try {
      await work(assert);
    } catch (error) {
      if (mounted.current && run.current === id)
        setMessage(
          error instanceof Error ? error.message : "Stealth operation failed"
        );
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const client = () => {
    if (!consent) throw new Error("Approve direct public RPC reads first");
    return stealthRpcClient(rpc, scopeId);
  };
  const currentPacket = () => {
    const packet = parseStealthPaymentPacket(packetText);
    if (stealthScopeForPayment(packet.chainId, packet.token).id !== scopeId)
      throw new Error(
        "Select the network matching this payment recovery file first"
      );
    return paymentHash.trim()
      ? parseStealthPaymentPacket({
          ...packet,
          paymentTxHash: paymentHash.trim(),
        })
      : packet;
  };
  const refreshBalances = async (assert: () => void) => {
    const captured = vault.capture(),
      result = await readStealthBalances(client(), captured.state.payments);
    captured.assert();
    assert();
    setBalances(result);
    setMessage(
      `Balances checked at finalized ${scope.short} block ${result.head}.`
    );
  };

  const recoverIntoInbox = async (
    packet: StealthPaymentPacket,
    assert: () => void
  ) => {
    if (stealthScopeForPayment(packet.chainId, packet.token).id !== scopeId)
      throw new Error(
        "Select the network matching this payment recovery file first"
      );
    const captured = vault.capture();
    if (!captured.state.backupVerified)
      throw new Error(
        "Verify your stealth backup in Receive & backup before importing a payment"
      );
    const localKeys = deriveStealthKeys(hexToBytes(captured.state.seed));
    if (!matchesStealthDestination(localKeys, packet))
      throw new Error(
        "This payment recovery file belongs to another stealth profile. Unlock or restore the profile that created its receive link in Receive & backup."
      );
    const rpcClient = client(),
      head = await checkedStealthChain(rpcClient);
    if (packet.paymentTxHash)
      await verifyStealthPayment(rpcClient, packet, head.number);
    captured.assert();
    assert();
    await vault.change(current => ({
      ...current,
      payments: mergePayments(current.payments, [packet]),
    }));
    setSelected(packet.address);
    setReview(null);
    setTab("inbox");
    await refreshBalances(assert);
    setMessage(
      `Payment address ${packet.address} recovered. Its finalized ${scope.symbol} balance is shown in Inbox & transfer.`
    );
  };

  return (
    <DashboardFrame
      pageTitle="Hylsia Stealth · Private receive links"
      contextLabel="Hylsia Stealth"
      networkLabel="Stealth scope"
      searchControl={
        <DashboardSearch className="hidden min-w-0 max-w-sm flex-1 md:block" />
      }
      walletControl={
        <div className="flex items-center gap-2">
          <WalletControl targetChainId={scope.chainId} disabled={busy} />
          {state ? (
            <Button variant="outline" onClick={lock}>
              Lock stealth profile
            </Button>
          ) : null}
        </div>
      }
      networkControl={
        <label className="text-sm">
          <span className="sr-only">Stealth network and asset</span>
          <select
            aria-label="Stealth network and asset"
            className={FIELD}
            value={scopeId}
            disabled={busy}
            onChange={event => {
              lock();
              onScopeChange(event.target.value as StealthScopeId);
            }}
          >
            {Object.values(STEALTH_SCOPES).map(item => (
              <option key={item.id} value={item.id}>
                {item.short} · {item.symbol}
              </option>
            ))}
          </select>
        </label>
      }
      footer={
        <p className="text-xs text-muted-foreground">
          Keys and inbox stay on this device. RPC reads are explicit.{" "}
          <a href="/docs/stealth" className="text-primary underline">
            Read stealth privacy, backup and gas requirements
          </a>
          .
        </p>
      }
    >
      <header className="mb-7 max-w-3xl">
        <p className="mb-2 text-sm font-medium text-primary">Hylsia Stealth</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          A fresh address for each payment.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Share a public receive link. Find payments locally and manage your{" "}
          {scope.symbol} payments. Your stealth backup is separate from your
          pool-note backup.
        </p>
      </header>
      <nav aria-label="Stealth workspace" className="mb-6 flex flex-wrap gap-2">
        {[
          ["receive", "Receive & backup"],
          ["pay", "Pay a receive link"],
          ["inbox", "Inbox & transfer"],
          ["announce", "Announce / recover"],
        ].map(([id, label]) => (
          <Button
            key={id}
            variant={tab === id ? "default" : "outline"}
            disabled={busy}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </nav>

      <div
        className="mb-6 rounded-xl border border-border/60 p-4 text-sm"
        id="stealth-rpc"
      >
        <label className="block space-y-2">
          <span className="font-medium">{scope.short} RPC</span>
          <input
            className={FIELD}
            value={rpc}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            onChange={event => {
              setRPC(event.target.value);
              setConsent(false);
              setReview(null);
              setAnnouncement(null);
              setBalances(null);
              run.current++;
            }}
          />
        </label>
        <label className="mt-3 flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1"
            checked={consent}
            disabled={busy}
            onChange={event => {
              setConsent(event.target.checked);
              setReview(null);
              setAnnouncement(null);
            }}
          />
          <span className="text-xs leading-relaxed text-muted-foreground">
            Allow this RPC to see public announcement, payment, balance and
            transfer lookups, and my network metadata when I press an action. No
            private keys or Hylsia API upload.
          </span>
        </label>
      </div>

      {tab === "receive" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card
            title={
              state
                ? "Your stealth profile"
                : vault.exists
                  ? "Unlock your stealth profile"
                  : "Create or restore a stealth profile"
            }
          >
            {!state ? (
              <>
                <label className="block space-y-2">
                  <span className="text-sm">Stealth backup password</span>
                  <input
                    type="password"
                    className={FIELD}
                    value={password}
                    disabled={busy}
                    autoComplete="off"
                    onChange={event => setPassword(event.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-3">
                  <Button
                    disabled={
                      busy || vault.exists || password.length < 12 || !consent
                    }
                    onClick={() =>
                      execute(async assert => {
                        const head = await checkedStealthChain(client());
                        assert();
                        await vault.create(password, head.number);
                        assert();
                        setPassword("");
                        setMessage(
                          "Stealth profile created locally. Export and verify its backup before sharing the receive link."
                        );
                      })
                    }
                  >
                    {vault.exists
                      ? "Profile already stored"
                      : "Create stealth profile"}
                  </Button>
                  {vault.exists && (
                    <Button
                      variant="outline"
                      disabled={busy || password.length < 12}
                      onClick={() =>
                        execute(async assert => {
                          await vault.unlock(password);
                          assert();
                          setPassword("");
                          setMessage("Stealth profile unlocked.");
                        })
                      }
                    >
                      Unlock
                    </Button>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Creation checks the public chain checkpoint before your link
                  is shared, so future scans can start from the profile's
                  creation block. Use a password of at least 12 characters.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Separate EVM spending and viewing keys are derived locally.
                  This profile locks after five minutes without activity.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    execute(async () => {
                      downloadStealthJSON(
                        JSON.parse(vault.backup()),
                        "hylsia-stealth-backup.json"
                      );
                      setMessage(
                        "Encrypted backup exported. Re-import the file below to verify it."
                      );
                    })
                  }
                >
                  Export encrypted stealth backup
                </Button>
                {state.backupVerified && (
                  <p className="text-sm font-medium text-primary">
                    Backup verified for this profile
                  </p>
                )}
              </>
            )}
            <div className="space-y-3 border-t border-border pt-4">
              <label className="block space-y-2">
                <span className="text-sm">Encrypted stealth backup file</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  disabled={busy}
                  className={FIELD}
                  onChange={event =>
                    execute(async assert => {
                      const text = await fileText(event.target.files?.[0]);
                      assert();
                      setBackupFile(text);
                    })
                  }
                />
              </label>
              {state && (
                <input
                  type="password"
                  className={FIELD}
                  aria-label="Backup password for verification"
                  placeholder="Backup password"
                  value={password}
                  disabled={busy}
                  autoComplete="off"
                  onChange={event => setPassword(event.target.value)}
                />
              )}
              <Button
                variant="outline"
                disabled={busy || !backupFile || password.length < 12}
                onClick={() =>
                  execute(async assert => {
                    if (state) await vault.verifyBackup(backupFile, password);
                    else await vault.restore(backupFile, password);
                    assert();
                    setPassword("");
                    setBackupFile("");
                    setMessage(
                      state
                        ? "Stealth backup verified."
                        : "Stealth backup restored. Scan announcements to rediscover payments."
                    );
                  })
                }
              >
                {state ? "Verify saved backup" : "Restore backup"}
              </Button>
            </div>
          </Card>
          <Card title="Your public receive link">
            {receiveLink ? (
              <>
                <ReceiveQR value={receiveLink} />
                <p className="break-all rounded-lg bg-background/60 p-3 font-mono text-xs leading-relaxed">
                  {receiveLink}
                </p>
                <Button
                  variant="outline"
                  onClick={() =>
                    execute(async () => {
                      await navigator.clipboard.writeText(receiveLink);
                      setMessage("Public receive link copied.");
                    })
                  }
                >
                  Copy receive link
                </Button>
                <details className="text-xs">
                  <summary className="cursor-pointer font-medium">
                    Public EVM meta-address
                  </summary>
                  <p className="mt-3 break-all font-mono">
                    {keys?.metaAddress}
                  </p>
                </details>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Share the link directly with the payer. Reusing the same link
                  can let payers recognize the same recipient. It contains
                  public keys; keep the encrypted backup private.
                </p>
              </>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Create or unlock your stealth profile, then export and verify
                its backup to show the link and QR.
              </p>
            )}
          </Card>
        </div>
      )}

      {tab === "pay" && (
        <Card title="Pay a Hylsia Stealth receive link">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Open the {scope.symbol} vault to withdraw to a fresh stealth
            address. The pool's proof, screening and privacy checks still apply.
          </p>
          <label className="block space-y-2">
            <span className="text-sm">Recipient's EVM meta-address</span>
            <textarea
              className={`${FIELD} min-h-24 font-mono text-xs`}
              value={payTo}
              disabled={busy}
              onChange={event => {
                setPayTo(event.target.value);
                setPayChoice(null);
              }}
            />
          </label>
          <a
            href={`/pools/vault?environment=${scope.environment}&asset=${scope.asset}&action=withdraw#stealth=${encodeURIComponent(payTo)}`}
            className="inline-flex rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            Open {scope.symbol} withdrawal form
          </a>
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Prepare an address for an external payment
            </summary>
            <div className="mt-4">
              <StealthRecipient
                disabled={busy}
                onChange={setPayChoice}
                initialRecipient={payTo}
                scopeId={scopeId}
              />
            </div>
            {payChoice?.packet && (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Send only {scope.symbol} on {scope.label} to{" "}
                {payChoice.packet.address}. Save the recovery file first, then
                use Announce / recover after payment. This page does not
                automatically transfer from your connected wallet.
              </p>
            )}
          </details>
        </Card>
      )}

      {tab === "inbox" && (
        <div className="space-y-5">
          <Card title="Your stealth inbox">
            {!state || !keys ? (
              <p className="text-sm text-muted-foreground">
                Unlock or restore your stealth profile in Receive & backup.
              </p>
            ) : (
              <>
                <input
                  ref={inboxRecoveryInput}
                  type="file"
                  accept=".json,application/json"
                  aria-label="Import payment recovery file into inbox"
                  className="sr-only"
                  disabled={busy || !consent || !state.backupVerified}
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    void execute(async assert => {
                      const packet = parseStealthPaymentPacket(
                        await fileText(file)
                      );
                      assert();
                      await recoverIntoInbox(packet, assert);
                    });
                  }}
                />
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="outline"
                    disabled={busy || !consent || !state.backupVerified}
                    onClick={() => inboxRecoveryInput.current?.click()}
                  >
                    Import payment recovery file
                  </Button>
                  <Button
                    disabled={busy || !consent || !state.backupVerified}
                    onClick={() =>
                      execute(async assert => {
                        const captured = vault.capture(),
                          localKeys = deriveStealthKeys(
                            hexToBytes(captured.state.seed)
                          );
                        const result = await scanStealthAnnouncements({
                          client: client(),
                          keys: localKeys,
                          fromBlock: captured.state.cursor
                            ? BigInt(captured.state.cursor) + 1n
                            : BigInt(captured.state.scanFromBlock),
                          ...(captured.state.cursor && captured.state.cursorHash
                            ? {
                                checkpoint: {
                                  number: BigInt(captured.state.cursor),
                                  hash: captured.state.cursorHash as Hex,
                                },
                              }
                            : {}),
                          assertCurrent: () => {
                            captured.assert();
                            assert();
                          },
                          onProgress: async progress => {
                            captured.assert();
                            assert();
                            await vault.change(current => ({
                              ...current,
                              payments: mergePayments(
                                current.payments,
                                progress.payments
                              ),
                              cursor: progress.cursor.toString(),
                              cursorHash: progress.cursorHash,
                            }));
                            setMessage(
                              `Scanned through ${progress.cursor} of finalized block ${progress.head}${progress.complete ? ". History scan complete for this checkpoint." : ". Continue scanning to finish."}`
                            );
                          },
                        });
                        if (!result)
                          setMessage("No newer finalized blocks to scan.");
                        await refreshBalances(assert);
                        if (result?.complete)
                          setMessage(
                            `History scan complete through finalized ${scope.short} block ${result.head}. Balances updated.`
                          );
                        if (result && !result.complete)
                          setMessage(
                            `Partial scan through ${result.cursor} of ${result.head}. Press Scan announcements to continue.`
                          );
                      })
                    }
                  >
                    Scan announcements
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || !consent || !state.payments.length}
                    onClick={() => execute(refreshBalances)}
                  >
                    Refresh finalized balances
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || state.cursor === null}
                    onClick={() =>
                      execute(async () => {
                        await vault.change(current => ({
                          ...current,
                          cursor: null,
                          cursorHash: null,
                        }));
                        setMessage(
                          "Next scan will restart from this profile's creation block."
                        );
                      })
                    }
                  >
                    Restart history scan
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Start block {state.scanFromBlock} · scanned through{" "}
                  {state.cursor ?? "not started"}. A scan is complete only
                  through its displayed finalized checkpoint. RPC data can be
                  incomplete.
                </p>
                {state.payments.length === 0 ? (
                  <div
                    className="space-y-2 rounded-lg border border-border/60 bg-background/50 p-4"
                    role="status"
                  >
                    <p className="font-medium">
                      No payment addresses discovered yet
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Import the payment recovery JSON file saved before your
                      pool withdrawal to add its recipient address and check the
                      balance. Pool withdrawals do not automatically publish a
                      discovery announcement.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Scan announcements finds published announcements only.
                      Your connected wallet and public receive link alone do not
                      reveal unannounced payment addresses.
                    </p>
                  </div>
                ) : balances ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="py-3 pr-4">Stealth address</th>
                          <th className="py-3 pr-4">{scope.symbol}</th>
                          <th className="py-3">ETH for gas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {balances.balances.map(row => (
                          <tr
                            key={row.packet.address}
                            className="border-b border-border/50"
                          >
                            <td className="max-w-56 break-all py-3 pr-4 font-mono text-xs">
                              {row.packet.address}
                            </td>
                            <td className="py-3 pr-4 font-mono">
                              {formatUnits(row.tokenBalance, scope.decimals)}
                            </td>
                            <td className="py-3 font-mono text-xs">
                              {formatEther(row.eth)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Balances at finalized block {balances.head}. Empty
                      addresses can represent already-spent payments.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {state.payments.length} known address(es). Balances are read
                    only when requested.
                  </p>
                )}
              </>
            )}
          </Card>
          {state && keys && (
            <Card title={`Transfer received ${scope.symbol}`}>
              <p className="text-sm leading-relaxed text-muted-foreground">
                This signs a {scope.symbol} transfer locally with the stealth
                key after your review. The address needs ETH for gas. Funding it
                from your deposit wallet, or consolidating to a known wallet,
                can reveal a connection.
              </p>
              <label className="block space-y-2">
                <span className="text-sm">Stealth address</span>
                <select
                  aria-label="Stealth address"
                  className={FIELD}
                  value={selected}
                  disabled={busy}
                  onChange={event => {
                    setSelected(event.target.value);
                    setReview(null);
                  }}
                >
                  <option value="">Choose a received address</option>
                  {state.payments.map(packet => (
                    <option key={packet.address} value={packet.address}>
                      {packet.address}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-2">
                <span className="text-sm">Destination</span>
                <input
                  className={FIELD}
                  value={destination}
                  disabled={busy}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={event => {
                    setDestination(event.target.value);
                    setReview(null);
                  }}
                />
              </label>
              <label className="block space-y-2">
                <span className="text-sm">Amount in {scope.symbol}</span>
                <input
                  className={FIELD}
                  value={amount}
                  inputMode="decimal"
                  disabled={busy}
                  onChange={event => {
                    setAmount(event.target.value);
                    setReview(null);
                  }}
                />
              </label>
              <Button
                variant="outline"
                disabled={
                  busy || !consent || !selected || !state.backupVerified
                }
                onClick={() =>
                  execute(async assert => {
                    const captured = vault.capture(),
                      packet = captured.state.payments.find(
                        item => item.address === selected
                      );
                    if (!packet)
                      throw new Error("Choose a received stealth address");
                    if (
                      captured.state.spends.some(
                        spend =>
                          spend.address.toLowerCase() ===
                            packet.address.toLowerCase() &&
                          spend.status === "pending"
                      )
                    )
                      throw new Error(
                        "Reconcile the saved pending transfer before creating another"
                      );
                    if (!/^\d+(?:\.\d{1,6})?$/.test(amount))
                      throw new Error(
                        `Enter ${scope.symbol} with up to ${scope.decimals} decimal places`
                      );
                    const next = await reviewStealthSpend({
                      client: client(),
                      keys: deriveStealthKeys(hexToBytes(captured.state.seed)),
                      packet,
                      to: destination,
                      amount: parseUnits(amount, 6),
                    });
                    captured.assert();
                    assert();
                    setReview(next);
                  })
                }
              >
                Review transfer
              </Button>
              {review && (
                <div className="space-y-3 rounded-lg border border-primary/30 p-4 text-sm">
                  <h3 className="font-semibold">
                    Confirm this local signature and transaction
                  </h3>
                  <p className="break-all">
                    From {review.from}
                    <br />
                    To {review.to}
                  </p>
                  <p>
                    {formatUnits(review.amount, 6)} {scope.symbol} · maximum gas
                    cost {formatEther(review.gas * review.maxFeePerGas)} ETH ·
                    {scope.label}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Review expires after 60 seconds. A pending result does not
                    mean the transfer failed.
                  </p>
                  <Button
                    disabled={busy || !consent}
                    onClick={() =>
                      execute(async assert => {
                        const captured = vault.capture(),
                          packet = captured.state.payments.find(
                            item => item.address === review.from
                          );
                        if (!packet) throw new Error("Stealth payment changed");
                        const result = await submitStealthSpend({
                          client: client(),
                          keys: deriveStealthKeys(
                            hexToBytes(captured.state.seed)
                          ),
                          packet,
                          review,
                          assertCurrent: () => {
                            captured.assert();
                            assert();
                          },
                          reserve: async (
                            txHash,
                            transfer,
                            signedTransaction
                          ) => {
                            await vault.change(current =>
                              reserveStealthSpend(current, {
                                address: transfer.from,
                                txHash,
                                nonce: transfer.nonce,
                                to: transfer.to,
                                amount: transfer.amount.toString(),
                                signedTransaction,
                                createdAt: Date.now(),
                                status: "pending",
                              })
                            );
                          },
                        });
                        assert();
                        setReview(null);
                        setBalances(null);
                        setMessage(
                          `Transfer ${result.outcome}: ${result.txHash}. Reconcile it below before sending again.`
                        );
                      })
                    }
                  >
                    Sign locally and send this transfer
                  </Button>
                </div>
              )}
              {state.spends.length > 0 && (
                <div className="space-y-4 border-t border-border pt-4">
                  <h3 className="font-medium">Saved transfer outcomes</h3>
                  {state.spends.map(spend => (
                    <div
                      key={spend.txHash}
                      className="space-y-2 rounded-lg border border-border p-3 text-xs"
                    >
                      <p className="break-all font-mono">{spend.txHash}</p>
                      <p className="break-all">
                        {spend.status} · {formatUnits(BigInt(spend.amount), 6)}{" "}
                        {scope.symbol} to {spend.to}
                      </p>
                      {spend.status === "pending" && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !consent}
                            onClick={() =>
                              execute(async assert => {
                                const captured = vault.capture(),
                                  status = await reconcileStealthSpend(
                                    client(),
                                    spend.txHash as Hex
                                  );
                                captured.assert();
                                assert();
                                await vault.change(current => ({
                                  ...current,
                                  spends: current.spends.map(item =>
                                    item.txHash === spend.txHash
                                      ? { ...item, status }
                                      : item
                                  ),
                                }));
                                setMessage(`Transfer status: ${status}.`);
                              })
                            }
                          >
                            Reconcile receipt
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !consent}
                            onClick={() =>
                              execute(async assert => {
                                const captured = vault.capture();
                                await retryStealthSpend(client(), spend, () => {
                                  captured.assert();
                                  assert();
                                });
                                setMessage(
                                  `Identical signed transfer rebroadcast: ${spend.txHash}. No fee, amount or destination was changed.`
                                );
                              })
                            }
                          >
                            Rebroadcast identical signed transfer
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {tab === "announce" && (
        <div className="space-y-5">
          <Card title="Payment recovery file">
            <p className="text-sm leading-relaxed text-muted-foreground">
              A recovery file contains public address-discovery data. The
              receiver can import it locally even if no public announcement was
              sent. Keep stealth seed backups private.
            </p>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Payment recovery JSON file"
              className={FIELD}
              disabled={busy}
              onChange={event =>
                execute(async assert => {
                  const packet = parseStealthPaymentPacket(
                    await fileText(event.target.files?.[0])
                  );
                  assert();
                  setPacketText(JSON.stringify(packet, null, 2));
                  setPaymentHash("");
                  setAnnouncement(null);
                })
              }
            />
            <textarea
              className={`${FIELD} min-h-40 font-mono text-xs`}
              aria-label="Payment recovery JSON"
              value={packetText}
              disabled={busy}
              onChange={event => {
                setPacketText(event.target.value);
                setAnnouncement(null);
              }}
            />
            <Button
              variant="outline"
              disabled={busy || !consent || !state?.backupVerified}
              onClick={() =>
                execute(async assert => {
                  await recoverIntoInbox(currentPacket(), assert);
                })
              }
            >
              Recover this address into my inbox
            </Button>
          </Card>
          <Card title="Publish an ERC-5564 announcement">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Optional after a finalized {scope.symbol} payment. A separate
              public transaction publishes its discovery data. Its signing
              wallet is publicly visible. The existing pool relayer does not pay
              this gas.
            </p>
            <label className="block space-y-2">
              <span className="text-sm">
                Payment transaction hash (if missing from the recovery file)
              </span>
              <input
                className={FIELD}
                value={paymentHash}
                disabled={busy}
                onChange={event => {
                  setPaymentHash(event.target.value);
                  setAnnouncement(null);
                }}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="flex flex-wrap gap-3">
              {!wallet &&
                ["metaMask", "rabby"].map(id => (
                  <Button
                    key={id}
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      execute(async assert => {
                        await walletSession.connect(id as "metaMask" | "rabby");
                        assert();
                        setAnnouncement(null);
                      })
                    }
                  >
                    Connect {id === "metaMask" ? "MetaMask" : "Rabby"}
                  </Button>
                ))}
            </div>
            {wallet && (
              <p className="break-all text-xs">Announcement signer: {wallet}</p>
            )}
            <Button
              variant="outline"
              disabled={busy || !consent || !packetText}
              onClick={() =>
                execute(async assert => {
                  const packet = currentPacket(),
                    prepared = await prepareStealthAnnouncement(
                      client(),
                      packet
                    );
                  assert();
                  setAnnouncement({
                    packet,
                    amount: prepared.amount,
                    reviewedAt: Date.now(),
                  });
                })
              }
            >
              Verify payment and review announcement
            </Button>
            {announcement && (
              <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
                <p className="break-all">
                  Publish discovery for {formatUnits(announcement.amount, 6)}{" "}
                  {scope.symbol} at {announcement.packet.address}.
                </p>
                <p className="break-all text-xs text-muted-foreground">
                  {scope.label} · value 0 ETH · ERC-5564 announcer{" "}
                  {STEALTH_ANNOUNCER}. Wallet gas is additional.
                </p>
                <Button
                  disabled={busy || !wallet || !consent}
                  onClick={() =>
                    execute(async assert => {
                      const source = await walletSession.provider();
                      if (
                        !source ||
                        Date.now() - announcement.reviewedAt > 60_000
                      )
                        throw new Error(
                          "Connect an announcement wallet and refresh the review"
                        );
                      if (
                        JSON.stringify(currentPacket()) !==
                        JSON.stringify(announcement.packet)
                      )
                        throw new Error("Announcement changed after review");
                      if (
                        Number(
                          await source.request({ method: "eth_chainId" })
                        ) !== scope.chainId
                      ) {
                        try {
                          await source.request({
                            method: "wallet_switchEthereumChain",
                            params: [
                              { chainId: `0x${scope.chainId.toString(16)}` },
                            ],
                          });
                        } catch (error: any) {
                          if (
                            Number(error?.code ?? error?.cause?.code) !== 4902
                          )
                            throw error;
                          await source.request({
                            method: "wallet_addEthereumChain",
                            params: [
                              {
                                chainId: `0x${scope.chainId.toString(16)}`,
                                chainName: chain.name,
                                nativeCurrency: chain.nativeCurrency,
                                rpcUrls: [...chain.rpcUrls.default.http],
                                blockExplorerUrls: chain.blockExplorers
                                  ? [chain.blockExplorers.default.url]
                                  : [],
                              },
                            ],
                          });
                          await source.request({
                            method: "wallet_switchEthereumChain",
                            params: [
                              { chainId: `0x${scope.chainId.toString(16)}` },
                            ],
                          });
                        }
                      }
                      if (
                        Number(
                          await source.request({ method: "eth_chainId" })
                        ) !== scope.chainId
                      )
                        throw new Error(
                          "The announcement wallet did not switch to the selected network"
                        );
                      const accounts = await source.request({
                        method: "eth_accounts",
                      });
                      if (accounts[0]?.toLowerCase() !== wallet.toLowerCase())
                        throw new Error(
                          "Announcement wallet changed. Connect and review again"
                        );
                      const prepared = await prepareStealthAnnouncement(
                        client(),
                        announcement.packet
                      );
                      assert();
                      if (
                        prepared.amount !== announcement.amount ||
                        Date.now() - announcement.reviewedAt > 60_000
                      )
                        throw new Error("Refresh the announcement review");
                      // Public RPC review may take time. A disconnect or connector/account change in that window
                      // invalidates the signer just as it invalidates the shared header's connected state.
                      if (
                        (await walletSession.provider()) !== source ||
                        walletSession.snapshot().address?.toLowerCase() !==
                          accounts[0].toLowerCase()
                      )
                        throw new Error(
                          "Announcement wallet changed. Connect and review again"
                        );
                      assert();
                      const signer = createWalletClient({
                        chain,
                        transport: custom(source),
                      });
                      const txHash = await signer.writeContract({
                        account: accounts[0],
                        chain,
                        address: prepared.address,
                        abi: prepared.abi,
                        functionName: prepared.functionName,
                        args: prepared.args,
                      });
                      assert();
                      setAnnouncement(null);
                      setMessage(
                        `Announcement submitted: ${txHash}. The receiver can scan it after finalization. An unanswered wallet response does not prove it was not sent.`
                      );
                    })
                  }
                >
                  Confirm announcement in my wallet
                </Button>
              </div>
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
