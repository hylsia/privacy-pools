import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { trpc } from "@/lib/trpc";
import { useQueryClient } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { memo, useEffect, useState, type ReactNode } from "react";
import superjson from "superjson";
import { Redirect, Route, Router, Switch, useLocation } from "wouter";
import { profileHref, ASSET_REQUEST_HEADERS } from "./privacy/applicationProfile";
import { trackPageView } from "./analytics";
import { isDocsArea, isPrivacyArea, isOriginArea } from "./areas";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Landing from "./pages/Landing";
import FundsOrigin from "./pages/FundsOrigin";
import NotFound from "./pages/NotFound";
import { documentPath, isKnownSitePath, ORIGIN_EXPLAINER_PATH } from "@shared/siteRoutes";
import Docs from "./pages/Docs";
import Privacy from "./pages/Privacy";
import Pools from "./pages/Pools";
import PoolAddressRedirect, { CanonicalPoolRoute } from "./pages/PoolAddressRedirect";
import Portfolio from "./pages/Portfolio";
import ScreeningPolicy from "./pages/ScreeningPolicy";
import Vault from "./pages/Vault";
import PrivateFund from "./pages/PrivateFund";
import OriginCertificatePage from "./pages/OriginCertificate";
import Stealth from "./pages/Stealth";
import { STEALTH_PATH } from "@shared/privacy/stealth";
import Monero from "./pages/Monero";
import MoneroLocal from "./pages/MoneroLocal";
import { MONERO_PATH } from "@shared/monero";
import { PrivacyProvider } from "./privacy/PrivacyProvider";
import { privacyWagmiConfig } from "./privacy/wagmi";
import { OnchainProvider } from "./providers/OnchainProvider";

// ─── Router ───────────────────────────────────────────────────────────────────
// The app areas (client/src/areas.ts): landing, standalone docs, and the privacy area under one wallet config.
// Ordinary Hylsia /pools/* pages, including Private Fund, share one PrivacyProvider. Certificate pages select
// their shared dashboard frame before the pool-vault/API providers. The EVM wallet provider persists above every route. /privacy (the old vault
// page) and /pools/simulator (retired; its guidance now lives in the vault's Deposit and Withdraw forms) stay in the
// area and redirect to /pools/vault.

/**
 * The privacy area talks to the server without cookies. No privacy.* procedure needs a session, and no request from
 * the privacy area, relayer submissions included, may carry a cookie that could tie it to a visitor.
 */
function CookieFreeTrpc({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [client] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          url: "/api/trpc",
          headers: ASSET_REQUEST_HEADERS,
          transformer: superjson,
          fetch: (input, init) => globalThis.fetch(input, { ...(init ?? {}), credentials: "omit" }),
        }),
      ],
    }),
  );
  return (
    <trpc.Provider client={client} queryClient={queryClient}>
      {children}
    </trpc.Provider>
  );
}

/**
 * Route order: the fixed pages before the pool routes. The canonical pool page is /pools/<network slug>/<address>;
 * the one-segment legacy /pools/<address> comes last, since it would otherwise take "portfolio", "simulator", "vault"
 * or "screening" as an address.
 */
function PrivacyRouter() {
  return (
    <CookieFreeTrpc>
      <PrivacyProvider>
        <Switch>
          <Route path="/privacy" component={Privacy} />
          <Route path="/pools" component={Pools} />
          <Route path="/pools/portfolio" component={Portfolio} />
          <Route path="/pools/simulator">
            <Redirect to="/pools/vault" replace />
          </Route>
          <Route path="/pools/vault" component={Vault} />
          <Route path="/pools/private-fund" component={PrivateFund} />
          <Route path="/pools/screening" component={ScreeningPolicy} />
          <Route path="/pools/:network/:address" component={CanonicalPoolRoute} />
          <Route path="/pools/:address" component={PoolAddressRedirect} />
        </Switch>
      </PrivacyProvider>
    </CookieFreeTrpc>
  );
}

/**
 * The landing at "/" reports
 * page views (client/src/analytics.ts: never in the privacy area).
 */
function SiteRouter() {
  const [location] = useLocation();
  useEffect(() => trackPageView(location), [location]);
  return <Landing />;
}

/** Hylsia: the landing and the privacy area, under one wallet provider, so moving between them keeps the connection. */
function HylsiaRouter() {
  const [location] = useLocation();
  if (isDocsArea(location)) return <Docs />;
  return isPrivacyArea(location) ? <PrivacyRouter /> : <SiteRouter />;
}

/**
 * HylsiaRouter follows the location itself. Its parent wallet provider lives at App level, including while
 * the router is replaced by an isolated tool, so route changes never remount wagmi or restart restoration.
 *
 * Every page uses Hylsia's own wallet config (client/src/privacy/wagmi.ts: only the networks this build offers, no
 * automatic ENS lookup, no WalletConnect, its own storage key; Ethereum is an explicit separate profile).
 */
const HylsiaArea = memo(function HylsiaArea() {
  return <HylsiaRouter />;
});

/** One persistent Hylsia wallet area. Private Fund spends Hylsia notes through the same encrypted vault. */
export function WalletAreas() {
  const [location] = useLocation();
  if (!isKnownSitePath(location)) return <NotFound />;
  if (documentPath(location) === ORIGIN_EXPLAINER_PATH) return <FundsOrigin />;
  if (documentPath(location) === STEALTH_PATH) return <Stealth />;
  if (documentPath(location) === MONERO_PATH) return <Monero />;
  if (documentPath(location) === "/pools/monero/local") return <MoneroLocal />;
  if (documentPath(location) === "/docs/monero") return <Docs />;
  if (isOriginArea(location)) return <OriginCertificatePage key={location} />;
  return <HylsiaArea />;
}

// ─── App ──────────────────────────────────────────────────────────────────────

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark" switchable={true}>
        <TooltipProvider>
          <Toaster theme="dark" position="top-right" />
          <OnchainProvider config={privacyWagmiConfig}>
            <Router hrefs={profileHref} aroundNav={(navigate, to, options) => navigate(profileHref(to), options)}>
              <WalletAreas />
            </Router>
          </OnchainProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
