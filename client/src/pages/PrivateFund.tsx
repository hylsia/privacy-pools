import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import {
  BookOpen,
  ChevronDown,
  Coins,
  Lock,
  ShieldCheck,
  Wallet,
} from "@/components/icons";
import PoolsShell from "@/components/pools/PoolsShell";
import PoolHeader from "@/components/privacy/PoolHeader";
import DepositPanel from "@/components/privacy/DepositPanel";
import WithdrawPanel from "@/components/privacy/WithdrawPanel";
import PrivateFundReadiness from "@/components/privacy/PrivateFundReadiness";
import PrivateFundHistory from "@/components/privacy/PrivateFundHistory";
import PrivateFundAssetPicker from "@/components/privacy/PrivateFundAssetPicker";
import WalletPublisher from "@/components/privacy/WalletPublisher";
import { BackupStep, VaultSetup } from "@/components/privacy/VaultPanel";
import { useVaultPoolActivity } from "@/components/privacy/PrivacyCheck";
import {
  CARD,
  DeploymentPending,
  TabPanel,
  UnderlineTabs,
} from "@/components/privacy/ui";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { ASSET_SYMBOL, formatPoolAmount } from "@/privacy/format";
import { PRIVATE_FUND_ENABLED, PRIVATE_FUND_DISABLED_MESSAGE } from "@shared/privacy/features";
import {
  defaultFundingAction,
  fundingDepositStage,
  type FundingAction,
} from "@/privacy/privateFundWorkflow";
import "./private-fund.css";
import "./private-fund-layout.css";

/** Existing notes need no new deposit; new deposits retain the verified-backup requirement. */
export function FundingWorkspace() {
  const { vault, notes, busy, balance, spendable } = usePrivacy();
  const hasNotes = notes.list.some(note => !note.spent);
  const [action, setAction] = useState<FundingAction>(() =>
    defaultFundingAction(hasNotes)
  );
  const selected = useRef(false);
  const open = vault.status === "unlocked";
  useEffect(() => {
    if (!open) selected.current = false;
    else if (hasNotes && !selected.current) setAction("fund");
  }, [open, hasNotes]);
  const stage = fundingDepositStage(vault);
  return (
    <section
      className={`${CARD} fund-workspace`}
      aria-labelledby="fund-workspace-title"
    >
      <div className="fund-workspace-header">
        <div>
          <h2 id="fund-workspace-title" className="text-lg font-semibold">
            Fund your account
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {open
              ? "Use an existing private note or deposit into your vault."
              : "Create or unlock your Hylsia vault to begin."}
          </p>
        </div>
        <Link href="/pools/vault" className="fund-vault-link">
          Manage vault
        </Link>
      </div>
      <div className="fund-workspace-body">
        {!open ? (
          <div className="fund-setup">
            <div className="fund-unlock-note">
              <Lock
                className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                aria-hidden
              />
              <p>
                Your vault holds the secrets for your private notes. Your
                connected wallet approves deposits; a relayer submits funding
                withdrawals.
              </p>
            </div>
            <VaultSetup />
          </div>
        ) : (
          <>
            <div className="fund-balance-summary rounded-xl border border-border/60 bg-background">
              <div>
                <p className="text-xs text-muted-foreground">
                  Private balance · selected pool
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {formatPoolAmount(balance)} {ASSET_SYMBOL}
                </p>
              </div>
              <p className="text-sm text-muted-foreground">
                {spendable.length} spendable notes. Partial funding returns the
                remainder as a change note for your next transfer.
              </p>
            </div>
            <UnderlineTabs
              id="private-fund-action"
              size="lg"
              label="Funding action"
              value={action}
              onChange={value => {
                selected.current = true;
                setAction(value);
              }}
              items={[
                {
                  key: "deposit",
                  label: `Deposit ${ASSET_SYMBOL}`,
                  disabled: busy,
                },
                { key: "fund", label: "Fund Polymarket", disabled: busy },
              ]}
            />
            <TabPanel
              id="private-fund-action"
              value={action}
              className="fund-action-panel"
            >
              {action === "fund" ? (
                <WithdrawPanel privateFund />
              ) : stage === "backup" ? (
                <BackupStep />
              ) : (
                <DepositPanel
                  onConfirmed={() => {
                    selected.current = true;
                    setAction("fund");
                  }}
                />
              )}
            </TabPanel>
          </>
        )}
      </div>
    </section>
  );
}

function FundingRoute() {
  const { activePool } = usePrivacy();
  return (
    <section
      className="pf-panel pf-route-panel"
      aria-labelledby="fund-route-title"
    >
      <div className="pf-panel-heading">
        <h2 id="fund-route-title">Funding route</h2>
      </div>
      <ol className="pf-route-stops" aria-label="Hylsia private funding route">
        <li>
          <span className="pf-route-mark pf-route-source" aria-hidden>
            <Coins className="h-5 w-5" />
          </span>
          <div>
            <p>{ASSET_SYMBOL} private note</p>
            <span>
              Hylsia pool{activePool ? ` · ${activePool.network.name}` : ""}
            </span>
          </div>
          <span className="pf-route-role">From</span>
        </li>
        <li className="pf-route-via">
          <span className="pf-route-connector" aria-hidden />
          <div>
            <p>Proof and relayer</p>
            <span>Withdrawal sent directly to the bridge</span>
          </div>
        </li>
        <li>
          <span className="pf-route-mark" aria-hidden>
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <p>Polymarket</p>
            <span>pUSD · Polygon</span>
          </div>
          <span className="pf-route-role">To</span>
        </li>
      </ol>
      <p className="pf-route-footnote">
        Review your Polymarket account wallet, the bridge recipient and all
        quoted fees before submitting.
      </p>
    </section>
  );
}

function PrivacyNote() {
  return (
    <section className="pf-privacy-note" aria-labelledby="fund-privacy-title">
      <ShieldCheck className="h-4 w-4" aria-hidden />
      <div>
        <h2 id="fund-privacy-title">What stays private?</h2>
        <p>
          Your proof hides which eligible note authorizes the withdrawal. Other
          eligible deposits are needed for cover. Amounts, timing and bridge
          activity can reveal links. Polymarket balances and trades remain
          public.
        </p>
      </div>
    </section>
  );
}

function FundingGuide() {
  return (
    <details className="pf-how-it-works">
      <summary>
        <span>
          <BookOpen className="h-4 w-4" aria-hidden />
          How funding works
        </span>
        <ChevronDown
          className="pf-disclosure-chevron h-3.5 w-3.5"
          aria-hidden
        />
      </summary>
      <div className="pf-how-content">
        <ol className="pf-flow-steps">
          {[
            {
              title: "Prepare a private balance",
              text: "Verify your encrypted backup before depositing. Existing unspent notes can be used directly.",
            },
            {
              title: "Wait for eligibility and cover",
              text: "Your note must be included in a published eligibility root. Funding waits when there are no other eligible deposits to hide among.",
            },
            {
              title: "Review and prove",
              text: "Enter your Polymarket account wallet. Review the net amount and bridge address. The withdrawal proof is generated on your device.",
            },
            {
              title: "Relay and track",
              text: "A funded relayer submits the proof and pays gas. Track the pool confirmation and bridge credit separately in your encrypted funding history.",
            },
          ].map((step, index) => (
            <li key={step.title}>
              <span className="pf-step-number" aria-hidden>
                {index + 1}
              </span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="pf-how-footer">
          <Link href="/pools/screening">Read the eligibility policy</Link>
          <Link href="/docs">Read the privacy guide</Link>
        </div>
      </div>
    </details>
  );
}

/** Hylsia's own Circom/Groth16 flow. The existing provider owns the wallet, notes and encrypted history. */
export default function PrivateFund() {
  if (!PRIVATE_FUND_ENABLED) {
    return (
      <PoolsShell>
        <section className={`${CARD} space-y-4 p-6`} aria-labelledby="private-fund-disabled">
          <h1 id="private-fund-disabled" className="text-xl font-semibold">Private Fund</h1>
          <p role="status">{PRIVATE_FUND_DISABLED_MESSAGE}</p>
          <p className="text-sm text-muted-foreground">
            New Polymarket funding is unavailable. Your existing notes, ordinary withdrawals,
            public exits and saved funding history remain available in My vault.
          </p>
          <Link href="/pools/vault" className="text-primary underline">Open My vault</Link>
        </section>
      </PoolsShell>
    );
  }
  return <EnabledPrivateFund />;
}

/** Mounted only after the feature switch permits funding; disabled visits start no funding checks. */
function EnabledPrivateFund() {
  const { configured, activePool } = usePrivacy();
  useVaultPoolActivity();
  return (
    <PoolsShell>
      <div className="private-fund-page">
        <header className="pf-page-heading">
          <div>
            <h1>Private Fund</h1>
            <p className="pf-page-description">
              Fund your Polymarket account from your Hylsia private balance.
            </p>
          </div>
          <span className="pf-protocol-badge">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Hylsia Privacy Pools
          </span>
        </header>
        <p className="pf-development-note">
          Experimental · Independent audit pending. Funding requires an eligible
          note, other eligible deposits and an available relayer.
        </p>
        <div className="fund-main-stack">
          <PrivateFundAssetPicker />
          <PoolHeader className="fund-pool-summary" />
          <WalletPublisher />
          {configured ? (
            <>
              <PrivateFundReadiness />
              <FundingWorkspace key={activePool?.key ?? "no-pool"} />
              <FundingRoute />
              <PrivacyNote />
              <PrivateFundHistory />
            </>
          ) : (
            <section className={`${CARD} p-6`}>
              <DeploymentPending
                note={
                  ASSET_SYMBOL === "USDT"
                    ? "The USDT pool is not available yet. Choose USDC above to continue."
                    : "Choose a network with a deployed Hylsia pool to create a private balance."
                }
              />
            </section>
          )}
          <FundingGuide />
        </div>
      </div>
    </PoolsShell>
  );
}
