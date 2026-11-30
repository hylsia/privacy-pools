import { useState } from "react";
import type { Hex } from "viem";
import { Button } from "@/components/ui/button";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { explorerAddressUrl } from "@/privacy/config";
import type { FundingTransfer } from "@/privacy/privateFundHistory";
import type { FundingObservation } from "@/privacy/fundingJournal";
import { INSET } from "./ui";

export function PrivateFundProgress({
  transfer,
  observation,
}: {
  transfer: FundingTransfer;
  observation?: FundingObservation;
}) {
  const candidates = observation?.candidates ?? [];
  const credit = observation?.credit;
  const phases = [
    [
      "Proof",
      transfer.metrics?.proofReadyAt
        ? "Generated on this device"
        : "Submitted with the source withdrawal",
    ],
    [
      "Source withdrawal",
      transfer.status === "confirmed"
        ? "Confirmed on source chain"
        : transfer.status === "pending"
          ? "Awaiting source confirmation"
          : "Receipt needs checking",
    ],
    [
      "Bridge",
      !candidates.length
        ? "No matching activity checked yet"
        : `${candidates.length} matching candidate${candidates.length === 1 ? "" : "s"} · ${[...new Set(candidates.map(c => c.status))].join(", ")}`,
    ],
    [
      "Destination",
      credit
        ? "pUSD receipt verified · source attribution unconfirmed"
        : "Destination credit not verified",
    ],
  ];
  const metrics = transfer.metrics;
  const proofSeconds =
    metrics?.proofReadyAt && metrics.proofStartedAt
      ? Math.max(0, (metrics.proofReadyAt - metrics.proofStartedAt) / 1000)
      : null;
  const sourceSeconds =
    metrics?.sourceConfirmedAt && metrics.submittedAt
      ? Math.max(0, (metrics.sourceConfirmedAt - metrics.submittedAt) / 1000)
      : null;
  return (
    <div className="space-y-3">
      <ol className="flex flex-col gap-3" aria-label="Funding progress">
        {phases.map(([title, value], i) => (
          <li
            key={title}
            className="rounded-lg border border-border/60 p-3 text-sm"
          >
            <p className="text-xs text-muted-foreground">
              {i + 1}. {title}
            </p>
            <p className="mt-1 font-medium">{value}</p>
          </li>
        ))}
      </ol>
      {(proofSeconds !== null || sourceSeconds !== null) && (
        <p className="text-xs text-muted-foreground">
          Measured locally:{" "}
          {proofSeconds !== null ? `proof ${proofSeconds.toFixed(1)}s` : ""}
          {proofSeconds !== null && sourceSeconds !== null ? " · " : ""}
          {sourceSeconds !== null
            ? `source confirmation ${sourceSeconds.toFixed(1)}s`
            : ""}
          . Bridge estimates are separate from these measurements.
        </p>
      )}
      {observation && (
        <p className="text-xs text-muted-foreground">
          Last bridge check: {new Date(observation.checkedAt).toLocaleString()}.{" "}
          {credit
            ? "The saved receipt records a net pUSD credit to your account. It does not prove which source transfer funded it, or your current spendable Polymarket balance."
            : "Matching amount and timing do not prove completion of this source transfer."}
        </p>
      )}
    </div>
  );
}

/** A lost relayer response is not permission to resubmit. Recover only with a receipt bound to the exact nullifier. */
export function PrivateFundRecovery() {
  const { fundingJournal, activity, checkFundingSource } = usePrivacy();
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const uncertain = fundingJournal.attempts.filter(
    a => a.outcome === "unknown" && !a.txHash
  );
  if (!uncertain.length) return null;
  const recover = async (id: string) => {
    setChecking(id);
    setMessage(null);
    try {
      await checkFundingSource(id, hashes[id] as Hex);
      setMessage(
        "Matching withdrawal confirmed. Its receipt is now in funding history."
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setChecking(null);
    }
  };
  return (
    <section className={`${INSET} space-y-3 p-4`} aria-label="Funding recovery">
      <h3 className="font-semibold">Funding attempts to recover</h3>
      <p className="text-sm text-muted-foreground">
        A relayer request may have been sent without a transaction hash being
        saved. These notes are reserved to prevent a duplicate attempt. Checking
        a source receipt shares that public hash with your configured RPC.
      </p>
      {uncertain.map(a => {
        const entry = activity.find(e => e.id === a.id);
        const poolLink = explorerAddressUrl(a.chainId, a.pool);
        return (
          <div key={a.id} className="space-y-2 border-t border-border/60 pt-3">
            <p className="text-sm">
              {new Date(a.startedAt).toLocaleString()} · chain {a.chainId}
              {activity.some(e => e.id === a.id)
                ? ""
                : " · original activity unavailable; restore its device history before recovery"}
            </p>
            {entry?.funding && (
              <div className="space-y-1 text-xs text-muted-foreground">
                <p className="break-all">
                  Reviewed bridge recipient:{" "}
                  <span className="font-mono">{entry.funding.recipient}</span>
                </p>
                <p className="break-all">
                  Polymarket account:{" "}
                  <span className="font-mono">{entry.funding.wallet}</span>
                </p>
                <p className="break-all">
                  Spent nullifier to match:{" "}
                  <span className="font-mono">
                    {entry.fundingNullifier ?? "Not available"}
                  </span>
                </p>
              </div>
            )}
            {poolLink && (
              <a
                href={poolLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-sm text-primary hover:underline"
              >
                Find the withdrawal in the pool explorer
              </a>
            )}
            <label className="block text-sm">
              Source transaction hash
              <input
                className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs"
                placeholder="0x…"
                value={hashes[a.id] ?? ""}
                onChange={e =>
                  setHashes(v => ({ ...v, [a.id]: e.target.value.trim() }))
                }
                autoComplete="off"
                spellCheck={false}
                disabled={!!checking}
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !!checking || !/^0x[\da-fA-F]{64}$/.test(hashes[a.id] ?? "")
              }
              onClick={() => void recover(a.id)}
            >
              {checking === a.id
                ? "Verifying receipt…"
                : "Recover matching withdrawal"}
            </Button>
          </div>
        );
      })}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
