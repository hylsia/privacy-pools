import { POOL_ASSET_ID } from "@/privacy/config";
import { useEffect, useRef, useState } from "react";
import { useWalletSession } from "@/privacy/useWalletSession";
import { classifyWalletError } from "@/privacy/walletChain";
import { isAddress } from "viem";
import { Button } from "@/components/ui/button";
import {
  applicationDeploymentsForAsset,
  isAuthorizedApplicationRelease,
} from "@shared/privacy/applicationProfiles";
import { workerIsHealthy } from "@shared/privacy/aspAutomation";
import { eligibilityProgress } from "@/privacy/eligibilityProgress";
import { publishedSnapshot } from "@/privacy/publicationStatus";
import { usePrivacy } from "@/privacy/PrivacyProvider";
import { useASPStatusOf, useScreeningReader } from "./Screening";

/** Everyone can review publication; only the live publisher account can submit the root update. */
export default function WalletPublisher() {
  const { activePool, pool, notes, vault, busy, publishEligibilityRoot } =
    usePrivacy();
  const wallet = useWalletSession();
  const { address } = wallet;
  const { screening } = useASPStatusOf(activePool);
  const readScreening = useScreeningReader();
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const inFlight = useRef(false),
    mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const act = async (work: () => Promise<void>) => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setWorking(true);
    setMessage("");
    try {
      await work();
    } catch (error) {
      if (mounted.current)
        setMessage(
          classifyWalletError(error) === "switch_rejected"
            ? "Wallet request cancelled. You can try again."
            : "Wallet action was not completed. Select the publisher account in your extension, check its network and pending transactions, then try again."
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setWorking(false);
    }
  };
  const release = activePool
    ? applicationDeploymentsForAsset(POOL_ASSET_ID)[activePool.chainId]
    : null;
  if (
    !activePool ||
    !release ||
    !isAuthorizedApplicationRelease(release) ||
    activePool.pool.toLowerCase() !== release.pool.toLowerCase()
  )
    return null;
  const publisher =
    typeof screening?.publisher === "string" && isAddress(screening.publisher)
      ? screening.publisher
      : null;
  const isPublisher =
    !!publisher && address?.toLowerCase() === publisher.toLowerCase();
  const published = publishedSnapshot(pool, screening);
  const publicationReady =
    screening?.rootDue === true &&
    screening.walletPublishable === true &&
    !published;
  const automation = screening?.automation;
  const worker = automation?.state === "verified" ? automation.worker : null;
  const automatic = !!worker && workerIsHealthy(worker);
  const own =
    vault.status === "unlocked"
      ? notes.list.filter(note => !note.spent && note.value > 0n)
      : [];
  const waiting = screening?.snapshot.waiting ?? 0;
  const members = screening?.snapshot.memberCount ?? 0;
  let publication = "Checking publication status…";
  if (screening) {
    if (!screening.walletPublishable)
      publication =
        "Publication is paused while the screening policy is checked.";
    else if (published)
      publication =
        "The eligibility update is confirmed on-chain. Review your notes below for withdrawal readiness.";
    else if (automatic)
      publication = `Automatic publisher active · checking every ${worker!.intervalSeconds} seconds. Publication follows confirmation and screening requirements.`;
    else if (worker?.outcome === "unfunded")
      publication =
        "Automatic publication is paused: the publisher needs ETH for gas.";
    else if (automation)
      publication =
        "Automatic publisher needs operator attention. Publication may be delayed.";
    else if (publicationReady)
      publication =
        "Screening is complete. A new eligibility root needs the publisher wallet's approval before these deposits can be withdrawn privately.";
    else if (waiting > 0)
      publication =
        "Deposits are still being screened. Publication follows after they become eligible.";
    else publication = "No eligibility root update is due.";
  }
  return (
    <section
      id="asp-publisher"
      className="rounded-xl border border-border/70 bg-card p-4 sm:p-6"
      aria-label="Withdrawal readiness"
    >
      <h2 className="text-sm font-semibold">Withdrawal readiness</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Everyone can use this pool. Your deposit joins an eligibility set before
        a private withdrawal; you do not need to publish it yourself.
      </p>
      <ol
        aria-label="Deposit to withdrawal steps"
        className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {["Confirmations", "Screening", "Publication", "Ready to withdraw"].map(
          (step, index) => (
            <li
              key={step}
              className="flex items-center gap-2 rounded-lg border border-border/60 p-3 text-xs"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                {index + 1}
              </span>
              {step}
            </li>
          )
        )}
      </ol>
      <p className="mt-4 text-sm" role="status">
        {publication}
      </p>
      {screening && (
        <p className="mt-2 text-xs text-muted-foreground">
          {members} eligible deposit{members === 1 ? "" : "s"} · {waiting} still
          screening
          {typeof (published?.memberCount ?? screening.current?.memberCount) ===
            "number" && (
            <>
              {" "}
              · {published?.memberCount ?? screening.current?.memberCount} in
              the published set
            </>
          )}
          {!published &&
            typeof screening.next?.joins === "number" &&
            screening.next.joins > 0 && (
              <> · {screening.next.joins} awaiting publication</>
            )}
          {" · Snapshot block "}
          {screening.snapshot.asOfBlock}
        </p>
      )}
      {own.length > 0 && (
        <div className="mt-4 border-t border-border/60 pt-4">
          <h3 className="text-xs font-semibold">Your notes</h3>
          <ul className="mt-3 space-y-3">
            {own.map(note => {
              const deposit = pool.events.find(
                event => event.kind === "deposit" && event.label === note.label
              );
              const confirmations =
                deposit && pool.lastBlock >= deposit.blockNumber
                  ? pool.lastBlock - deposit.blockNumber + 1n
                  : 0n;
              const confirmed =
                confirmations >=
                BigInt(
                  screening?.confirmations ??
                    activePool.network.aspConfirmations
                );
              const progress = eligibilityProgress(
                readScreening(activePool, pool, note.label),
                confirmed,
                pool.status === "ready" && pool.inSync && pool.historyVerified
              );
              return (
                <li
                  key={`${note.depositIndex}.${note.hop}`}
                  className="rounded-lg border border-border/60 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Note #{note.depositIndex}.{note.hop}
                    </span>
                    <span>{progress.label}</span>
                  </div>
                  {progress.step !== null && (
                    <progress
                      className="mt-2 h-1.5 w-full accent-primary"
                      max={3}
                      value={progress.step}
                      aria-label={`Note ${note.depositIndex}.${note.hop}: ${progress.label}`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Readiness is verified on this device. A valid note, proof, recipient
            and gas or a working relayer are still required. Amounts and timing
            can affect privacy.
          </p>
        </div>
      )}
      {vault.status !== "unlocked" && (
        <p className="mt-3 text-xs text-muted-foreground">
          Unlock your vault to see progress for your own notes.
        </p>
      )}
      {(isPublisher || publicationReady) && (
        <div
          className="mt-4 space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-4"
          aria-label="Eligibility publication action"
        >
          <h3 className="text-sm font-semibold">
            Publish the eligibility update
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            The publisher confirms this transaction on {activePool.network.name}{" "}
            and pays ETH gas. This updates the pool's eligibility set; it does
            not withdraw your tokens.
          </p>
          <div className="space-y-1 text-xs">
            <p className="font-medium">Required publisher account</p>
            <p className="break-all font-mono">{publisher}</p>
            {address && (
              <p className="break-all text-muted-foreground">
                Connected account: <span className="font-mono">{address}</span>
              </p>
            )}
          </div>
          {!isPublisher && (
            <p className="text-xs leading-relaxed">
              Choose the publisher account in your wallet to enable publication.
              Your unlocked vault stays open when you change wallet accounts.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!isPublisher &&
              (address ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || working}
                  onClick={() =>
                    void act(async () => {
                      await wallet.chooseAccount();
                      if (
                        mounted.current &&
                        wallet.snapshot().address?.toLowerCase() !==
                          publisher?.toLowerCase()
                      )
                        setMessage(
                          "Select the required publisher account shown above in your wallet."
                        );
                    })
                  }
                >
                  {working ? "Checking wallet…" : "Choose publisher account"}
                </Button>
              ) : (
                (["metaMask", "rabby"] as const).map(id => (
                  <Button
                    key={id}
                    variant="outline"
                    size="sm"
                    disabled={busy || working}
                    onClick={() =>
                      void act(async () => {
                        await wallet.connect(id);
                      })
                    }
                  >
                    Connect {id === "metaMask" ? "MetaMask" : "Rabby"}
                  </Button>
                ))
              ))}
            <Button
              variant="outline"
              size="sm"
              disabled={busy || working}
              onClick={() =>
                void act(async () => {
                  if (!publisher) return;
                  await navigator.clipboard.writeText(publisher);
                  if (mounted.current) setMessage("Publisher address copied.");
                })
              }
            >
              Copy publisher address
            </Button>
            <Button
              size="sm"
              disabled={
                busy ||
                working ||
                !isPublisher ||
                !publicationReady ||
                automatic
              }
              onClick={() =>
                void act(async () => {
                  const hash = await publishEligibilityRoot();
                  if (mounted.current)
                    setMessage(
                      hash
                        ? "Eligibility root confirmed on " +
                            activePool.network.name +
                            ". Sync your notes to review withdrawal readiness."
                        : "The root is already current or has no eligible deposits."
                    );
                })
              }
            >
              {busy
                ? "Waiting for the current transaction…"
                : "Publish eligibility root"}
            </Button>
          </div>
          {!isPublisher && (
            <p className="text-xs text-muted-foreground">
              Only the required publisher account can approve this update. No
              transaction is sent by choosing an account.
            </p>
          )}
          {automatic && (
            <p className="text-xs text-muted-foreground">
              The automatic publisher is active. Manual publication is disabled
              while it is healthy.
            </p>
          )}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">
              Review public root data
            </summary>
            <dl className="mt-2 space-y-2 break-all font-mono">
              <div>
                <dt>Pool</dt>
                <dd>{activePool.pool}</dd>
              </div>
              <div>
                <dt>Current root</dt>
                <dd>
                  {published
                    ? pool.aspRoot.toString()
                    : (screening?.current?.root ?? "Not published")}
                </dd>
              </div>
              <div>
                <dt>Proposed root</dt>
                <dd>{screening?.snapshot.root}</dd>
              </div>
              <div>
                <dt>Screening record</dt>
                <dd>{screening?.snapshot.cid}</dd>
              </div>
            </dl>
          </details>
        </div>
      )}
      {message && (
        <p role="status" className="mt-3 text-xs">
          {message}
        </p>
      )}
    </section>
  );
}
