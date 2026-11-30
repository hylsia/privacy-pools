import type { CheckState } from "./PrivacyCheck";
import { formatAge } from "@/privacy/guidance";
import { INSET } from "./ui";

/** Facts from the local public-data model, without presenting a probability of anonymity. */
export default function PrivateFundPrivacy({
  state,
  linked,
  destination,
  held,
}: {
  state: CheckState;
  linked: boolean;
  destination: string;
  held: boolean;
}) {
  const c = state.check;
  const other = (n: number | null | undefined) =>
    n == null ? "Unavailable" : `${Math.max(0, n - 1)} other deposits`;
  return (
    <section
      className={`${INSET} fund-inset`}
      aria-labelledby="fund-privacy-check"
    >
      <div>
        <h3 id="fund-privacy-check" className="font-semibold">
          Your privacy conditions
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Calculated on this device from this pool’s public history and the
          selected association set.
        </p>
      </div>
      <dl className="fund-privacy-facts text-sm">
        <div>
          <dt className="text-muted-foreground">
            Eligible cover for this amount
          </dt>
          <dd className="mt-1 font-medium">
            {held ? "Note not eligible for withdrawal" : other(c?.couldFund)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Destination address check</dt>
          <dd className="mt-1 font-medium">
            {!destination
              ? "Enter your Polymarket account wallet"
              : linked
                ? "Known source address — choose another account"
                : "No direct reuse found in this vault’s known sources"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Amount matching</dt>
          <dd className="mt-1 font-medium">
            {c?.sameAmount == null
              ? "Partial withdrawal; amount can still narrow the crowd"
              : `${other(c.sameAmount)} match the full deposit amount`}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Timing comparison</dt>
          <dd className="mt-1 font-medium">
            {other(c?.timingCrowd)}
            {c?.elapsed != null
              ? ` · deposit age ${formatAge(c.elapsed)}`
              : " · public block times unavailable"}
          </dd>
        </div>
      </dl>
      {c && (
        <p className="text-sm leading-relaxed">
          {c.wait.kind === "never"
            ? "Waiting alone does not improve amount uniqueness. Consider funding a smaller amount and retaining the change note."
            : c.wait.kind === "quiet"
              ? "The pool is too quiet to estimate a useful waiting period."
              : c.wait.kind === "wait" || c.wait.kind === "beyond"
                ? "Waiting may improve timing cover if other participants deposit. Recheck before sending."
                : "Review the current cover and address checks before sending."}
        </p>
      )}
      <p className="border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground">
        Counts refer to deposits, not independent people. Own, excluded and
        publicly exited deposits do not provide cover. Address checks cannot
        detect off-chain links. Amounts, timing, bridge activity and Polymarket
        balances and trading remain public; waiting does not guarantee
        anonymity.
      </p>
    </section>
  );
}
