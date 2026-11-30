import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { formatUnits, type Address } from "viem";
import {
  fundingDestinationReader,
  verifyFundingCredit,
} from "@/privacy/fundingTracking";
import {
  PrivateFundProgress,
  PrivateFundRecovery,
} from "./PrivateFundProgress";
import { Button } from "@/components/ui/button";
import { explorerTxUrl, PRIVACY_POOLS } from "@/privacy/config";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import {
  getFundingActivity,
  matchingFundingActivity,
  type BridgeActivity,
} from "@/privacy/privateFund";
import {
  readFundingTransfer,
  type FundingTransfer,
} from "@/privacy/privateFundHistory";
import { CARD, INSET, Pill } from "./ui";

function Transfer({ transfer }: { transfer: FundingTransfer }) {
  const { fundingJournal, saveFundingObservation, checkFundingSource } =
    usePrivacy();
  const observation = fundingJournal.observations[transfer.id];
  const [checking, setChecking] = useState(false);
  const [activity, setActivity] = useState<BridgeActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const source = PRIVACY_POOLS.find(
    pool =>
      pool.chainId === transfer.chainId &&
      pool.pool.toLowerCase() === transfer.pool.toLowerCase()
  );
  if (!source) return null;
  const check = async () => {
    if (checking) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setError(null);
    try {
      const sourceTime = await checkFundingSource(transfer.id);
      if (sourceTime === null)
        throw new Error(
          "Source transaction reverted. No bridge credit is expected from this transaction."
        );
      if (controller.signal.aborted) return;
      const rows = await getFundingActivity(
        transfer.recipient as Address,
        controller.signal,
        transfer.createdAt
      );
      if (!controller.signal.aborted) {
        const candidates = matchingFundingActivity(
          rows,
          transfer,
          transfer.createdAt
        );
        const credit =
          observation?.credit &&
          candidates.some(
            c =>
              c.status === "COMPLETED" &&
              c.txHash?.toLowerCase() ===
                observation.credit!.txHash.toLowerCase()
          )
            ? observation.credit
            : undefined;
        await saveFundingObservation(transfer.id, {
          checkedAt: Date.now(),
          candidates,
          credit,
        });
        if (!controller.signal.aborted) setActivity(candidates);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message);
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  };
  const verify = async (candidate: BridgeActivity) => {
    if (checking) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setError(null);
    try {
      const sourceTime = await checkFundingSource(transfer.id);
      if (sourceTime === null) throw new Error("Source withdrawal reverted.");
      if (controller.signal.aborted) return;
      const rows = matchingFundingActivity(
        await getFundingActivity(
          transfer.recipient as Address,
          controller.signal,
          transfer.createdAt
        ),
        transfer,
        transfer.createdAt
      );
      const fresh = rows.find(
        row =>
          row.txHash?.toLowerCase() === candidate.txHash?.toLowerCase() &&
          row.status === "COMPLETED"
      );
      if (!fresh)
        throw new Error(
          "Completed bridge candidate is no longer reported. Check again later."
        );
      const credit = await verifyFundingCredit(
        transfer,
        fresh,
        fundingDestinationReader(),
        sourceTime
      );
      if (!controller.signal.aborted) {
        await saveFundingObservation(transfer.id, {
          checkedAt: Date.now(),
          candidates: rows,
          credit,
        });
        if (!controller.signal.aborted) setActivity(rows);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  };
  const download = () => {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              format: "hylsia-funding-receipt",
              ...transfer,
              observation,
              sourceAttributionVerified: false,
            },
            null,
            2
          ),
        ],
        { type: "application/json" }
      )
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "hylsia-funding-receipt.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const sourceLink = explorerTxUrl(transfer.chainId, transfer.txHash);
  return (
    <article className={`${INSET} fund-inset`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            Polymarket ·{" "}
            {formatUnits(BigInt(transfer.netAmountWei), transfer.decimals)}{" "}
            {source.assetId?.toUpperCase() ?? "asset"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {source.network.name} ·{" "}
            {new Date(transfer.createdAt).toLocaleString()}
          </p>
        </div>
        <Pill tone={transfer.status === "confirmed" ? "profit" : "warning"}>
          Source{" "}
          {transfer.status === "failed" ? "needs checking" : transfer.status}
        </Pill>
      </div>
      <PrivateFundProgress transfer={transfer} observation={observation} />
      <dl className="flex min-w-0 flex-col gap-4 text-sm">
        <div className="min-w-0">
          <dt className="text-muted-foreground">Source transaction</dt>
          <dd className="mt-1 break-all font-mono">
            {sourceLink ? (
              <a
                href={sourceLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline-offset-4 hover:underline"
              >
                {transfer.txHash}
              </a>
            ) : (
              transfer.txHash
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Polymarket account wallet</dt>
          <dd className="mt-1 break-all font-mono">{transfer.wallet}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Bridge recipient</dt>
          <dd className="mt-1 break-all font-mono">{transfer.recipient}</dd>
        </div>
      </dl>
      {transfer.error && (
        <p className="text-sm text-amber-700 dark:text-amber-400" role="status">
          Source confirmation: {transfer.error} Check the explorer before
          sending again.
        </p>
      )}
      <p className="text-sm leading-relaxed text-muted-foreground">
        Source confirmation does not confirm Polymarket credit. Checking bridge
        activity shares this bridge address and your IP with the provider;
        source receipt checks use your configured RPC. No request is made
        automatically when you unlock.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          className="fund-secondary-action"
          disabled={checking}
          onClick={() => void check()}
        >
          {checking ? "Checking transfer…" : "Check source and bridge"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="fund-secondary-action"
          onClick={download}
        >
          Download receipt
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error} A tracking failure does not mean funds were not sent.
        </p>
      )}
      {activity && (
        <div
          className="space-y-3 border-t border-border/60 pt-4 text-sm"
          role="status"
        >
          {activity.length === 0 ? (
            <p>
              No recent matching bridge activity yet. Do not resend solely
              because it has not appeared.
            </p>
          ) : (
            <>
              <p>
                Provider activity matching this network, token and amount. These
                are candidates, not proof of credit for this source transaction.
                Verify your Polymarket balance.
              </p>
              {activity.map((row, index) => (
                <div
                  key={`${row.txHash ?? row.status}-${index}`}
                  className="break-all font-mono"
                >
                  {row.status}
                  {row.txHash && (
                    <>
                      {" "}
                      ·{" "}
                      <a
                        href={`https://polygonscan.com/tx/${row.txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        Polygon transaction
                      </a>
                    </>
                  )}
                  {row.status === "COMPLETED" && row.txHash && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="ml-2 mt-2"
                      disabled={checking}
                      onClick={() => void verify(row)}
                    >
                      Verify pUSD receipt
                    </Button>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}
      {activity?.some(row => row.status === "COMPLETED" && row.txHash) && (
        <p className="text-xs text-muted-foreground">
          Receipt verification sends the destination hash to Polygon’s public
          RPC. It checks the pUSD contract, your exact recipient, net credit,
          block time and at least two confirmations. Source attribution remains
          unverified.
        </p>
      )}
      {observation?.credit && (
        <p className="text-sm">
          Verified receipt:{" "}
          {formatUnits(BigInt(observation.credit.amountWei), 6)} pUSD net
          received on{" "}
          {new Date(observation.credit.confirmedAt).toLocaleString()}. Last
          verified {new Date(observation.credit.verifiedAt).toLocaleString()}.{" "}
          <a
            className="text-primary hover:underline"
            href={`https://polygonscan.com/tx/${observation.credit.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            View destination receipt
          </a>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Source relayer fee:{" "}
        {formatUnits(BigInt(transfer.feeWei), transfer.decimals)}{" "}
        {source.assetId?.toUpperCase() ?? "asset"}. Estimated destination:{" "}
        {formatUnits(BigInt(transfer.estimatedPusdWei), 6)} pUSD.
        {transfer.metrics?.sourceGasWei
          ? ` Source gas paid by the relayer: ${formatUnits(BigInt(transfer.metrics.sourceGasWei), 18)} ETH.`
          : ""}
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a
          href="https://polymarket.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          Check Polymarket balance
        </a>
        <a
          href="https://intercom.help/funxyz/en/articles/10732578-contact-us"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          Bridge support
        </a>
      </div>
    </article>
  );
}

export default function PrivateFundHistory() {
  const { activity, vault, fundingJournal } = usePrivacy();
  if (vault.status !== "unlocked") return null;
  const transfers = activity.flatMap(entry => {
    const value = readFundingTransfer(entry);
    return value ? [value] : [];
  });
  return (
    <section
      id="funding-history"
      className={`${CARD} fund-workspace fund-card-content scroll-mt-28`}
      aria-labelledby="fund-history-title"
    >
      <div>
        <h2 id="fund-history-title" className="text-lg font-semibold">
          Funding history
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Saved on this device inside your encrypted vault activity. Unlock to
          resume tracking after a reload; forgetting the vault removes this
          history. Your seed backup does not contain this device’s activity.
          Download receipts if you need a separate copy. Receipt exports are
          unencrypted copies of the route details.
        </p>
      </div>
      <PrivateFundRecovery />
      {transfers.length > 0 && (
        <dl className="fund-history-summary text-sm">
          <div className="rounded-lg bg-background p-3">
            <dt className="text-muted-foreground">Source confirmed</dt>
            <dd className="mt-1 text-lg font-semibold">
              {transfers.filter(t => t.status === "confirmed").length} /{" "}
              {transfers.length}
            </dd>
          </div>
          <div className="rounded-lg bg-background p-3">
            <dt className="text-muted-foreground">Source needs checking</dt>
            <dd className="mt-1 text-lg font-semibold">
              {transfers.filter(t => t.status !== "confirmed").length}
            </dd>
          </div>
          <div className="rounded-lg bg-background p-3">
            <dt className="text-muted-foreground">
              Unique pUSD receipts verified
            </dt>
            <dd className="mt-1 text-lg font-semibold">
              {
                new Set(
                  transfers.flatMap(t => {
                    const hash =
                      fundingJournal.observations[t.id]?.credit?.txHash;
                    return hash ? [hash.toLowerCase()] : [];
                  })
                ).size
              }
            </dd>
          </div>
        </dl>
      )}
      {transfers.length ? (
        <div className="space-y-4">
          {transfers.map(transfer => (
            <Transfer key={transfer.id} transfer={transfer} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-background px-4 py-5 text-sm text-muted-foreground">
          Your submitted Polymarket funding transactions will appear here.
          Existing withdrawals are available in{" "}
          <Link href="/pools/vault" className="text-primary hover:underline">
            vault activity
          </Link>
          .
        </p>
      )}
    </section>
  );
}
