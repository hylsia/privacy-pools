import { Link } from "wouter";
import { CheckCircle2, Clock, Info } from "@/components/icons";
import ConnectionSettings from "@/components/pools/ConnectionSettings";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { useRelayerQuotes, useSelectedRelayer } from "@/privacy/useRelayer";
import { validRelayerQuote } from "@/privacy/relayers";
import { usePoolServices, useOwnAndWallet } from "./PrivacyCheck";
import { CARD } from "./ui";
import { useASPStatusOf } from "./Screening";
import { privateFundingCoverPreflight } from "@/privacy/privateFundCover";
import { privateFundingRelayerBlocker } from "@/privacy/privateFundWorkflow";
import { ASSET_SYMBOL, formatPoolAmount } from "@/privacy/format";

/** Only shared public state and inputless quotes. Never asks a service about a note or a destination. */
export default function PrivateFundReadiness() {
  const { activePool, pool } = usePrivacy();
  const services = usePoolServices();
  const own = useOwnAndWallet();
  const { screening } = useASPStatusOf(activePool);
  const chosen = useSelectedRelayer();
  const quotes = useRelayerQuotes();
  const quote = Array.isArray(quotes.data?.quotes)
    ? quotes.data.quotes.find(
        row =>
          row &&
          activePool &&
          row.chainId === activePool.chainId &&
          typeof row.pool === "string" &&
          row.pool.toLowerCase() === activePool.pool.toLowerCase()
      )
    : undefined;
  const mainnet = !!activePool && [1, 4663].includes(activePool.chainId);
  const rootReady =
    pool.status === "ready" && pool.inSync && pool.aspRoot !== 0n;
  const relayerProblem = quote?.available ? privateFundingRelayerBlocker(quote.relayer, own.addresses) : null;
  const relayerReady =
    !!quote &&
    validRelayerQuote(quote) &&
    !relayerProblem &&
    quote.available &&
    (chosen.origin !== null ||
      services.status !== "ready" ||
      services.relayerAvailable);
  const cover = privateFundingCoverPreflight({
    synced: pool.status === "ready" && pool.inSync && pool.historyVerified !== false,
    currentRoot: pool.aspRoot, events: pool.events, screening, own,
  });
  const rows = [
    {
      ready: mainnet,
      title: "Source network",
      text: mainnet
        ? "Supported mainnet selected. Token and bridge minimums are checked again during review."
        : "Choose an Ethereum or Robinhood mainnet pool. Polymarket funding is unavailable on testnet.",
    },
    {
      ready: rootReady,
      title: "ASP eligibility",
      text:
        pool.status === "error"
          ? "Pool data could not be verified. Sync the pool before continuing."
          : pool.status !== "ready"
            ? "Checking the pool’s published eligibility root…"
            : rootReady
              ? "An ASP root is published. Your selected note must also be included and pass the withdrawal checks."
              : screening?.rootDue && screening.walletPublishable === true
                ? `${screening.snapshot.memberCount.toLocaleString("en-US")} eligible deposit${screening.snapshot.memberCount === 1 ? " is" : "s are"} ready. The authorized ASP publisher must approve the root in its wallet using the ASP publisher panel above.`
                : screening && screening.snapshot.waiting > 0 && screening.snapshot.memberCount === 0
                  ? `${screening.snapshot.waiting.toLocaleString("en-US")} deposit${screening.snapshot.waiting === 1 ? " is" : "s are"} still being screened. The publisher can publish their eligibility root once the waiting period and confirmations are complete.`
                  : "No verified ASP root is published. The pool’s publisher must review eligible deposits and publish a root before private withdrawals can proceed.",
    },
    {
      ready: cover.status === "ready" && cover.count > 0,
      title: "Cover before depositing",
      text: cover.status === "ready"
        ? cover.count === 0
          ? "No other eligible cover deposits were found after excluding your known sources and public exits. A new deposit will not enable private funding on its own."
          : `${cover.count.toLocaleString("en-US")} other eligible cover candidate${cover.count === 1 ? "" : "s"} found; largest deposit ${formatPoolAmount(cover.largest)} ${ASSET_SYMBOL}. Your chosen withdrawal amount is checked again before sending. Counts do not prove independent ownership or anonymity.`
        : cover.status === "awaiting_root"
          ? "A published eligibility root is required to verify cover. A deposit does not make private funding immediately available."
          : cover.status === "unverified"
            ? "Current cover could not be verified. Sync the pool before relying on any deposit count."
            : "Checking current cover from verified public pool history…",
    },
    {
      ready: relayerReady,
      title: "Relayer for the private route",
      text: relayerReady
        ? `A quote is available from ${chosen.label}. A relayer avoids submitting from your own wallet; amounts, timing and the anonymity set still affect privacy.`
        : relayerProblem ?? "No usable relayer quote for this pool. Private Fund requires a compatible, funded relayer. Choose one in Connection settings or wait for the Hylsia service; this flow does not submit withdrawals from your source wallet.",
    },
  ];
  return (
    <section
      className={`${CARD} fund-workspace fund-card-content`}
      aria-labelledby="fund-readiness-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="fund-readiness-title" className="text-base font-semibold">
          Before funding
        </h2>
        <ConnectionSettings triggerLabel="Choose RPC or relayer" />
      </div>
      <div className="fund-readiness-checks">
        {rows.map(row => (
          <div key={row.title} className="flex min-w-0 items-start gap-3">
            {row.ready ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                aria-hidden
              />
            ) : (
              <Clock
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            )}
            <div>
              <h3 className="text-sm font-medium">{row.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {row.text}
              </p>
            </div>
          </div>
        ))}
      </div>
      <p className="flex items-start gap-2 border-t border-border/60 pt-4 text-sm leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Published roots, passing proofs and a relayer do not guarantee
          anonymity. Read the{" "}
          <Link
            href="/pools/screening"
            className="text-primary hover:underline"
          >
            screening policy
          </Link>{" "}
          and review the form’s privacy warnings before sending.
        </span>
      </p>
    </section>
  );
}
