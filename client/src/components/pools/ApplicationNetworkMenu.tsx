import { useState } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { Button } from "@/components/ui/button";
import { networkById } from "@shared/privacy/networks";
import { networkSwitchMessage } from "@/privacy/walletConnection";
import { Check, ChevronDown, Lock } from "@/components/icons";
import { NetworkMark } from "@/components/brand/NetworkMark";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { APPLICATION_ASSET, APPLICATION_PROFILE, MAINNET_APPLICATION_ENABLED } from "@/privacy/applicationProfile";
import { POOL_ASSETS } from "@shared/privacy/assets";
import { FLAGSHIP_PROFILE, FLAGSHIP_ASSET } from "@shared/privacy/applicationPolicy";
import {
  APPLICATION_PROFILES,
  applicationProfileAvailable,
  applicationProfileForChain,
  applicationProfileHref,
  type ApplicationProfile,
} from "@shared/privacy/applicationProfiles";

const OPTIONS = (["ethereum-mainnet", "robinhood-mainnet", "robinhood-testnet"] as const).map(profile => ({
  profile, ...APPLICATION_PROFILES[profile], available: applicationProfileAvailable(profile, APPLICATION_ASSET),
}));
const GROUPS = [
  { label: "Mainnets", options: OPTIONS.filter(option => option.profile !== "robinhood-testnet") },
  { label: "Testnet", options: OPTIONS.filter(option => option.profile === "robinhood-testnet") },
];

/** A full navigation locks the current vault and initializes the other protocol's separate encrypted storage. */
export default function ApplicationNetworkMenu() {
  const { activePool, busy, lock } = usePrivacy();
  const account = useAccount();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (!MAINNET_APPLICATION_ENABLED || (activePool && !applicationProfileForChain(activePool.chainId))) return null;
  const active = (activePool ? applicationProfileForChain(activePool.chainId) : APPLICATION_PROFILE) ?? "robinhood-testnet";
  const selected = OPTIONS.find(option => option.profile === active)!;
  const target = networkById(selected.chainId)!;
  const select = (profile: ApplicationProfile) => {
    if (busy || switching || !applicationProfileAvailable(profile, APPLICATION_ASSET)) return;
    if (profile === active) {
      setOpen(false);
      return;
    }
    if (!lock()) return;
    window.location.assign(applicationProfileHref(window.location.pathname === "/pools/private-fund" ? "/pools/private-fund" : "/pools", profile, APPLICATION_ASSET));
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={busy || switching}
          aria-label={`Application network: ${selected.label}`}
          className="app-selector-trigger app-selector-network"
        >
          <NetworkMark network={target} size={24} />
          <span className="app-selector-trigger-copy">
            <span className="app-selector-trigger-label">{target.name.replace(" Testnet", "")}</span>
            <span className="app-selector-environment">{target.chain.testnet ? "Testnet" : "Mainnet"}</span>
          </span>
          <ChevronDown className="app-selector-chevron h-3 w-3 shrink-0" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        animated={false}
        sideOffset={8}
        collisionPadding={16}
        className="app-selector-popover"
        aria-label="Choose application network"
      >
        <div className="app-selector-header">
          <p className="app-selector-title">Choose network</p>
          <p className="app-selector-description">Pools and balances are separate on each chain.</p>
        </div>
        {GROUPS.map(group => (
          <div key={group.label} className="app-selector-group" role="group" aria-label={group.label}>
            <p className="app-selector-group-label">{group.label}</p>
            {group.options.map(option => (
              <button
                key={option.profile}
                type="button"
                aria-pressed={active === option.profile}
                disabled={busy || switching || !option.available}
                onClick={() => select(option.profile)}
                className="app-selector-row"
              >
                <span className="app-selector-mark"><NetworkMark network={networkById(option.chainId)!} size={28} /></span>
                <span className="app-selector-copy">
                  <span className="app-selector-name">{option.label}</span>
                  <span className="app-selector-detail">
                    {APPLICATION_ASSET === "eth" ? option.detail : `${POOL_ASSETS[APPLICATION_ASSET].symbol} · Chain ${option.chainId}`}{!option.available ? " · Pool unavailable" : option.profile === FLAGSHIP_PROFILE && APPLICATION_ASSET === FLAGSHIP_ASSET ? " · Beta" : " · Maintenance: deposits disabled"}
                  </span>
                </span>
                <span className="app-selector-check" aria-hidden>{active === option.profile && <Check className="h-3 w-3" />}</span>
              </button>
            ))}
          </div>
        ))}
        {account.status === "connected" &&
          account.chainId !== target.chainId && (
            <Button
              type="button"
              variant="outline"
              className="app-selector-action"
              disabled={busy || switching}
              onClick={async () => {
                if (!account.connector) return;
                setNotice(null);
                try {
                  await switchChainAsync({
                    chainId: target.chainId,
                    connector: account.connector,
                  });
                } catch (error) {
                  setNotice(networkSwitchMessage(error, target));
                }
              }}
            >
              {switching
                ? "Confirm the change in your wallet…"
                : `Switch wallet to ${target.name}`}
            </Button>
          )}
        {notice && (
          <p role="status" className="app-selector-notice">
            {notice}
          </p>
        )}
        <div className="app-selector-footer">
          <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <p>Switching locks your vault. Mainnet v2 and testnet v1 use separate backup formats. Funds stay on their original chain. Wallet changes need your confirmation.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
