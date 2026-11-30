import { useState } from "react";
import { Check, ChevronDown, Lock } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { APPLICATION_ASSET, APPLICATION_PROFILE, MAINNET_APPLICATION_ENABLED } from "@/privacy/applicationProfile";
import { POOL_ASSETS, POOL_ASSET_IDS, type PoolAssetId } from "@shared/privacy/assets";
import { APPLICATION_PROFILES, APPLICATION_PROFILE_NAMES, applicationProfileAvailable, applicationProfileForChain, applicationProfileHref } from "@shared/privacy/applicationProfiles";
import { FLAGSHIP_PROFILE, FLAGSHIP_ASSET } from "@shared/privacy/applicationPolicy";

export default function ApplicationAssetMenu() {
  const { activePool, busy, lock } = usePrivacy();
  const [open, setOpen] = useState(false);
  const active = POOL_ASSETS[APPLICATION_ASSET];
  const profile = (activePool ? applicationProfileForChain(activePool.chainId) : APPLICATION_PROFILE) ?? "robinhood-mainnet";
  const select = (asset: PoolAssetId) => {
    const candidates = APPLICATION_PROFILE_NAMES.filter(candidate => applicationProfileAvailable(candidate, asset));
    const destination = candidates.includes(profile) ? profile : candidates.includes(FLAGSHIP_PROFILE) ? FLAGSHIP_PROFILE : candidates.find(candidate => candidate !== "robinhood-testnet");
    if (!destination || busy) return;
    if (asset === APPLICATION_ASSET && destination === profile) {
      setOpen(false);
      return;
    }
    if (!lock()) return;
    window.location.assign(applicationProfileHref(window.location.pathname === "/pools/private-fund" ? "/pools/private-fund" : "/pools", destination, asset));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={busy || !MAINNET_APPLICATION_ENABLED}
          aria-label={`Pool asset: ${active.symbol}`}
          className="app-selector-trigger app-selector-asset"
        >
          <img src={active.logo} width={32} height={32} alt="" draggable={false} className="block h-6 w-6 shrink-0" />
          <span>{active.symbol}</span>
          {MAINNET_APPLICATION_ENABLED && <ChevronDown className="app-selector-chevron h-3 w-3 shrink-0" aria-hidden />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        animated={false}
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className="app-selector-popover app-selector-asset-popover"
        aria-label="Choose pool asset"
      >
        <div className="app-selector-header">
          <p className="app-selector-title">Choose asset</p>
          <p className="app-selector-description">Each asset has its own pool and balance.</p>
        </div>
        <div className="app-selector-group" role="group" aria-label="Pool assets">
          {POOL_ASSET_IDS.map(id => {
            const asset = POOL_ASSETS[id];
            const candidates = APPLICATION_PROFILE_NAMES.filter(candidate => applicationProfileAvailable(candidate, id));
            const supportedHere = candidates.includes(profile);
            const available = candidates.length > 0;
            const destination = supportedHere ? profile : candidates.includes(FLAGSHIP_PROFILE) ? FLAGSHIP_PROFILE : candidates[0];
            const detail = !available ? "Pool unavailable" : `${supportedHere ? asset.name : `Available on ${APPLICATION_PROFILES[destination].label}`} · ${id === FLAGSHIP_ASSET && destination === FLAGSHIP_PROFILE ? "Beta" : "Maintenance: deposits disabled"}`;
            const content = (
              <>
                <span className="app-selector-mark"><img src={asset.logo} alt="" width={32} height={32} draggable={false} className="block h-7 w-7 shrink-0" /></span>
                <span className="app-selector-copy">
                  <span className="app-selector-name">{asset.symbol}</span>
                  <span className="app-selector-detail">{detail}</span>
                </span>
                <span className="app-selector-check" aria-hidden>{id === APPLICATION_ASSET && <Check className="h-3 w-3" />}</span>
              </>
            );
            return available ? (
              <button
                key={id}
                type="button"
                aria-pressed={id === APPLICATION_ASSET}
                disabled={busy}
                onClick={() => select(id)}
                className="app-selector-row"
              >
                {content}
              </button>
            ) : (
              <div key={id} aria-disabled="true" className="app-selector-row">{content}</div>
            );
          })}
        </div>
        <div className="app-selector-footer">
          <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <p>Choosing another asset locks your vault. Some assets use a different network. Wallet changes need your approval.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
