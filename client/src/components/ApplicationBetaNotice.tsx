import { BETA_DEPOSIT_POLICIES, betaAmountLabel } from "@shared/privacy/depositLimits";

/** Static beta information for the Security & status documentation only. No wallet or API access. */
export default function ApplicationBetaNotice({ className = "" }: { className?: string }) {
  return (
    <aside aria-label="Beta notice" className={`rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed text-foreground ${className}`}>
      <p><strong>Ethereum USDC beta; Robinhood Chain USDG beta.</strong> Not independently audited. Single-operator trusted setup.</p>
      <p className="mt-1 text-muted-foreground">
        {BETA_DEPOSIT_POLICIES.map(policy => <span key={policy.chainId} className="block">
          App limits: {betaAmountLabel(policy.maxDeposit, policy)} per deposit; {betaAmountLabel(policy.maxPoolBalance, policy)} total pool balance.
        </span>)}
        {" "}These are soft limits; direct transactions and concurrent deposits can exceed them. Other pools are in maintenance for new deposits.
        {" "}<a href="/docs/security" className="font-medium text-primary underline underline-offset-4">Read security &amp; status</a>.
      </p>
    </aside>
  );
}
