import { ASSET_SYMBOL } from "@/privacy/format";
import { isMainnetChainId } from "@shared/privacy/mainnetTargets";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Clock, ExternalLink, Eye, FileCheck2 } from "@/components/icons";
import { useAccount } from "wagmi";
import { usePoolWalletBalance } from "@/privacy/usePoolWalletBalance";
import { Button } from "@/components/ui/button";
import { MULTI_NETWORK, POOL_ASSET, POOL_ASSET_ID } from "@/privacy/config";
import { formatPoolAmount, parsePoolAmount } from "@/privacy/format";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { useBetaDepositCapacity } from "@/privacy/useBetaDepositCapacity";
import { BETA_CAPACITY_FULL, assertBetaDepositAmount, assertBetaDepositCapacity, betaDepositPolicyFor } from "@shared/privacy/depositLimits";
import { applicationDepositPolicy } from "@shared/privacy/applicationPolicy";
import BetaDepositAmounts from "./BetaDepositAmounts";
import DepositReadiness from "./DepositReadiness";
import { inclusionDelay } from "@/privacy/publicData";
import { depositAdvice, eth, poolDeposits, standardAmounts } from "@/privacy/guidance";
import { formatDelay } from "@shared/privacy/screening";
import OpStatus from "./OpStatus";
import { PolicyLink, useASPStatusOf } from "./Screening";
import {
  Caution,
  PoolSizeNote,
  SoftNote,
  StandardAmountChips,
  UseAmount,
  useActivePool,
  useOwnAndWallet,
  usePoolServices,
  usePoolSize,
} from "./PrivacyCheck";
import { CTA, Checklist, FIELD_BOX, FIELD_INPUT, FieldLabel, HINT, InfoNote, TOOL_BTN, faucetLinkLabel } from "./ui";

/** The Deposit form, always for the vault's active pool: its network is named in the first sentence and on the button. */
export default function DepositPanel({ onConfirmed, disabledReason }: { onConfirmed?: () => void; disabledReason?: string }) {
  const { vault, pool, deposit, op } = usePrivacy();
  const ref = useActivePool();
  const network = ref?.network ?? null;
  const name = network?.name ?? "this network";
  const { address, isConnected } = useAccount();
  // the wallet's balance on the active network only: the address goes to no other network's RPC
  const { assetBalance: bal, gasBalance } = usePoolWalletBalance(address, ref?.chainId, !!ref);
  const [amount, setAmount] = useState("");
  const wei = parsePoolAmount(amount);
  const betaPolicy = betaDepositPolicyFor(ref);
  const beta = !!betaPolicy;
  const depositPolicy = applicationDepositPolicy(ref ? { ...ref, assetId: ref.assetId ?? POOL_ASSET_ID } : null);
  const capacityQuery = useBetaDepositCapacity(ref);
  const busy = op.kind === "deposit" && !["idle", "confirmed", "failed"].includes(op.stage);
  const deposited = op.kind === "deposit" && op.stage === "confirmed";
  // the website pairs "Deposit testnet ETH" with "Get testnet ETH": point at this network's faucet while the wallet cannot
  // cover a deposit (balance unknown, empty, or below the pool's minimum)
  const faucet = network?.faucet ?? null;
  const needsEth = !!faucet && (!bal || bal.value === 0n || bal.value < pool.minDeposit);

  // The guidance, from the public events on this device: this vault's deposits and the connected wallet's are no cover.
  // Its counts wait for the pool state, so a device still syncing never reads "no others yet".
  const ready = pool.status === "ready";
  const own = useOwnAndWallet();
  const deposits = useMemo(() => poolDeposits(pool.events, null, own), [pool.events, own]);
  const ladder = useMemo(() => standardAmounts(deposits, pool.minDeposit), [deposits, pool.minDeposit]);
  // the pool size from the public pool summary every dashboard visitor fetches (no tree is built here)
  const size = usePoolSize();
  const services = usePoolServices();
  // the screening policy's wait on this pool: the publisher's public status (the shell's copy), else the registry's
  const status = useASPStatusOf(ref);
  const delay = inclusionDelay(status.screening, ref?.chainId);
  const advice = ready && wei ? depositAdvice(wei, deposits, pool.minDeposit) : null;
  const use = (v: bigint) => setAmount(eth(v));

  let amountError: string | null = null;
  if (amount.trim()) {
    if (wei === null) amountError = `Enter a valid amount with up to ${POOL_ASSET.decimals} decimal places`;
    else if (wei <= 0n) amountError = "Enter an amount greater than zero";
    else if (wei < pool.minDeposit) amountError = `Minimum deposit is ${formatPoolAmount(pool.minDeposit)} ${ASSET_SYMBOL}`;
    else if (beta) {
      try { assertBetaDepositAmount(wei, betaPolicy!); }
      catch (error) { amountError = (error as Error).message; }
    }
    if (!amountError && wei !== null && bal && wei > bal.value) amountError = `Insufficient ${ASSET_SYMBOL} balance on ${name}`;
  }

  const blockers: string[] = [];
  if (!depositPolicy.allowed) blockers.push(depositPolicy.reason!);
  if (disabledReason) blockers.push(disabledReason);
  if (vault.status !== "unlocked") blockers.push("Unlock your vault");
  else if (!vault.backupVerified) blockers.push("Verify your backup (Backup & recovery)");
  // the shell's Connect Wallet button; the deposit itself asks the wallet to add and switch to the network
  if (!isConnected) blockers.push("Connect a wallet (top right)");
  // a failed read says so, never "still loading"
  if (pool.status === "error") blockers.push(`Pool data for ${name} could not be read right now (public RPC)`);
  else if (pool.status !== "ready") blockers.push("Pool state is still loading");
  if (pool.dead) blockers.push("Pool no longer accepts deposits");
  if (beta) {
    if (capacityQuery.isError) blockers.push("Beta capacity is unavailable. Retry before depositing.");
    else if (!capacityQuery.data) blockers.push("Checking on-chain beta capacity…");
    else if (capacityQuery.data.full) blockers.push(BETA_CAPACITY_FULL);
    else if (BigInt(capacityQuery.data.maxAllowedDepositBaseUnits) <= 0n || BigInt(capacityQuery.data.maxAllowedDepositBaseUnits) < pool.minDeposit) blockers.push("Remaining beta capacity is below the minimum deposit");
    else if (wei !== null && !amountError) {
      try { assertBetaDepositCapacity(wei, capacityQuery.data, betaPolicy!); }
      catch (error) { blockers.push((error as Error).message); }
    }
  }
  if (POOL_ASSET.kind === "erc20" && gasBalance?.value === 0n) blockers.push(`Add ETH on ${name} to pay approval and deposit gas`);
  if (isMainnetChainId(ref?.chainId) && (status.status !== "ready" || status.screening?.walletPublishable !== true)) {
    blockers.push("Mainnet eligibility status is unavailable or paused. Wait before depositing.");
  }

  if (amountError) blockers.push(amountError);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!depositPolicy.allowed) return toast.error(depositPolicy.reason!);
    if (disabledReason) return toast.error(disabledReason);
    if (amountError) return toast.error(amountError);
    if (beta && blockers.length) return toast.error(blockers[0]);
    if (!wei) return toast.error("Enter a valid amount");
    if (bal && wei > bal.value) return toast.error(`Insufficient balance on ${name}`);
    try {
      // into the pool this form shows, named explicitly (the network switcher is locked while it runs)
      await deposit(wei, ref?.key);
      if (beta) void capacityQuery.refetch();
      setAmount("");
      toast.success(`Deposit confirmed on ${name}`);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    onConfirmed?.();
  };

  return (
    <div className="deposit-layout">
      <div className="deposit-main">
        <form onSubmit={submit} className="deposit-form flex flex-col gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            The {name} pool records a commitment to your note{MULTI_NETWORK ? `; it can only be withdrawn on ${name}` : ""}.{" "}
            {!depositPolicy.allowed ? depositPolicy.reason : beta ? "Enter the amount you want to deposit, or use a quick amount below."
              : "Any amount is accepted; a standard amount that many deposits share makes a later withdrawal harder to link."}
          </p>

          {beta ?
            <BetaDepositAmounts policy={betaPolicy!} capacity={capacityQuery.data} unavailable={capacityQuery.isError}
              value={wei} text={amount} onChange={setAmount} onPick={use} disabled={busy || !depositPolicy.allowed}
              minimum={pool.minDeposit} balance={bal?.value} error={amountError} />
          : <div>
            <FieldLabel
              htmlFor="dep-amount"
              label={
                <>
                  Amount<span className="sr-only"> ({ASSET_SYMBOL})</span>
                </>
              }
              right={
                bal && (
                  <button
                    type="button"
                    className={TOOL_BTN}
                    disabled={busy || !depositPolicy.allowed}
                    onClick={() => setAmount(formatPoolAmount(POOL_ASSET.kind === "erc20" ? bal.value : bal.value > 10n ** 15n ? bal.value - 10n ** 15n : 0n, POOL_ASSET.decimals))}
                  >
                    Max
                  </button>
                )
              }
            />
            <div className={`${FIELD_BOX} h-12`}>
              <input
                id="dep-amount"
                inputMode="decimal"
                placeholder={POOL_ASSET.kind === "erc20" ? "100.00" : "0.01"}
                autoComplete="off"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                disabled={busy || !depositPolicy.allowed}
                aria-describedby="dep-amount-hint"
                className={`${FIELD_INPUT} font-mono text-[15px]`}
              />
              <span className="flex shrink-0 items-center gap-1.5 border-l border-border/60 pl-3 font-mono text-sm text-muted-foreground">
                <img src={POOL_ASSET.logo} alt="" className="h-8 w-8" />
                {ASSET_SYMBOL}
              </span>
            </div>
            <p id="dep-amount-hint" className={HINT}>
              {isConnected ? (
                <>Wallet balance on {name}: {" "}
                  {bal ? `${formatPoolAmount(bal.value)} ${ASSET_SYMBOL}` : "—"}</>
              ) : (
                // first-time path: the wallet is asked to add the network when the deposit is sent
                <>Connect a wallet to see its balance. Depositing asks it to add{" "}
                  {name} and switch to it.</>
              )}
              {pool.minDeposit > 0n && ` · minimum deposit ${formatPoolAmount(pool.minDeposit)} ${POOL_ASSET.symbol}`}
              {POOL_ASSET.kind === "erc20" && ` · up to ${POOL_ASSET.decimals} decimal places. ETH is needed for gas.`}
              {needsEth && faucet && network && (
                <>
                  {/* after a full sentence a space, after a figure the line's own separator */}
                  {isConnected || pool.minDeposit > 0n ? " · " : " "}
                  <a
                    href={faucet.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {faucetLinkLabel(network)}
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </>
              )}
            </p>
          </div>}

          {!beta && <StandardAmountChips amounts={ladder} value={wei} onPick={use} disabled={busy || !depositPolicy.allowed} ready={ready} />}

          {advice?.kind === "unusual" && advice.caution && (
            <Caution>
              {advice.caution}
              {advice.suggestion !== null && (
                <>
                  {" "}
                  <UseAmount wei={advice.suggestion} onUse={use} />
                </>
              )}
            </Caution>
          )}
          {advice?.kind === "few" && advice.caution && (
            <SoftNote>{advice.caution}</SoftNote>
          )}
          <DepositReadiness ready={ready} closed={pool.dead} status={status} services={services}
            depositPolicy={depositPolicy}
            delaySeconds={delay} confirmations={status.screening?.confirmations ?? ref?.network.aspConfirmations} />

          <Checklist title="Before you can deposit" items={blockers} />

          <Button
            type="submit"
            className={CTA}
            disabled={busy || blockers.length > 0 || !wei}
          >
            {busy
              ? "Depositing…"
              : network
                ? `Deposit on ${network.shortName}`
                : "Deposit"}
          </Button>
        </form>

        <OpStatus kind="deposit" />

        {/* the next step of the first-time path, right after a deposit lands */}
        {deposited && (
          <InfoNote icon={Clock} title="Next: wait, then withdraw">
            Your note is in the pool.{" "}
            {delay > 0
              ? `It becomes eligible after at least ${formatDelay(delay)} and the required confirmations, then waits for inclusion in a published root. `
              : ""}Withdrawing as soon as it can is
            easy to link by timing: wait for more deposits, then withdraw to a fresh address. The Withdraw tab&apos;s privacy check suggests how long.
          </InfoNote>
        )}
      </div>
      <aside className="deposit-information" aria-label="Deposit information">
        <PoolSizeNote size={size} networkName={name} delaySeconds={delay} />

        {/* the screening policy, before anything is sent: when a new deposit can leave privately */}
        <InfoNote icon={FileCheck2} title="Screening">
          {isMainnetChainId(ref?.chainId)
            ? `A new deposit needs ${status.screening?.confirmations ?? ref?.network.aspConfirmations} confirmations${delay > 0 ? ` and an inclusion delay of ${formatDelay(delay)}` : ""}, then a published root that includes it. The additional waiting time depends on when the publisher approves the next root.`
            : delay > 0
            ? `A new deposit becomes eligible ${formatDelay(delay)} after its block time, then waits for a root that includes it, unless it is excluded. Eligibility alone does not make a private withdrawal ready. Publication adds waiting time and has no guaranteed deadline.`
            : "A new deposit can be withdrawn privately once the next association-set root includes it, unless it is excluded."}{" "}
          Ragequit (public exit) requires an unspent note, its proof, the
          original depositor's wallet and gas.{" "}
          <PolicyLink>How screening works</PolicyLink>
        </InfoNote>

        <InfoNote icon={Eye} title="What stays public">
          Your depositing address, the amount and the time are visible on-chain, exactly like a normal transfer. What the pool hides is the link between this
          deposit and the withdrawal that later spends it.
        </InfoNote>
      </aside>
    </div>
  );
}
