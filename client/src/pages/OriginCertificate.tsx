/** Certificate dashboard: shared EVM connection and shell, outside pool-vault/tRPC providers. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { formatUnits } from "viem";
import { Button } from "@/components/ui/button";
import {
  ORIGIN_CLAIM,
  ORIGIN_MAX_BYTES,
  ORIGIN_POOL,
  OriginError,
  createOriginChallenge,
  originDigest,
  parseOriginCertificate,
  parseOriginChallenge,
  serializeOriginCertificate,
  unsignedOriginCertificate,
  validateOriginChallenge,
  type OriginCertificate,
  type OriginPayload,
} from "@shared/privacy/originCertificate";
import {
  readOriginPayload,
  verifyOriginCertificate,
  type OriginStep,
} from "@shared/privacy/originVerification";
import { originRpc, ORIGIN_DEFAULT_RPC } from "@/privacy/originRpc";
import { browserOriginLedger } from "@/privacy/originLedger";
import { takeOriginCandidates } from "@/privacy/originHandoff";
import { signOriginCertificate } from "@/privacy/originSigning";
import { useWalletSession } from "@/privacy/useWalletSession";
import OriginDashboardShell from "@/components/privacy/OriginDashboardShell";
import { CARD as WORKSPACE_CARD } from "@/components/privacy/ui";
import { isOriginCreateArea, ORIGIN_VERIFY_PATH } from "@/areas";

const FIELD =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary disabled:opacity-60";
const CARD = `${WORKSPACE_CARD} p-5 sm:p-6`;
const vaultHref = "/pools/vault?environment=ethereum-mainnet&asset=usdc";
function download(text: string, name: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function utc(seconds: string) {
  try {
    return new Date(Number(seconds) * 1000).toISOString();
  } catch {
    return `Unix seconds: ${seconds}`;
  }
}
function Field({
  title,
  children,
  hint,
}: {
  title: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium">{title}</span>
      {children}
      {hint && (
        <span className="block text-xs leading-relaxed text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}
function CertificateView({
  certificate,
  accepted,
}: {
  certificate: OriginCertificate;
  accepted: boolean;
}) {
  const p = certificate.payload,
    w = p.withdrawal,
    a = p.asp;
  const rows = [
    ["Scope", "Ethereum Mainnet / USDC / Level 1"],
    ["Pool", p.pool],
    ["Withdrawal transaction", w.transactionHash],
    [
      "Block / transaction / log",
      `${w.blockNumber} / ${w.transactionIndex} / ${w.logIndex}`,
    ],
    ["Withdrawal time (UTC)", utc(w.blockTimestamp)],
    ["Recipient", w.recipient],
    ["Relayer", w.relayer],
    ["Gross (USDC)", formatUnits(BigInt(w.grossBaseUnits), 6)],
    ["Fee (USDC)", formatUnits(BigInt(w.feeBaseUnits), 6)],
    [
      "Net (USDC)",
      formatUnits(BigInt(w.grossBaseUnits) - BigInt(w.feeBaseUnits), 6),
    ],
    ["Historical ASP root", a.root],
    ["Publication transaction", a.publication.transactionHash],
    [
      "Publication block / log",
      `${a.publication.blockNumber} / ${a.publication.logIndex}`,
    ],
    ["Historical publisher", a.publication.publisher],
    [
      "Screening policy",
      "Version 1; operator claims are not independently audited",
    ],
    ["Published recipe", a.record.cid],
    ["Verifier", certificate.attestation.challenge.verifierId],
    ["Challenge nonce", certificate.attestation.challenge.nonce],
    [
      "Challenge expires (UTC)",
      utc(certificate.attestation.challenge.expiresAt),
    ],
    ["Certificate digest (EIP-712)", originDigest(certificate)],
  ];
  return (
    <section
      className={`${CARD} origin-print-view mt-6`}
      aria-label="Certificate print view"
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">
        Hylsia / Funds origin
      </p>
      <h2 className="mt-2 text-xl font-semibold">
        Withdrawal association-set certificate
      </h2>
      <p className="mt-2 text-sm font-medium">
        {accepted
          ? "Verified for this challenge on this device"
          : "Recipient-signed certificate; independent verification required"}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {ORIGIN_CLAIM}
      </p>
      <dl className="mt-5 divide-y divide-border text-sm">
        {rows.map(([key, value]) => (
          <div key={key} className="grid gap-1 py-2.5 sm:grid-cols-[180px_1fr]">
            <dt className="font-medium text-muted-foreground">{key}</dt>
            <dd className="min-w-0 break-all font-mono text-xs leading-relaxed">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-muted-foreground">
        This printout is a human-readable view, not a verification proof by
        itself. Use the JSON and an independently selected Ethereum RPC. RPC
        truthfulness and the deployed single-operator setup remain trust
        assumptions. A past acceptance does not refresh an expired challenge.
      </p>
    </section>
  );
}

export default function OriginCertificatePage() {
  const walletSession = useWalletSession();
  const [location] = useLocation();
  const create = isOriginCreateArea(location);
  const [candidates] = useState(takeOriginCandidates);
  const [selected, setSelected] = useState(candidates[0]?.txHash ?? "");
  const [rpc, setRpc] = useState<string>(ORIGIN_DEFAULT_RPC);
  const [consent, setConsent] = useState(false);
  const [json, setJSON] = useState("");
  const [challenge, setChallenge] = useState("");
  const [verifier, setVerifier] = useState("");
  const [payload, setPayload] = useState<OriginPayload | null>(null);
  const [certificate, setCertificate] = useState<OriginCertificate | null>(
    null
  );
  const [steps, setSteps] = useState<OriginStep[]>([]);
  const [message, setMessage] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useRef(0),
    controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      run.current++;
      controller.current?.abort();
    };
  }, [create]);
  const reset = (clearPayload = false) => {
    run.current++;
    controller.current?.abort();
    setBusy(false);
    setCertificate(null);
    setAccepted(false);
    setSteps([]);
    setMessage("");
    if (clearPayload) setPayload(null);
  };
  const execute = async (
    work: (
      id: number,
      signal: AbortSignal,
      progress: (step: OriginStep) => void
    ) => Promise<void>
  ) => {
    const id = ++run.current;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setCertificate(null);
    setAccepted(false);
    setSteps([]);
    setMessage("");
    const progress = (step: OriginStep) => {
      if (mounted.current && id === run.current)
        setSteps(list => [...list, step]);
    };
    try {
      await work(id, abort.signal, progress);
    } catch (e) {
      if (mounted.current && id === run.current) {
        const error =
          e instanceof OriginError
            ? e
            : new OriginError(
                "incomplete",
                "The operation could not be completed. No verified result was issued."
              );
        setSteps(list => [
          ...list,
          {
            label: "No verified result",
            detail: error.message,
            status: error.status,
          },
        ]);
        setMessage(error.message);
      }
    } finally {
      if (mounted.current && id === run.current) setBusy(false);
    }
  };
  const read = () =>
    execute(async (id, signal, progress) => {
      if (!consent)
        throw new OriginError(
          "failed",
          "Confirm the RPC privacy notice before reading the chain."
        );
      if (!candidates.some(c => c.txHash === selected))
        throw new OriginError(
          "failed",
          "Select a withdrawal found in your unlocked vault first."
        );
      setPayload(null);
      const data = await readOriginPayload(
        originRpc(rpc, signal),
        selected as `0x${string}`,
        progress
      );
      if (id === run.current && mounted.current) {
        setPayload(data);
        setMessage(
          "Chain checks passed. Add your verifier's fresh challenge, then sign with the recipient wallet."
        );
      }
    });
  const sign = (wallet: "metaMask" | "rabby") =>
    execute(async (id, _signal, progress) => {
      if (!payload || !consent)
        throw new OriginError(
          "failed",
          "Read and review the withdrawal before signing."
        );
      const expected = parseOriginChallenge(challenge);
      validateOriginChallenge(expected);
      await walletSession.connect(wallet);
      const provider = await walletSession.provider();
      const signingAccount = walletSession.snapshot();
      const signed = await signOriginCertificate(
        unsignedOriginCertificate(payload, expected),
        provider,
        {
          connectedAddress: signingAccount.address,
          assertCurrent: () => {
            const live = walletSession.snapshot();
            if (
              !mounted.current ||
              id !== run.current ||
              live.status !== "connected" ||
              live.address !== signingAccount.address ||
              live.connector?.uid !== signingAccount.connector?.uid ||
              live.chainId !== signingAccount.chainId
            )
              throw new Error(
                "Signing cancelled after the wallet or page changed"
              );
          },
        }
      );
      if (mounted.current && id === run.current) {
        setCertificate(signed);
        setMessage(
          "Recipient signature checked locally. Download JSON and share it with your verifier manually."
        );
        progress({
          label: "Recipient attestation created",
          status: "passed",
          detail:
            "Off-chain signature only. No token approval or transaction was requested.",
        });
      }
    });
  const verify = () =>
    execute(async (id, signal, progress) => {
      if (!consent)
        throw new OriginError(
          "failed",
          "Confirm the RPC privacy notice before verification."
        );
      const expected = parseOriginChallenge(challenge);
      const checked = parseOriginCertificate(json);
      const result = await verifyOriginCertificate({
        certificate: checked,
        expectedChallenge: expected,
        client: originRpc(rpc, signal),
        ledger: {
          consume: c => {
            if (id !== run.current || !mounted.current)
              throw new OriginError(
                "incomplete",
                "Verification was cancelled."
              );
            return browserOriginLedger().consume(c);
          },
        },
        onStep: progress,
      });
      if (mounted.current && id === run.current) {
        setCertificate(result);
        setAccepted(true);
        setMessage(
          "Verified for this challenge. The nonce has been accepted on this verifier device."
        );
      }
    });
  return (
    <OriginDashboardShell create={create} busy={busy}>
      <div className="pb-4">
        <div className="origin-controls">
          <header className="pools-page-heading mb-7 flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Ethereum USDC / Level 1
              </p>
              <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
                Funds origin
              </h1>
              <p className="mt-2.5 max-w-xl text-base leading-relaxed text-muted-foreground">
                {create
                  ? "Create a funds origin certificate"
                  : "Verify a funds origin certificate"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                asChild
                variant="outline"
                className="h-11 rounded-lg px-4"
              >
                <a href={vaultHref}>My vault</a>
              </Button>
              <Button asChild className="h-11 rounded-lg px-4">
                {create ? (
                  <Link href={ORIGIN_VERIFY_PATH}>Verify a certificate</Link>
                ) : (
                  <a href={vaultHref}>Create from My vault</a>
                )}
              </Button>
            </div>
          </header>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {ORIGIN_CLAIM}
          </p>
          <p className="mt-2 max-w-3xl text-xs text-muted-foreground">
            Certificate data stays on your device. Scope: EOA recipient, direct
            pool withdrawal, screening policy v1.
          </p>
          {!create && (
            <nav
              aria-label="Certificate workflow"
              className="mt-6 rounded-xl border border-border p-4 text-sm"
            >
              <ol className="flex flex-wrap gap-x-6 gap-y-3">
                <li>
                  <a
                    className="text-primary underline underline-offset-4"
                    href="#origin-challenge"
                  >
                    1. Create a challenge
                  </a>
                </li>
                <li>
                  <a
                    className="text-primary underline underline-offset-4"
                    href="#origin-share"
                  >
                    2. Share with the recipient
                  </a>
                </li>
                <li>
                  <a
                    className="text-primary underline underline-offset-4"
                    href="#origin-certificate"
                  >
                    3. Verify the certificate
                  </a>
                </li>
              </ol>
              <p className="mt-3 text-muted-foreground">
                New here?{" "}
                <Link
                  href="/funds-origin"
                  className="text-primary underline underline-offset-4"
                >
                  Try the wallet-free educational example
                </Link>
                .
              </p>
            </nav>
          )}
          <div className="mt-7 grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
            <div className="space-y-5">
              {!create && (
                <section
                  className={`${CARD} space-y-4`}
                  id="origin-challenge"
                  aria-label="Issue challenge"
                >
                  <h2 className="text-lg font-semibold">
                    1. Create a challenge
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Generate locally and send it directly to the recipient. Keep
                    your own copy. Expires after 15 minutes.
                  </p>
                  <Field
                    title="Your verifier identity"
                    hint="Use an HTTPS origin or organization ID agreed through an authenticated channel. This value is never opened as a URL."
                  >
                    <input
                      className={FIELD}
                      value={verifier}
                      maxLength={256}
                      onChange={e => setVerifier(e.target.value)}
                      placeholder="https://verifier.example"
                      autoComplete="off"
                    />
                  </Field>
                  <Button
                    variant="outline"
                    disabled={busy || !verifier}
                    onClick={() => {
                      try {
                        const c = createOriginChallenge(verifier);
                        reset();
                        setChallenge(JSON.stringify(c, null, 2));
                      } catch {
                        setMessage(
                          "Enter a valid verifier identity (1–256 printable ASCII characters)."
                        );
                      }
                    }}
                  >
                    Generate random challenge
                  </Button>
                  <h3 id="origin-share" className="pt-3 font-semibold">
                    2. Share directly with the recipient
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Send the downloaded challenge through a trusted channel.
                    Keep your own copy. The recipient returns a signed
                    certificate; then continue with step 3 below.
                  </p>
                  <Button
                    variant="outline"
                    disabled={!challenge || busy}
                    onClick={() => {
                      try {
                        download(
                          JSON.stringify(
                            parseOriginChallenge(challenge),
                            null,
                            2
                          ),
                          "origin-challenge.json"
                        );
                      } catch {
                        setMessage(
                          "Enter a valid challenge before exporting it."
                        );
                      }
                    }}
                  >
                    Download challenge
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Single-use acceptance is coordinated across tabs on this
                    device. Other devices require your own shared ledger.
                    Clearing browser storage removes this replay protection.
                  </p>
                </section>
              )}

              <section
                className={`${CARD} space-y-4`}
                aria-label={
                  create ? "Certificate creation" : "Certificate import"
                }
                id="origin-certificate"
              >
                <h2 className="text-base font-semibold">
                  {create
                    ? "1. Select your withdrawal"
                    : "3. Import and verify the returned certificate"}
                </h2>
                {create ? (
                  <>
                    {!candidates.length ? (
                      <p className="text-sm text-muted-foreground">
                        Open My vault, unlock your Ethereum USDC vault, and
                        choose Create funds origin certificate. Reloading this
                        workspace clears its in-memory withdrawal selection.
                      </p>
                    ) : (
                      <Field title="Confirmed private withdrawal">
                        <select
                          className={FIELD}
                          value={selected}
                          disabled={busy}
                          onChange={e => {
                            reset(true);
                            setSelected(e.target.value as typeof selected);
                          }}
                        >
                          {candidates.map(c => (
                            <option key={c.txHash} value={c.txHash}>
                              {c.txHash} ({c.source})
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <p className="break-all text-xs text-muted-foreground">
                      Fixed pool: {ORIGIN_POOL}. Full, partial and change-note
                      withdrawals use the same certificate. Ragequit is not
                      eligible.
                    </p>
                  </>
                ) : (
                  <>
                    <Field title="Certificate JSON">
                      <textarea
                        className={`${FIELD} min-h-52 font-mono text-xs`}
                        maxLength={ORIGIN_MAX_BYTES}
                        value={json}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={e => {
                          reset();
                          setJSON(e.target.value);
                        }}
                        placeholder="Paste the Level-1 certificate JSON"
                      />
                    </Field>
                    <Field
                      title="Or choose a local JSON file"
                      hint="Maximum 64 KiB. Files stay in this browser."
                    >
                      <input
                        type="file"
                        accept=".json,application/json"
                        className={FIELD}
                        onChange={async e => {
                          const file = e.target.files?.[0];
                          reset();
                          if (!file) return;
                          const id = run.current;
                          if (file.size > ORIGIN_MAX_BYTES) {
                            setMessage("File exceeds the 64 KiB limit.");
                            return;
                          }
                          try {
                            const data = await file.text();
                            if (id === run.current && mounted.current)
                              setJSON(data);
                          } catch {
                            setMessage("The local file could not be read.");
                          }
                        }}
                      />
                    </Field>
                  </>
                )}
              </section>
              <section
                className={`${CARD} scroll-mt-24 space-y-4`}
                id="origin-rpc"
                aria-label="Independent RPC"
              >
                <h2 className="text-base font-semibold">
                  {create
                    ? "2. Read canonical chain evidence"
                    : "Independent chain verification"}
                </h2>
                <details
                  open={create}
                  className="rounded-lg border border-border p-4"
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    Advanced: choose an archival Ethereum RPC
                  </summary>
                  <div className="mt-4">
                    <Field
                      title="Ethereum Mainnet RPC URL"
                      hint="Public chain lookups go only to this RPC. It can observe the transaction hash, IP address and timing. Use your own node if preferred."
                    >
                      <input
                        type="url"
                        className={FIELD}
                        value={rpc}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={e => {
                          reset(true);
                          setConsent(false);
                          setRpc(e.target.value);
                        }}
                      />
                    </Field>
                  </div>
                </details>
                <p className="break-all text-sm text-muted-foreground">
                  Selected RPC: {rpc}
                </p>
                <label className="flex items-start gap-3 text-sm leading-relaxed">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={e => {
                      reset();
                      setConsent(e.target.checked);
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    I understand that the selected RPC receives public chain
                    lookups. The certificate, challenge and signature are not
                    uploaded to Hylsia or the RPC. A dishonest RPC remains a
                    trust limitation.
                  </span>
                </label>
                {create && (
                  <Button
                    disabled={busy || !consent || !candidates.length}
                    onClick={read}
                  >
                    {busy ? "Checking…" : "Read chain and prepare draft"}
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">
                  Historical logs, archival contract reads and finalized blocks
                  are required. Missing data produces an incomplete result, with
                  no fallback to Hylsia.
                </p>
              </section>
              <section
                className={`${CARD} space-y-4`}
                aria-label="Verifier challenge"
              >
                <h2 className="text-base font-semibold">
                  {create
                    ? "3. Import the verifier's fresh challenge"
                    : "Confirm your independently retained challenge"}
                </h2>
                <Field
                  title="Expected challenge JSON"
                  hint={
                    create
                      ? "Obtain this directly from your verifier. Confirm its identity and expiry before signing."
                      : "Enter your independently retained nonce, verifier ID and times. Do not use the uploaded certificate as the source of your expected challenge."
                  }
                >
                  <textarea
                    className={`${FIELD} min-h-36 font-mono text-xs`}
                    value={challenge}
                    maxLength={4096}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={e => {
                      reset();
                      setChallenge(e.target.value);
                    }}
                    placeholder={
                      '{"verifierId":"...","nonce":"0x...","issuedAt":"...","expiresAt":"..."}'
                    }
                  />
                </Field>
                {create ? (
                  <>
                    {payload && (
                      <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed">
                        <p className="font-semibold">Review before signing</p>
                        <p className="mt-1 break-all">
                          Recipient: {payload.withdrawal.recipient}
                        </p>
                        <p>
                          Gross:{" "}
                          {formatUnits(
                            BigInt(payload.withdrawal.grossBaseUnits),
                            6
                          )}{" "}
                          USDC; fee:{" "}
                          {formatUnits(
                            BigInt(payload.withdrawal.feeBaseUnits),
                            6
                          )}{" "}
                          USDC.
                        </p>
                        <p className="mt-2">
                          The file reveals this public withdrawal, screening
                          record and your relationship with the verifier. No
                          seed, note secret, selected deposit or change path is
                          exported. Small association sets and public
                          timing/amounts can still reveal a likely origin.
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Sign an off-chain EIP-712 message with the recipient EOA
                      on Ethereum. No token approval or transaction is
                      requested. Your wallet provider may observe the signing
                      request.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {walletSession.address &&
                      walletSession.connector &&
                      ["metaMask", "rabby"].includes(
                        walletSession.connector.id
                      ) ? (
                        <Button
                          disabled={busy || !payload || !challenge || !consent}
                          onClick={() =>
                            void sign(
                              walletSession.connector!.id as
                                | "metaMask"
                                | "rabby"
                            )
                          }
                        >
                          Sign with {walletSession.connector.name}
                        </Button>
                      ) : (
                        <>
                          <Button
                            disabled={
                              busy || !payload || !challenge || !consent
                            }
                            onClick={() => void sign("metaMask")}
                          >
                            Sign with MetaMask
                          </Button>
                          <Button
                            variant="outline"
                            disabled={
                              busy || !payload || !challenge || !consent
                            }
                            onClick={() => void sign("rabby")}
                          >
                            Sign with Rabby
                          </Button>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <Button
                    disabled={busy || !json || !challenge || !consent}
                    onClick={verify}
                  >
                    {busy ? "Verifying…" : "Verify certificate"}
                  </Button>
                )}
              </section>
            </div>
            <aside className="space-y-5">
              <section
                className={`${CARD} space-y-4`}
                aria-live="polite"
                aria-label="Verification steps"
              >
                <h2 className="font-semibold">
                  {create
                    ? "Preparation and attestation"
                    : "Verification steps"}
                </h2>
                {!steps.length && (
                  <p className="text-xs text-muted-foreground">
                    No chain reads run before your explicit action.
                  </p>
                )}
                <ol className="space-y-3">
                  {steps.map((step, index) => (
                    <li
                      key={`${index}:${step.label}`}
                      className="rounded-lg border border-border p-3"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wide">
                        {step.status}
                      </p>
                      <p className="mt-1 text-sm font-medium">{step.label}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {step.detail}
                      </p>
                    </li>
                  ))}
                </ol>
                {busy && <p className="text-sm">Reading public history…</p>}
                {message && (
                  <p className="text-sm leading-relaxed" role="status">
                    {message}
                  </p>
                )}
                {busy && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      reset();
                      setMessage("Cancelled. No verified result was issued.");
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </section>
            </aside>
          </div>
          {certificate && (
            <div className="mt-6 flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  download(
                    serializeOriginCertificate(certificate),
                    "funds-origin-certificate.json"
                  )
                }
              >
                Download certificate JSON
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                Print / Save as PDF
              </Button>
            </div>
          )}
        </div>
        {certificate && (
          <CertificateView certificate={certificate} accepted={accepted} />
        )}
      </div>
    </OriginDashboardShell>
  );
}
