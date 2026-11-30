import { CheckCircle2 } from "@/components/icons";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import {
  APPLICATION_ASSET,
  APPLICATION_PROFILE,
  MAINNET_APPLICATION_ENABLED,
} from "@/privacy/applicationProfile";
import {
  PRIVATE_FUND_ASSETS,
  privateFundAssetOption,
  selectPrivateFundAsset,
} from "@/privacy/privateFundAssets";
import { CARD } from "./ui";

export default function PrivateFundAssetPicker() {
  const { activePool, busy, lock } = usePrivacy();
  const onEthereum =
    activePool?.chainId === 1 || APPLICATION_PROFILE === "ethereum-mainnet";
  return (
    <section
      className={`${CARD} fund-workspace fund-card-content`}
      aria-labelledby="fund-asset-title"
    >
      <div>
        <h2 id="fund-asset-title" className="text-base font-semibold">
          Choose your deposit token
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Choose USDC or USDT on Ethereum Mainnet. Each token has its own pool
          and balance.
        </p>
      </div>
      <div
        className="fund-asset-options"
        role="group"
        aria-label="Private Fund deposit token"
      >
        {PRIVATE_FUND_ASSETS.map(asset => {
          const option = privateFundAssetOption(asset);
          const selected = APPLICATION_ASSET === asset && onEthereum;
          return (
            <button
              key={asset}
              type="button"
              aria-pressed={selected}
              aria-describedby={`fund-asset-${asset}-status`}
              disabled={busy || !MAINNET_APPLICATION_ENABLED}
              className="fund-asset-option"
              onClick={() =>
                selectPrivateFundAsset({
                  asset,
                  current: selected,
                  busy,
                  mainnetEnabled: MAINNET_APPLICATION_ENABLED,
                  lock,
                  navigate: href => window.location.assign(href),
                })
              }
            >
              <img
                src={option.token.logo}
                width={40}
                height={40}
                alt=""
                className="fund-asset-mark"
              />
              <span className="fund-asset-copy">
                <span className="fund-asset-name">{option.token.symbol}</span>
                <span
                  id={`fund-asset-${asset}-status`}
                  className="fund-asset-description"
                >
                  {option.deployed
                    ? "Pool deployed on Ethereum Mainnet. Eligibility and relayer checks still apply."
                    : "Pool not available yet. Deposits are disabled until this token has its own pool."}
                </span>
              </span>
              <span className="fund-asset-state">
                {selected ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> Selected
                  </>
                ) : option.deployed ? (
                  "Choose pool"
                ) : (
                  "View status"
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Switching tokens locks your vault. ETH is needed for approval and
        deposit gas on Ethereum.
      </p>
    </section>
  );
}
