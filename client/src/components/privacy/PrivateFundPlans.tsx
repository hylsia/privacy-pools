import { useState } from "react";
import { Button } from "@/components/ui/button";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { fundingDraftReady, type FundingDraft } from "@/privacy/fundingJournal";
import { usableAddress } from "@/privacy/privateFund";
import { formatPoolAmount, ASSET_SYMBOL } from "@/privacy/format";
import { INSET } from "./ui";

export default function PrivateFundPlans({
  noteKey,
  amountWei,
  wallet,
  minCover,
  notBefore,
  cover,
  onConditions,
  onResume,
  disabled,
}: {
  noteKey: string;
  amountWei: bigint | null;
  wallet: string;
  minCover: number;
  notBefore: number;
  cover: number | null;
  onConditions: (minCover: number, notBefore: number) => void;
  onResume: (draft: FundingDraft) => void;
  disabled: boolean;
}) {
  const {
    activePool,
    spendable,
    fundingJournal,
    fundingJournalError,
    saveFundingDraft,
    removeFundingDraft,
  } = usePrivacy();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const plans = fundingJournal.plans.filter(
    p =>
      p.chainId === activePool?.chainId &&
      p.pool.toLowerCase() === activePool?.pool.toLowerCase()
  );
  const note = spendable.find(n => n.commitment.toString() === noteKey);
  const save = async () => {
    if (
      !activePool ||
      !note ||
      !amountWei ||
      amountWei > note.value ||
      !usableAddress(wallet)
    )
      return;
    setSaving(true);
    setMessage(null);
    try {
      const existing = plans.find(p => p.noteKey === noteKey);
      await saveFundingDraft({
        id: existing?.id ?? crypto.randomUUID(),
        chainId: activePool.chainId,
        pool: activePool.pool,
        noteKey,
        amountWei: amountWei.toString(),
        wallet,
        minCover,
        notBefore,
        createdAt: existing?.createdAt ?? Date.now(),
      });
      setMessage(
        "Plan saved encrypted on this device. Resume and review fresh fees before sending."
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (id: string) => {
    setSaving(true);
    try {
      await removeFundingDraft(id);
      setMessage("Plan deleted. No transaction was sent.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <section
      className={`${INSET} fund-inset`}
      aria-labelledby="fund-plan-title"
    >
      <div>
        <h3 id="fund-plan-title" className="font-semibold">
          Wait and review later
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Set your conditions. Hylsia never sends a saved plan automatically,
          and does not monitor it while the page is closed.
          {" "}Your chosen funding time is additional to the pool’s screening wait, confirmations and published ASP root. You can review a quote before that time.
        </p>
      </div>
      <div className="fund-plan-fields">
        <label className="flex min-w-0 flex-col gap-2 text-sm">
          <span>Minimum other cover deposits</span>
          <input
            type="number"
            min={1}
            max={10000}
            step={1}
            value={minCover}
            disabled={disabled || saving}
            onChange={e => {
              const n = Number(e.target.value);
              if (Number.isSafeInteger(n) && n >= 1 && n <= 10000)
                onConditions(n, notBefore);
            }}
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-2 text-sm">
          <span>Earliest funding time</span>
          <select
            disabled={disabled || saving}
            value=""
            onChange={e =>
              onConditions(
                minCover,
                Number(e.target.value)
                  ? Date.now() + Number(e.target.value) * 60000
                  : 0
              )
            }
            className="w-full rounded-lg border border-border bg-background px-3 py-2"
          >
            <option value="" disabled>
              Choose a waiting period
            </option>
            <option value="0">No time condition</option>
            <option value="30">In 30 minutes</option>
            <option value="120">In 2 hours</option>
            <option value="1440">In 24 hours</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground">
        {notBefore
          ? `Do not fund before ${new Date(notBefore).toLocaleString()}.`
          : "No minimum waiting period."}{" "}
        {cover === null
          ? "Select a note and amount to check cover."
          : `${cover} other cover deposits currently found.`}
      </p>
      <Button
        type="button"
        variant="outline"
        className="fund-secondary-action"
        disabled={
          disabled ||
          saving ||
          !note ||
          !amountWei ||
          amountWei <= 0n ||
          amountWei > note.value ||
          !usableAddress(wallet) ||
          !!fundingJournalError
        }
        onClick={() => void save()}
      >
        {saving ? "Saving…" : "Save funding plan"}
      </Button>
      {(message || fundingJournalError) && (
        <p className="text-sm" role="status">
          {fundingJournalError ?? message}
        </p>
      )}
      {plans.length > 0 && (
        <div className="space-y-3 border-t border-border/60 pt-4">
          <h4 className="text-sm font-semibold">Saved plans · this pool</h4>
          {plans.map(p => {
            const available = spendable.some(
              n =>
                n.commitment.toString() === p.noteKey &&
                n.value >= BigInt(p.amountWei)
            );
            const attempt = fundingJournal.attempts.find(
              a =>
                a.chainId === p.chainId &&
                a.pool.toLowerCase() === p.pool.toLowerCase() &&
                a.noteKey === p.noteKey &&
                a.outcome !== "reverted"
            );
            const current =
              p.noteKey === noteKey && p.amountWei === amountWei?.toString();
            return (
              <article
                key={p.id}
                className="space-y-2 rounded-lg bg-background p-3 text-sm"
              >
                <p className="font-medium">
                  {formatPoolAmount(BigInt(p.amountWei))} {ASSET_SYMBOL} · at
                  least {p.minCover} other deposits
                </p>
                <p className="break-all font-mono text-xs text-muted-foreground">
                  {p.wallet}
                </p>
                <p>
                  {attempt
                    ? "Funding already attempted — check history before resending."
                    : !available
                      ? "Note unavailable or spent. Choose another note for new funding."
                      : current && fundingDraftReady(p, cover, Date.now())
                        ? "Local conditions met — fresh destination and fee review required."
                        : Date.now() < p.notBefore
                          ? `Waiting until ${new Date(p.notBefore).toLocaleString()}`
                          : "Resume to check current eligibility, cover and fees."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled || saving || !available || !!attempt}
                    onClick={() => {
                      onResume(p);
                      setMessage(
                        "Plan restored. Consent, quotes and confirmation must be reviewed again."
                      );
                    }}
                  >
                    Resume plan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={disabled || saving}
                    onClick={() => void remove(p.id)}
                  >
                    Delete plan
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Plans contain destination addresses and local note references. They are
        encrypted with your vault on this device, and are not included in your
        seed backup. Deleting a plan does not release a submitted funding
        attempt.
      </p>
    </section>
  );
}
