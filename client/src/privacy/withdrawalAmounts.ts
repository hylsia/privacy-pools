/** Local advisory only. These choices never restrict withdrawal validity or contact a server. */
import {
  BETA_DEPOSIT_POLICY,
  betaAmountChoices,
  betaAmountLabel,
  type BetaDepositPolicy,
} from "@shared/privacy/depositLimits";

export function withdrawalAmountWarnings(
  noteValue: bigint | null,
  amount: bigint | null,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): string[] {
  if (
    noteValue === null ||
    amount === null ||
    amount <= 0n ||
    amount > noteValue
  )
    return [];
  const warnings: string[] = [];
  const full = amount === noteValue;
  if (!full && !policy.depositAmounts.includes(amount)) {
    warnings.push(
      `Non-standard withdrawal amount: ${betaAmountLabel(amount, policy)}. Outside ${betaAmountChoices(policy)} or a full-note withdrawal, a distinctive amount can make this withdrawal easier to link.`
    );
  }
  const change = noteValue - amount;
  if (change > 0n && !policy.depositAmounts.includes(change)) {
    warnings.push(
      `Non-standard change amount: ${betaAmountLabel(change, policy)}. A distinctive remaining note can make this and later withdrawals easier to correlate.`
    );
  }
  return warnings;
}
