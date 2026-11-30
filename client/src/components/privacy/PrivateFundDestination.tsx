import { formatUnits } from "viem";
import type { PrivateFundState } from "@/privacy/usePrivateFund";
import { usableAddress } from "@/privacy/privateFund";
import { formatPoolAmount, ASSET_SYMBOL } from "@/privacy/format";
import { Button } from "@/components/ui/button";
import { FIELD_BOX, FIELD_INPUT, FieldLabel, INSET } from "./ui";

const usd = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(value);
const link = "text-primary underline underline-offset-4";

export default function PrivateFundDestination({
  fund,
  busy,
  canReview,
  fundingBlocked,
}: {
  fund: PrivateFundState;
  busy: boolean;
  canReview: boolean;
  fundingBlocked: boolean;
}) {
  const { plan, submitted } = fund;
  return (
    <section
      className="fund-destination flex min-w-0 flex-col gap-4"
      aria-label="Polymarket funding destination"
    >
      <div>
        <FieldLabel htmlFor="fund-wallet" label="Polymarket account wallet" />
        <div className={`${FIELD_BOX} fund-wallet-field`}>
          <input
            id="fund-wallet"
            value={fund.wallet}
            onChange={e => fund.setWallet(e.target.value.trim())}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            disabled={busy || !!submitted}
            aria-describedby="fund-wallet-hint"
            aria-invalid={!!fund.wallet && !usableAddress(fund.wallet)}
            className={`${FIELD_INPUT} min-w-0 font-mono text-sm`}
          />
        </div>
        <p
          id="fund-wallet-hint"
          className="mt-2 text-sm leading-relaxed text-muted-foreground"
        >
          Copy the account wallet address shown by Polymarket. It may differ
          from the wallet you use to log in. An incorrect address can
          permanently lose funds.
        </p>
        {fund.wallet && !usableAddress(fund.wallet) && (
          <p className="mt-2 text-sm text-destructive">
            Enter a valid, nonzero EVM account wallet address.
          </p>
        )}
      </div>
      <p
        className="fund-bridge-support rounded-lg bg-background px-4 py-3 text-sm leading-relaxed text-muted-foreground"
        role="status"
      >
        {fund.support.loading
          ? "Checking supported assets…"
          : (fund.support.error ??
            `Bridge minimum: ${usd(fund.support.asset?.minCheckoutUsd ?? 0)} after the relayer fee. Destination: pUSD on Polygon.`)}
      </p>
      {fund.support.error && (
        <Button
          type="button"
          variant="outline"
          className="fund-secondary-action"
          disabled={busy || !!submitted}
          onClick={fund.retrySupport}
        >
          Retry bridge connection
        </Button>
      )}
      <label className="fund-consent flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 accent-primary"
          checked={fund.consent}
          onChange={e => fund.setConsent(e.target.checked)}
          disabled={busy || !!submitted}
        />
        <span>
          I agree to share this destination wallet, source network, token and
          net amount directly with Polymarket’s bridge to request a quote and
          deposit address. The bridge also sees my IP address.
        </span>
      </label>
      {fundingBlocked && !submitted && (
        <p id="fund-review-wait-hint" className="text-sm leading-relaxed text-muted-foreground">
          You can review the current route and fees while waiting. Sending still
          requires the screening, ASP root, cover and time conditions listed below.
          A review expires after 5 minutes; refresh it before sending if needed.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="fund-secondary-action w-full"
        onClick={() => void fund.review()}
        aria-describedby={fundingBlocked ? "fund-review-wait-hint" : undefined}
        disabled={
          busy ||
          !!submitted ||
          fund.reviewing ||
          !canReview ||
          !fund.consent ||
          !usableAddress(fund.wallet) ||
          fund.support.loading ||
          !!fund.support.error
        }
      >
        {fund.reviewing
          ? "Requesting funding route…"
          : plan
            ? "Refresh funding review"
            : "Review funding"}
      </Button>
      {fund.error && (
        <p role="alert" className="text-sm text-destructive">
          {fund.error}
        </p>
      )}
      {fund.expired && !submitted && (
        <p role="status" className="text-sm text-amber-600 dark:text-amber-400">
          Review expired. Request a fresh quote before submitting.
        </p>
      )}
      {plan && !submitted && (
        <div className={`${INSET} fund-review space-y-5 text-sm`}>
          <h3 className="text-base font-semibold">Review Polymarket funding</h3>
          <dl className="space-y-3">
            <div>
              <dt className="text-muted-foreground">
                Polymarket account wallet
              </dt>
              <dd className="mt-1 break-all font-mono">{plan.intent.wallet}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                Bridge recipient on the source network
              </dt>
              <dd className="mt-1 break-all font-mono">{plan.recipient}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">
                Sent to bridge after relayer fee
              </dt>
              <dd className="font-mono">
                {formatPoolAmount(
                  plan.intent.amountWei - plan.intent.feeWei,
                  18
                )}{" "}
                {ASSET_SYMBOL}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">
                Estimated destination amount
              </dt>
              <dd className="font-mono">
                {formatUnits(BigInt(plan.quote.estToTokenBaseUnit), 6)} pUSD
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">
                Estimated value difference, including bridge costs
              </dt>
              <dd className="font-mono">
                {usd(
                  Math.max(0, plan.quote.estInputUsd - plan.quote.estOutputUsd)
                )}
              </dd>
            </div>
          </dl>
          <p className="text-muted-foreground">
            Review valid until {new Date(plan.expiresAt).toLocaleTimeString()}.
            Amounts are estimates; this transfer has no guaranteed minimum pUSD
            output. Once submitted, Hylsia cannot cancel or recover the bridge
            transfer.
          </p>
          <label className="fund-consent flex cursor-pointer items-start gap-3 leading-relaxed">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-primary"
              checked={fund.acknowledged}
              onChange={e => fund.setAcknowledged(e.target.checked)}
              disabled={busy}
            />
            <span>
              I checked the account wallet, bridge recipient and amount. I
              understand that the bridge can delay or reject processing, and
              Polymarket wallet activity remains public.
            </span>
          </label>
        </div>
      )}
      {submitted && (
        <div
          className={`${INSET} fund-tracking space-y-4 text-sm leading-relaxed`}
          role="status"
        >
          <h3 className="text-base font-semibold">
            Source withdrawal submitted
          </h3>
          <p className="text-muted-foreground">
            Pool confirmation and Polymarket credit are separate. Check the
            transaction in your vault activity before sending again. Keep these
            details until the bridge finishes.
          </p>
          <p className="rounded-lg border border-border/60 bg-card p-3 break-all font-mono">
            {submitted.txHash}
          </p>
          <p className="text-muted-foreground">Bridge recipient</p>
          <p className="break-all font-mono">{submitted.plan.recipient}</p>
          <p className="text-muted-foreground">Polymarket account wallet</p>
          <p className="break-all font-mono">{submitted.plan.intent.wallet}</p>
          <a
            href="#funding-history"
            className="inline-flex rounded-lg border border-border px-4 py-2 text-primary hover:bg-card"
          >
            Track this funding transfer
          </a>
          <p className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border/60 pt-4">
            <a
              href="https://polymarket.com"
              target="_blank"
              rel="noopener noreferrer"
              className={link}
            >
              Check Polymarket balance
            </a>
            <a
              href="https://intercom.help/funxyz/en/articles/10732578-contact-us"
              target="_blank"
              rel="noopener noreferrer"
              className={link}
            >
              Bridge support
            </a>
          </p>
          <p className="text-muted-foreground">
            The submitted funding route is saved in your encrypted vault
            activity. Unlock this vault on the same device to resume tracking in{" "}
            <a href="#funding-history" className={link}>
              Funding history
            </a>{" "}
            after a reload. Saved observations remain encrypted on this device;
            a fresh destination review is required for every new transfer.
          </p>
        </div>
      )}
    </section>
  );
}
