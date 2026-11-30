import { ASSET_SYMBOL } from "@/privacy/format";
import "./pools.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, FileCheck2, Layers, Search, Menu, Moon, ShieldCheck, Sun, Wallet, XTwitter, type IconType } from "@/components/icons";
import { useTheme } from "@/contexts/ThemeContext";
import { HylsiaMark } from "@/components/brand/HylsiaLogo";
import { NetworkAttribution } from "@/components/brand/NetworkAttribution";
import { NoteDiamondIcon } from "@/components/brand/NoteDiamond";
import { X_URL } from "@/components/landing/links";
import { SCOPE_LINE } from "@/components/landing/system";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { PRIVACY_NETWORKS, PRIVACY_POOLS } from "@/privacy/config";
import ApplicationNetworkMenu from "./ApplicationNetworkMenu";
import ApplicationAssetMenu from "./ApplicationAssetMenu";
import { IS_MAINNET, MAINNET_LABEL, ENVIRONMENT_NOTICE } from "@/privacy/environmentCopy";
import { ASP_STATUS_SCHEDULE } from "@/privacy/publicData";
import { networkById, poolKey } from "@shared/privacy/networks";
import { isAddress, type Address } from "viem";
import { short } from "./format";
import ConnectionSettings from "./ConnectionSettings";
import DashboardWallet from "./DashboardWallet";
import { usePoolsAnswer } from "./TopStats";
import { poolHref } from "./types";
import { isOriginArea, isPrivateFundArea, ORIGIN_VERIFY_PATH } from "@/areas";
import { PRIVATE_FUND_ENABLED } from "@shared/privacy/features";

interface NavItem {
  label: string;
  href: string;
  icon: IconType;
  external?: boolean;
  /** accessible name when it differs from the visible label */
  name?: string;
}

// The app's own pages. The landing's chapters (how it works, the proof, the FAQ) are one click away through the brand
// mark, so the dashboard's sidebar lists only the app; Hylsia's X account sits at its foot (X_ACCOUNT).
const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Privacy",
    items: [
      { label: "Pools", href: "/pools", icon: Layers },
      // the gold diamond: on the landing gold means "your note"
      { label: "My notes", href: "/pools/portfolio", icon: NoteDiamondIcon },
      { label: "My vault", href: "/pools/vault", icon: ShieldCheck },
      { label: "Hylsia Stealth", href: "/pools/stealth", icon: Wallet },
      { label: "Monero", href: "/pools/monero", icon: Wallet },
      { label: "Funds origin", href: ORIGIN_VERIFY_PATH, icon: FileCheck2 },
      ...(PRIVATE_FUND_ENABLED ? [{ label: "Private Fund", href: "/pools/private-fund", icon: Wallet }] : []),
      // the association set's screening policy: who joins the set, when, and who can be left out
      { label: "Screening policy", href: "/pools/screening", icon: FileCheck2 },
      { label: "Documentation", href: "/docs", icon: BookOpen },
    ],
  },
];

/** Hylsia's official X account, at the foot of the sidebar. X_URL is the one source for every X link. */
const X_ACCOUNT: NavItem = {
  label: `@${X_URL.split("/").filter(Boolean).pop()}`,
  href: X_URL,
  icon: XTwitter,
  external: true,
  name: "Hylsia on X (opens in a new tab)",
};

/** Shared navigation for the persistent sidebar and the mobile drawer. */
function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const [location] = useLocation();
  // a pool page (/pools/<network>/<address>, or the older /pools/<address>) belongs to Pools
  const isPoolPage = item.href === "/pools" && /^\/pools\/([a-z0-9-]+\/)?0x[0-9a-fA-F]{40}$/.test(location);
  const active = !item.external && !item.href.includes("#") && (location === item.href || isPoolPage || (item.href === ORIGIN_VERIFY_PATH && isOriginArea(location)));
  const Icon = item.icon;
  const cls = `shell-nav-link group flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "shell-nav-active text-foreground" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"}`;
  const inner = (
    <>
      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`} aria-hidden />
      <span className="truncate">{item.label}</span>
    </>
  );
  return item.external ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={cls} aria-label={item.name ?? item.label} onClick={onNavigate}>
      {inner}
    </a>
  ) : (
    <Link href={item.href} className={cls} aria-label={item.label} aria-current={active ? "page" : undefined} onClick={onNavigate}>
      {inner}
    </Link>
  );
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Dashboard" className="flex flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden px-4 py-7">
      {NAV.map((section) => (
        <div key={section.title}>
          <p className="mb-3 whitespace-nowrap px-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {section.title}
          </p>
          <div className="space-y-1.5">
            {section.items.map((item) => (
              <NavLink key={item.label} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

/** Learning resources and the official Hylsia account. */
function SidebarFoot({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="shell-guide mx-4 mb-6 rounded-xl border border-border/70 p-4">
        <span className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><ShieldCheck className="h-4 w-4" aria-hidden /></span>
        <p className="text-sm font-semibold">Privacy starts here.</p>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">Get to know pools, notes, and your vault.</p>
        <Link href="/docs" onClick={onNavigate} className="mt-4 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Read the guide</Link>
      </div>
      <div className="mx-3 border-t border-border/40" aria-hidden />
      <div className="shrink-0 p-3">
        <NavLink item={X_ACCOUNT} onNavigate={onNavigate} />
      </div>
    </>
  );
}

/** The compact lockup leaves room for wallet controls on small screens. */
function Brand({ compact = false, href = "/" }: { compact?: boolean; href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Hylsia Privacy Pools, home"
      className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <HylsiaMark size={36} />
      <span className={`font-display text-xl font-semibold tracking-tight text-foreground ${compact ? "hidden sm:inline" : ""}`}>Hylsia<span className="text-primary">.</span></span>
      {!compact && (
        <span className="sr-only">Privacy Pools</span>
      )}
    </Link>
  );
}

// ─── header search: jump to a page or a pool ──────────────────────────────────

interface SearchHit {
  key: string;
  label: string;
  sub: string;
  href: string;
  icon: IconType;
}

// the app's pages, the sidebar's, are the searchable pages
const PAGE_HITS: SearchHit[] = NAV.flatMap((section) => section.items)
  .filter((i) => i.href.startsWith("/pools"))
  .map((i) => ({
    key: i.href,
    label: i.label,
    sub: i.href,
    href: i.href,
    icon: i.icon as IconType,
  }));

/**
 * The association-set publisher's public status (privacy.asp.status: the screening policy, its snapshot and the
 * deposits its exclusion list names), for every privacy-area visitor on one schedule: when a page opens, then every
 * minute, whatever the vault, the notes or the page (ASP_STATUS_SCHEDULE). Input-less and the same answer for everyone.
 * Every reader (the vault's forms, My notes, the pool pages, the policy page, a withdrawal's publish decision) reads
 * this copy and never starts a request itself. A build without a pool asks nothing.
 */
function useASPStatusSchedule() {
  trpc.privacy.asp.status.useQuery(undefined, { ...ASP_STATUS_SCHEDULE, enabled: PRIVACY_POOLS.length > 0 });
}

function ShellSearch({ className = "" }: { className?: string }) {
  // Shares the public overview's cached request.
  const { answer } = usePoolsAnswer("24h");
  return <DashboardSearch className={className} pools={answer?.pools} />;
}

/** Shared local navigation search. Only the ordinary dashboard wrapper supplies API pool results. */
export function DashboardSearch({ className = "", pools = [] }: { className?: string; pools?: readonly { chainId: number; pool: Address }[] }) {
  const [, navigate] = useLocation();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // "/" focuses the search from anywhere outside a text field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // one hit per pool: the same address can be a pool on each network, so the key and the link name the network
    const poolHits: SearchHit[] = pools.map((p) => ({
      key: poolKey(p.chainId, p.pool),
      label: `${ASSET_SYMBOL} Privacy Pool · ${networkById(p.chainId)?.name ?? `chain ${p.chainId}`}`,
      sub: p.pool,
      href: poolHref(p.chainId, p.pool),
      icon: Layers,
    }));
    const all = [...poolHits, ...PAGE_HITS];
    if (!needle) return all;
    const found = all.filter((h) => h.label.toLowerCase().includes(needle) || h.sub.toLowerCase().includes(needle));
    // a full address that is not listed can still be opened, on each network this build offers: the pool page reports
    // whether a pool exists there
    if (isAddress(needle)) {
      const open = PRIVACY_NETWORKS.filter(({ network }) => !pools.some((p) => p.chainId === network.chainId && p.pool.toLowerCase() === needle)).map(
        ({ network }): SearchHit => ({
          key: `open:${network.chainId}:${needle}`,
          label: `Open pool on ${network.name}`,
          sub: needle,
          href: poolHref(network.chainId, needle),
          icon: Search,
        }),
      );
      found.unshift(...open);
    }
    return found;
  }, [q, pools]);

  const go = (hit: SearchHit | undefined) => {
    if (!hit) return;
    setOpen(false);
    setQ("");
    input.current?.blur();
    navigate(hit.href);
  };

  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls="shell-search-list"
        aria-autocomplete="list"
        aria-label="Search pools and pages"
        placeholder="Search pools or pages…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (hits.length ? (a + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length : 0));
          } else if (e.key === "Enter") {
            go(hits[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
        className="shell-search h-10 w-full rounded-lg border border-border/60 bg-card/50 pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/25"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border/60 px-1.5 font-mono text-xs text-muted-foreground" aria-hidden>
        /
      </kbd>
      {open && (
        <ul
          id="shell-search-list"
          role="listbox"
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-border/60 bg-popover p-1 shadow-xl"
        >
          {hits.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">Nothing matches. Paste a full pool address to open it.</li>
          ) : (
            hits.map((h, i) => (
              <li
                key={h.key}
                role="option"
                aria-selected={i === active}
                // mousedown keeps focus on the input, so the click lands before the list closes
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(h)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${i === active ? "bg-muted/70 text-foreground" : "text-muted-foreground"}`}
              >
                <h.icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                {/* the label carries the network's full name, so it wraps rather than cut it */}
                <span className="min-w-0 flex-1 font-medium text-foreground">{h.label}</span>
                <span className="shrink-0 font-mono text-xs">{h.sub.startsWith("0x") ? short(h.sub, 6) : h.sub}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function HylsiaShellSchedule() {
  useASPStatusSchedule();
  return null;
}

type ShellProps = { stats?: ReactNode; children: ReactNode } & (
  | { walletMode?: "hylsia"; walletControl?: never; networkControl?: never }
  | { walletMode: "aztec"; walletControl: ReactNode; networkControl: ReactNode }
);

export default function PoolsShell({ stats, children, walletMode = "hylsia", walletControl, networkControl }: ShellProps) {
  const aztec = walletMode === "aztec";
  const [location] = useLocation();
  const privateFund = isPrivateFundArea(location);
  return (
    <DashboardFrame
      stats={stats}
      className={aztec || privateFund ? "private-fund-shell" : ""}
      pageTitle={aztec ? "Private Fund | Aztec · Hylsia" : privateFund ? "Private Fund | Hylsia Privacy Pools" : `${ASSET_SYMBOL} Privacy Pools | ${IS_MAINNET ? MAINNET_LABEL : "Robinhood Testnet"} · Hylsia`}
      schedule={!aztec && <HylsiaShellSchedule />}
      searchControl={aztec ? <span className="hidden text-sm text-muted-foreground md:block">Private Fund · Aztec</span> : <ShellSearch className="hidden min-w-0 max-w-sm flex-1 md:block" />}
      settingsControl={!aztec && PRIVACY_POOLS.length > 0 && <ConnectionSettings />}
      walletControl={aztec ? walletControl : <DashboardWallet />}
      networkControl={aztec ? networkControl : <><ApplicationNetworkMenu /><ApplicationAssetMenu /></>}
      contextLabel={aztec ? "Aztec private account" : "Your privacy workspace"}
      networkLabel={aztec ? "Aztec network selection" : "Pool selection"}
      footer={aztec ? <div className="space-y-1 text-sm text-muted-foreground"><p className="font-medium text-foreground">Private Fund · Aztec</p><p>Your wallet manages private keys and proving. Ethereum bridge activity and destination balances remain public.</p></div> : IS_MAINNET ? <div className="space-y-1 text-xs text-muted-foreground"><p className="font-medium text-foreground">{MAINNET_LABEL} · Chain {PRIVACY_NETWORKS[0]?.network.chainId}</p><p>{ENVIRONMENT_NOTICE}</p></div> : <NetworkAttribution><p>{SCOPE_LINE}</p></NetworkAttribution>}
    >{children}</DashboardFrame>
  );
}

/** The single dashboard layout. Data-backed controls and schedules are explicit slots, never mounted implicitly. */
export function DashboardFrame({ stats, children, className = "", pageTitle, schedule, searchControl, settingsControl, walletControl, networkControl, contextLabel = "Your privacy workspace", networkLabel = "Pool selection", footer, navigation, homeHref }: {
  stats?: ReactNode;
  children: ReactNode;
  className?: string;
  pageTitle: string;
  schedule?: ReactNode;
  searchControl: ReactNode;
  settingsControl?: ReactNode;
  walletControl: ReactNode;
  networkControl: ReactNode;
  contextLabel?: string;
  networkLabel?: string;
  footer: ReactNode;
  navigation?: ReactNode;
  homeHref?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    const previous = document.title;
    document.title = pageTitle;
    return () => { document.title = previous; };
  }, [pageTitle]);

  return (
    // app-root: index.css lets heading utilities win here, as on the landing (Space Grotesk page titles, Inter 600 card titles)
    <div className={`app-root dashboard-shell flex min-h-screen flex-col bg-background text-foreground ${className}`}>
      {schedule}
      <a href="#dashboard-content" className="shell-skip-link">Skip to content</a>
      {/* top bar: brand sits over the sidebar column, the rest lines up with the content panel */}
      <header className="shell-header sticky top-0 z-30 border-b border-border/70">
        <div className="flex h-[76px] items-stretch">
          <div className="shell-brand hidden shrink-0 lg:flex lg:w-[232px] lg:pl-7">
            <Brand href={homeHref} />
          </div>
          <div className="shell-header-main min-w-0 flex-1">
            <div className="shell-toolbar shell-container flex h-full items-center gap-2.5 sm:gap-5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="shrink-0 lg:hidden">
                <Brand compact href={homeHref} />
              </div>
              {searchControl}
              <div className="ml-auto flex min-w-0 items-center gap-2">
                {/* this browser's own RPC and relayer choice (kept here only, never sent to the server) */}
                {settingsControl}
                {toggleTheme && (
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-background text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>
                )}
                <span className="mx-0.5 h-6 w-px shrink-0 bg-border/70" aria-hidden />
                {walletControl}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        {/* a list of links needs no description: aria-describedby={undefined} tells Radix so (no console warning) */}
        <SheetContent side="left" className="shell-mobile-nav flex w-72 flex-col gap-0 p-0" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex h-16 shrink-0 items-center border-b border-border/40 px-4">
            <Brand href={homeHref} />
          </div>
          {navigation ?? <><SidebarBody onNavigate={() => setMobileOpen(false)} /><SidebarFoot onNavigate={() => setMobileOpen(false)} /></>}
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 flex-1">
        <aside className="shell-sidebar sticky top-[76px] z-20 hidden h-[calc(100dvh-76px)] w-[232px] shrink-0 flex-col border-r border-border/70 lg:flex">
          {navigation ?? <><SidebarBody /><SidebarFoot /></>}
        </aside>

        <main id="dashboard-content" tabIndex={-1} className="shell-main flex min-w-0 flex-1 flex-col pb-6">
          {networkControl && <div className="shell-context shell-container flex flex-wrap items-center justify-between gap-3 border-b border-border/70 py-5">
            <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:inline-flex"><Layers className="h-3.5 w-3.5" aria-hidden />{contextLabel}</span>
            <div className="flex min-w-0 items-center gap-2 sm:ml-auto" role="group" aria-label={networkLabel}>{networkControl}</div>
          </div>}
          {stats && <div className="shell-container mt-7">{stats}</div>}
          {/* One centered reading column; wide tables keep their own responsive overflow. */}
          <div className="shell-content shell-container flex-1 pt-8 lg:pt-9">{children}</div>
          {/* the network Hylsia is built for: the Robinhood Chain plate and the trademark line */}
          <footer className="shell-footer shell-container mt-12 border-t border-border/70 pt-5">
            {footer}
          </footer>
        </main>
      </div>
    </div>
  );
}
