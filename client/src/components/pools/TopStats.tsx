import { ASSET_SYMBOL } from "@/privacy/format";
import { useEffect, useMemo, type ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { ArrowDownToLine, ArrowUpFromLine, Ethereum, Info, Layers, Users, type IconType } from "@/components/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PRIVACY_NETWORKS } from "@/privacy/config";
import { poolsForProfile } from "@/privacy/profileData";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import type { PoolsAnswer } from "@shared/privacy/api";
import { NETWORKS, networkById, type NetworkInfo } from "@shared/privacy/networks";
import { ethAmount, plural } from "./format";
import { TERMS, type Interval, type PoolRow } from "./types";

/** The human line for a failed read, shared by the header strip and the Pools table (the raw error goes to the console). */
export const POOL_DATA_UNAVAILABLE = "Pool data is unavailable right now. Please try again shortly. Figures are only ever read from public chain data.";

/**
 * How often the dashboard's pool figures update on their own: one schedule for every visitor, paused while the tab is
 * hidden (React Query's default). The server memoizes each pool's read for 5 s (server/privacy/pools.ts), so a faster
 * schedule adds no load on the public RPC per visitor.
 */
export const POOLS_REFRESH_MS = 10_000;

/**
 * The public pools list (privacy.pools): the same request for every visitor of every dashboard page, every
 * POOLS_REFRESH_MS. There is no refresh button: the figures stay live. The header strip and the search ask for the 24h
 * interval; the Pools table for the interval it shows.
 */
export function usePoolsAnswer(interval: Interval = "24h") {
  const q = trpc.privacy.pools.useQuery({ interval }, { refetchInterval: POOLS_REFRESH_MS, retry: 1 });
  const answer = useMemo(() => q.data ? poolsForProfile(q.data, PRIVACY_NETWORKS) : undefined, [q.data]);
  return { q, answer };
}

/**
 * Where the dashboard's pool figures stand, from the pools list plus this build's configuration:
 *   live     the list has at least one pool: show its figures
 *   pending  no network has a pool yet (the build has none, or the server lists none): no figures at all
 *   error    a pool is configured but no pool's public data could be read: "—" and a human line
 *   loading  the first answer is still on its way
 * A build without a pool is pending at once, even while (or if) the list request fails: there is nothing to read.
 */
export type PoolsState = "live" | "pending" | "error" | "loading";

export function poolsState(answer: PoolsAnswer | undefined, isError: boolean, configured: boolean): PoolsState {
  if (answer && answer.pools.length > 0) return "live";
  if (!configured) return "pending";
  if (answer) return answer.unavailable.length > 0 ? "error" : "pending";
  return isError ? "error" : "loading";
}

/** One network as the dashboard reports it: its pools, or why there is none to show. */
export interface NetworkReport {
  network: NetworkInfo;
  /** live: listed with figures; pending: no pool deployed yet; unavailable: a pool whose data cannot be read; loading */
  state: "live" | "pending" | "unavailable" | "loading";
  pools: PoolRow[];
}

const registryIndex = (chainId: number) => NETWORKS.findIndex((n) => n.chainId === chainId);

/**
 * Every network the dashboard reports on, in registry order (Robinhood Chain Testnet first): the server's list, or this
 * build's before the first answer (and from a server that lists no networks).
 */
export function networkReports(answer: PoolsAnswer | undefined): NetworkReport[] {
  const ids = new Set<number>(
    answer && answer.networks.length > 0 ? answer.networks.map((n) => n.chainId) : PRIVACY_NETWORKS.map((n) => n.network.chainId),
  );
  for (const p of answer?.pools ?? []) ids.add(p.chainId);
  return [...ids]
    .sort((a, b) => registryIndex(a) - registryIndex(b))
    .flatMap((chainId): NetworkReport[] => {
      const network = networkById(chainId);
      if (!network) return [];
      const pools = answer?.pools.filter((p) => p.chainId === chainId) ?? [];
      let state: NetworkReport["state"];
      if (pools.length > 0) state = "live";
      else if (!answer) {
        const built = PRIVACY_NETWORKS.find((n) => n.network.chainId === chainId);
        state = built?.problem ? "unavailable" : built && !built.pool ? "pending" : "loading";
      } else if (answer.unavailable.some((u) => u.chainId === chainId)) state = "unavailable";
      else state = answer.networks.find((n) => n.chainId === chainId)?.pool ? "unavailable" : "pending";
      return [{ network, state, pools }];
    });
}

/** "Local chain A 12 · Local chain B not deployed yet": one figure per network, never a total (several networks only). */
export function perNetwork(reports: readonly NetworkReport[], figure: (p: PoolRow) => string): string {
  return reports
    .map((r) =>
      r.state === "live"
        ? `${r.network.name} ${r.pools.map(figure).join(", ")}`
        : `${r.network.name} ${r.state === "pending" ? "not deployed yet" : r.state === "unavailable" ? "unavailable" : "…"}`,
    )
    .join(" · ");
}

/** Logs a failed pool read once per distinct message, for developers; the UI shows POOL_DATA_UNAVAILABLE instead. */
export function useLogPoolError(error: { message: string } | null | undefined, where: string) {
  const message = error?.message;
  useEffect(() => {
    if (message) console.info(`[pools] ${where}: pool data unavailable:`, message);
  }, [message, where]);
}

/** One bordered header pill: icon, short label, value. `className` controls at which widths it shows. */
export function StatPill({
  icon: Icon,
  label,
  value,
  hint,
  className = "",
}: {
  icon: IconType;
  label: ReactNode;
  value: ReactNode;
  hint?: string;
  className?: string;
}) {
  const body = (
    <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-3 text-[13px]">
      <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />
      <span className="whitespace-nowrap text-muted-foreground">{label}</span>
      <span className="whitespace-nowrap font-mono font-medium tabular-nums text-foreground">{value}</span>
    </span>
  );
  if (!hint) return <span className={`shrink-0 ${className}`}>{body}</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className={`shrink-0 cursor-help rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}>
          {body}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{hint}</TooltipContent>
    </Tooltip>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { key: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border/60 bg-card/50 p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={`h-full whitespace-nowrap rounded-md px-2.5 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            value === o.key ? "bg-muted text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Public overview. Anonymity sets stay separate; counts and balances may span networks. */
export default function TopStats() {
  const { configured } = usePrivacy();
  const { q, answer } = usePoolsAnswer("24h");
  const state = poolsState(answer, q.isError, configured);
  useLogPoolError(state === "error" ? q.error : null, "overview");
  const reports = useMemo(() => networkReports(answer), [answer]);
  const all = answer?.pools ?? [];
  const count = (f: (p: PoolRow) => number) => all.reduce((s, p) => s + f(p), 0);
  const sum = (f: (p: PoolRow) => bigint) => all.reduce((s, p) => s + f(p), 0n);
  const largest = all.reduce((m, p) => Math.max(m, p.aspRootMembers), 0);
  const several = all.length > 1;
  const breakdown = (f: (p: PoolRow) => string) => reports.length > 1 ? ` ${perNetwork(reports, f)}.` : "";
  const metrics: { label: string; value: string; sub: string; hint: string; icon: IconType }[] = [
    {
      label: TERMS.balance.label,
      value: ethAmount(sum(p => p.tvl)),
      sub: several ? "Across the networks" : "Currently held in the pool",
      hint: `${TERMS.balance.hint}${breakdown(p => ethAmount(p.tvl))}`,
      icon: ASSET_SYMBOL === "ETH" ? Ethereum : Layers,
    },
    {
      label: several ? "Largest anonymity set" : TERMS.anonymity.label,
      value: largest.toLocaleString("en-US"),
      sub: "Deposits under a published root",
      hint: `${TERMS.anonymity.hint} Each network has its own set.${breakdown(p => p.aspRootMembers.toLocaleString("en-US"))}`,
      icon: Users,
    },
    {
      label: "Total deposits",
      value: count(p => p.deposits).toLocaleString("en-US"),
      sub: "Since deployment",
      hint: `Deposits since deployment${several ? ", across the networks" : ""}. Amounts and depositor addresses are public.${breakdown(p => p.deposits.toLocaleString("en-US"))}`,
      icon: ArrowDownToLine,
    },
    {
      label: "Private withdrawals",
      value: count(p => p.withdrawals).toLocaleString("en-US"),
      sub: "Since deployment",
      hint: `Private withdrawals since deployment${several ? ", across the networks" : ""}. Public exits are counted separately: ${plural(count(p => p.ragequits), "ragequit")}.${breakdown(p => p.withdrawals.toLocaleString("en-US"))}`,
      icon: ArrowUpFromLine,
    },
  ];

  return (
    <section aria-label="Pool overview" className="pool-overview">
      <dl className="overview-grid">
        {metrics.map(({ label, value, sub, hint, icon: Icon }, index) => (
          <div key={label} className={`overview-card ${index === 0 ? "overview-card-featured" : ""}`}>
            <dt className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
              <span>{label}</span>
              <span className="overview-icon"><Icon className="h-4 w-4" aria-hidden /></span>
            </dt>
            <dd className="mt-5">
              {state === "loading" ? (
                <span className="overview-loading block h-9 w-28 rounded-md bg-muted motion-safe:animate-pulse" aria-label="Loading" />
              ) : (
                <span className="overview-value">{state === "live" ? value : "—"}</span>
              )}
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-[13px] leading-5 text-muted-foreground">
                  {state === "pending" ? "Awaiting deployment" : state === "error" ? "Data unavailable" : sub}
                </p>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label={`About ${label}`} className="shrink-0 rounded text-muted-foreground/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <Info className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-72">{state === "error" ? POOL_DATA_UNAVAILABLE : hint}</TooltipContent>
                </Tooltip>
              </div>
            </dd>
          </div>
        ))}
      </dl>
      {reports.some(r => r.state === "unavailable") && state === "live" && (
        <p className="mt-3 text-sm text-muted-foreground">Some network data is unavailable. These figures include the pools that could be read.</p>
      )}
    </section>
  );
}
