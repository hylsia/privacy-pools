import type { ASPStatusState, PoolServicesState } from "@/privacy/publicData";
import { workerIsHealthy } from "@shared/privacy/aspAutomation";
import { formatDelay } from "@shared/privacy/screening";
import type { ApplicationDepositPolicy } from "@shared/privacy/applicationPolicy";

/** Advisory public status. It never grants note eligibility or changes deposit safety gates. */
export function publicationReadiness(status: ASPStatusState): {
  label: string;
  detail: string;
} {
  const s = status.screening;
  if (status.status !== "ready" || !s)
    return {
      label: "Unknown",
      detail:
        "Publisher status is unavailable or stale. Root publication time cannot be estimated.",
    };
  if (s.exclusions === "invalid" || s.settling || s.walletPublishable === false)
    return {
      label: "Paused",
      detail:
        "Publication is paused by policy checks. New deposits without root inclusion must wait.",
    };
  if (
    s.automation?.state === "verified" &&
    workerIsHealthy(s.automation.worker)
  )
    return {
      label: "Automatic publisher",
      detail:
        "A fresh worker heartbeat is available. Publication still needs successful chain checks and a confirmed transaction.",
    };
  if (s.automation && s.automation.state !== "unavailable")
    return {
      label: "Publisher needs attention",
      detail:
        "The configured worker is stale or unhealthy. New root publication is not confirmed.",
    };
  if (s.publicationMode === "wallet" && s.walletPublishable)
    return {
      label: "Manual approval required",
      detail:
        "The authorized ASP publisher must approve and publish the next root. There is no guaranteed publication time.",
    };
  if (status.entry?.canPublish === true && s.autoPublish?.running)
    return {
      label: "Automatic publisher",
      detail:
        "The server reports a publication schedule. This does not guarantee the next root or its confirmation time.",
    };
  if (status.entry?.canPublish === true)
    return {
      label: "Publication on request",
      detail:
        "No automatic schedule is reported. An operator or supported publish request must trigger the next root.",
    };
  return {
    label: "Publisher needs attention",
    detail:
      "New root publication is unavailable. A note already included in a valid root may still be withdrawn.",
  };
}

export default function DepositReadiness({
  ready,
  closed,
  status,
  services,
  delaySeconds,
  confirmations,
  depositPolicy,
}: {
  ready: boolean;
  closed: boolean;
  status: ASPStatusState;
  services: PoolServicesState;
  delaySeconds: number;
  confirmations?: number;
  depositPolicy?: ApplicationDepositPolicy;
}) {
  const publication = publicationReadiness(status);
  return (
    <section
      aria-label="Deposit and withdrawal readiness"
      className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm leading-relaxed"
    >
      <h3 className="font-semibold">Before you deposit</h3>
      <dl className="mt-3 space-y-3">
        <div>
          <dt className="font-medium">
            Pool deposits: {depositPolicy?.allowed === false ? "Maintenance" : ready ? (closed ? "Closed" : "Open") : "Checking"}
          </dt>
          <dd className="text-muted-foreground">
            {depositPolicy?.allowed === false ? depositPolicy.reason : "The button below also checks your vault, wallet, balance and deposit limits."}
          </dd>
        </div>
        <div>
          <dt className="font-medium">
            New deposit private withdrawal: waiting for root inclusion
          </dt>
          <dd className="text-muted-foreground">
            Screening eligibility requires {confirmations ?? "the required"}{" "}
            confirmations
            {delaySeconds > 0
              ? ` and at least ${formatDelay(delaySeconds)} from the deposit block time`
              : ""}
            . Eligible does not mean included: a confirmed, published root must
            include the deposit, and this device must verify it. Publication
            adds waiting time.
          </dd>
        </div>
        <div>
          <dt className="font-medium">ASP: {publication.label}</dt>
          <dd className="text-muted-foreground">{publication.detail}</dd>
        </div>
        <div>
          <dt className="font-medium">
            Relayer:{" "}
            {services.status !== "ready"
              ? "Unknown"
              : services.relayerAvailable
                ? "Available"
                : "Unavailable"}
          </dt>
          <dd className="text-muted-foreground">
            {services.status === "ready" && services.relayerAvailable
              ? "A relayer can submit a valid withdrawal for a fee."
              : "You can pay your own gas with ETH if you have a spendable note and valid root inclusion. This does not bypass screening or the ASP."}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-muted-foreground">
        Public exit (ragequit) requires an unspent note, its proof, the original
        depositor wallet and gas. It reveals the deposit connection.
      </p>
    </section>
  );
}
