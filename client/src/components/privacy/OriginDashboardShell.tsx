/** Certificate pages use the actual dashboard frame with local, explicit-action controls. */
import type { ReactNode } from "react";
import { DashboardFrame, DashboardSearch } from "@/components/pools/PoolsShell";
import { NetworkMark } from "@/components/brand/NetworkMark";
import { ChevronDown, Server } from "@/components/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { networkById } from "@shared/privacy/networks";
import { POOL_ASSETS } from "@shared/privacy/assets";
import WalletControl from "@/components/pools/WalletControl";

function CertificateScope() {
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="app-selector-trigger app-selector-network"
            aria-label="Certificate network: Ethereum Mainnet"
          >
            <NetworkMark network={networkById(1)!} size={24} />
            <span className="app-selector-trigger-copy">
              <span className="app-selector-trigger-label">Ethereum</span>
              <span className="app-selector-environment">Mainnet</span>
            </span>
            <ChevronDown
              className="app-selector-chevron h-3 w-3 shrink-0"
              aria-hidden
            />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="app-selector-popover">
          <div className="app-selector-header">
            <p className="app-selector-title">Ethereum Mainnet</p>
            <p className="app-selector-description">
              Level-1 funds origin certificates currently support the Ethereum
              USDC pool only. Chain 1.
            </p>
          </div>
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="app-selector-trigger app-selector-asset"
            aria-label="Certificate asset: USDC"
          >
            <img
              src={POOL_ASSETS.usdc.logo}
              width={24}
              height={24}
              alt=""
              className="h-6 w-6 shrink-0"
            />
            <span>USDC</span>
            <ChevronDown
              className="app-selector-chevron h-3 w-3 shrink-0"
              aria-hidden
            />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="app-selector-popover">
          <div className="app-selector-header">
            <p className="app-selector-title">USDC certificates</p>
            <p className="app-selector-description">
              This certificate format covers confirmed private USDC withdrawals.
              Other assets and public exits are outside its scope.
            </p>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

export default function OriginDashboardShell({
  children,
  create,
  busy,
}: {
  children: ReactNode;
  create: boolean;
  busy: boolean;
}) {
  return (
    <DashboardFrame
      className="origin-workspace"
      pageTitle={`${create ? "Create" : "Verify"} funds origin certificate | Hylsia`}
      searchControl={
        <DashboardSearch className="hidden min-w-0 max-w-sm flex-1 md:block" />
      }
      settingsControl={
        <a
          href="#origin-rpc"
          aria-label="Certificate RPC settings"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-background text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Server className="h-3.5 w-3.5" aria-hidden />
        </a>
      }
      walletControl={<WalletControl disabled={busy} targetChainId={1} />}
      networkControl={<CertificateScope />}
      footer={
        <div className="space-y-1 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">
            Ethereum Mainnet · USDC · Chain 1
          </p>
          <p>
            Certificate data stays in this browser. Public chain reads use your
            chosen RPC after your action.
          </p>
        </div>
      }
    >
      {children}
    </DashboardFrame>
  );
}
