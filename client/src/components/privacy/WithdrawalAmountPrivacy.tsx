import {
  BETA_DEPOSIT_POLICY,
  betaAmountLabel,
  type BetaDepositPolicy,
} from "@shared/privacy/depositLimits";
import { withdrawalAmountWarnings } from "@/privacy/withdrawalAmounts";
import { Button } from "@/components/ui/button";

/** Passive privacy advice inside the check, deliberately independent of submit blockers. */
export default function WithdrawalAmountPrivacy({
  noteValue,
  amount,
  onPick,
  disabled,
  policy = BETA_DEPOSIT_POLICY,
}: {
  policy?: BetaDepositPolicy;
  noteValue: bigint | null;
  amount: bigint | null;
  onPick: (amount: bigint) => void;
  disabled: boolean;
}) {
  const warnings = withdrawalAmountWarnings(noteValue, amount, policy);
  return (
    <div aria-label="Withdrawal amount privacy" className="space-y-2 text-xs">
      <div aria-live="polite">
        {warnings.map(text => (
          <p key={text} className="text-amber-700 dark:text-amber-300">
            {text}
          </p>
        ))}
      </div>
      <div
        role="group"
        aria-label="Quick withdrawal amounts"
        className="flex flex-wrap gap-2"
      >
        {policy.depositAmounts.map(value => (
          <Button
            key={String(value)}
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || noteValue === null || value > noteValue}
            onClick={() => onPick(value)}
          >
            {betaAmountLabel(value, policy)}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || noteValue === null || noteValue <= 0n}
          onClick={() => {
            if (noteValue !== null) onPick(noteValue);
          }}
        >
          Full
        </Button>
      </div>
      <p className="text-muted-foreground">
        Suggestions only: any otherwise valid withdrawal amount remains
        available. Standard amounts and full withdrawals can still be linked
        through amounts, timing and fees.
      </p>
    </div>
  );
}
