import {
  BETA_CAPACITY_FULL,
  BETA_DEPOSIT_POLICY,
  betaAmountLabel,
  type BetaDepositCapacity,
  type BetaDepositPolicy,
} from "@shared/privacy/depositLimits";
import { Button } from "@/components/ui/button";
import { POOL_ASSETS } from "@shared/privacy/assets";

/** Local amount entry and capacity matching; submission still reveals the public deposit amount. */
export default function BetaDepositAmounts({
  capacity,
  policy = BETA_DEPOSIT_POLICY,
  unavailable,
  value,
  text,
  onChange,
  onPick,
  disabled,
  minimum,
  balance,
  error,
}: {
  capacity?: BetaDepositCapacity;
  policy?: BetaDepositPolicy;
  unavailable: boolean;
  value: bigint | null;
  text: string;
  onChange: (value: string) => void;
  onPick: (amount: bigint) => void;
  disabled: boolean;
  minimum: bigint;
  balance?: bigint;
  error?: string | null;
}) {
  const asset = POOL_ASSETS[policy.assetId];
  const label = (amount: bigint) => betaAmountLabel(amount, policy);
  const limit =
    capacity && !unavailable ? BigInt(capacity.maxAllowedDepositBaseUnits) : 0n;
  const affordable =
    balance === undefined ? 0n : balance < limit ? balance : limit;
  const maximum = policy.allowCustomAmounts
    ? affordable
    : policy.depositAmounts.reduce(
        (max, amount) => (amount <= affordable && amount > max ? amount : max),
        0n
      );
  return (
    <section className="deposit-amount-panel" aria-label="Deposit amount">
      <div className="deposit-amount-heading">
        <label htmlFor="dep-amount">Amount ({asset.symbol})</label>
        <span>
          Wallet balance{" "}
          <strong>{balance === undefined ? "—" : label(balance)}</strong>
        </span>
      </div>
      <div className="deposit-amount-box" data-invalid={!!error}>
        <input
          id="dep-amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="0.00"
          maxLength={32}
          value={text}
          onChange={event => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={`dep-amount-hint${error ? " dep-amount-error" : ""}`}
          className="deposit-amount-input bg-transparent! focus:shadow-none!"
        />
        <span className="deposit-asset-label">
          <img src={asset.logo} width={28} height={28} alt="" />
          {asset.symbol}
        </span>
      </div>
      <div className="deposit-quick-row">
        <div
          role="group"
          aria-label="Quick deposit amounts"
          className="flex flex-wrap gap-2"
        >
          {policy.depositAmounts.map(amount => (
            <Button
              key={String(amount)}
              type="button"
              size="sm"
              className="rounded-lg"
              variant={value === amount ? "default" : "outline"}
              aria-pressed={value === amount}
              onClick={() => onPick(amount)}
              disabled={
                disabled ||
                unavailable ||
                !capacity ||
                amount < minimum ||
                amount > limit ||
                (balance !== undefined && amount > balance)
              }
            >
              {label(amount)}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={disabled || maximum <= 0n || maximum < minimum}
            onClick={() => onPick(maximum)}
          >
            Max
          </Button>
        </div>
        <p id="dep-amount-hint">
          {policy.allowCustomAmounts
            ? `Enter any amount up to ${label(policy.maxDeposit)}. Up to 6 decimal places.`
            : `Choose ${policy.depositAmounts.map(label).join(" or ")}.`}
        </p>
      </div>
      {error && (
        <p id="dep-amount-error" role="alert" className="deposit-amount-error">
          {error}
        </p>
      )}
      <dl className="deposit-limit-summary">
        <div>
          <dt>Maximum deposit now</dt>
          <dd>{capacity && !unavailable ? label(limit) : "—"}</dd>
        </div>
        <div>
          <dt>Remaining pool capacity</dt>
          <dd>
            {capacity && !unavailable
              ? label(BigInt(capacity.remainingBaseUnits))
              : "—"}
          </dd>
        </div>
      </dl>
      <p className="deposit-capacity-status" role="status" aria-live="polite">
        {unavailable
          ? "Beta capacity is unavailable. Retry before depositing."
          : !capacity
            ? "Checking on-chain beta capacity…"
            : capacity.full
              ? BETA_CAPACITY_FULL
              : `Pool balance limit: ${label(policy.maxPoolBalance)}. ETH is needed for approval and deposit gas.`}
      </p>
      <details className="deposit-limit-details">
        <summary>How beta limits work</summary>
        <p>
          Soft beta limits: {label(policy.maxDeposit)} per deposit;{" "}
          {label(policy.maxPoolBalance)} total pool balance.
        </p>
        <p>
          These soft limits are evaluated on your device using its RPC and a
          public API capacity comparison. Direct contract calls and concurrent
          deposits can exceed them. Withdrawals and ragequit remain available
          under their normal conditions.
        </p>
        <p>
          Depositing through this beta app requires working RPC reads and the
          scheduled API comparison. Your selected amount is never sent to the
          capacity API.
        </p>
      </details>
    </section>
  );
}
