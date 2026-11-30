import { useEffect, useRef, useState } from "react";
import { Wallet, ChevronDown, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { useWalletSession } from "@/privacy/useWalletSession";
import { walletNetworkName, classifyWalletError } from "@/privacy/walletChain";
import { networkById } from "@shared/privacy/networks";
import type { EvmWalletId } from "@/privacy/walletSession";

const CONTROL =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60";
export default function WalletControl({
  disabled = false,
  targetChainId,
}: {
  disabled?: boolean;
  targetChainId?: number;
}) {
  const session = useWalletSession();
  const connected = session.status === "connected" && !!session.address;
  const waiting = ["connecting", "reconnecting"].includes(session.status);
  const [open, setOpen] = useState(false),
    [notice, setNotice] = useState(""),
    [working, setWorking] = useState(false),
    [copied, setCopied] = useState(false);
  const mounted = useRef(false),
    attempt = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      attempt.current++;
    };
  }, []);
  useEffect(() => {
    if (connected) {
      setNotice("");
      setCopied(false);
      setOpen(false);
    }
  }, [session.address, session.connector?.uid, session.chainId]);
  const run = async (work: () => Promise<unknown>) => {
    if (working || disabled) return;
    const id = ++attempt.current;
    setWorking(true);
    setNotice("");
    try {
      await work();
    } catch (error) {
      if (mounted.current && id === attempt.current)
        setNotice(
          classifyWalletError(error) === "request_pending"
            ? "A wallet request is already open. Finish or dismiss it in your wallet."
            : classifyWalletError(error) === "switch_rejected"
              ? "Wallet request cancelled."
              : "Wallet action was not completed. Open your extension and try again."
        );
    } finally {
      if (mounted.current) setWorking(false);
    }
  };
  const short = session.address
    ? session.address.slice(0, 6) + "…" + session.address.slice(-4)
    : "";
  const target = targetChainId ? networkById(targetChainId) : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled || waiting || working}
          aria-label={
            waiting
              ? "Checking wallet connection"
              : connected
                ? "Wallet " + short
                : "Connect wallet"
          }
          className={
            CONTROL +
            " w-10 min-[420px]:w-auto " +
            (connected || waiting
              ? "border-border/60 bg-background text-foreground"
              : "border-primary/30 bg-primary text-primary-foreground")
          }
        >
          {waiting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Wallet className="h-3.5 w-3.5" />
          )}
          <span className="hidden min-[420px]:inline">
            {waiting ? "Connecting…" : connected ? short : "Connect wallet"}
          </span>
          {connected && <ChevronDown className="hidden h-2.5 w-2.5 sm:block" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl p-4"
        aria-label={connected ? "Connected wallet" : "Choose wallet"}
      >
        <p className="text-sm font-semibold">
          {connected ? session.connector?.name : "Connect wallet"}
        </p>
        {connected ? (
          <>
            <p className="mt-2 break-all font-mono text-xs">
              {session.address}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {walletNetworkName(session.chainId) ?? "Unknown network"}
            </p>
            {target && session.chainId !== target.chainId && (
              <Button
                variant="outline"
                className="mt-3 w-full whitespace-normal"
                disabled={working || disabled}
                onClick={() =>
                  void run(() => session.switchNetwork(target.chainId))
                }
              >
                Switch to {target.name}
              </Button>
            )}
            <div className="mt-4 flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(session.address!);
                    setCopied(true);
                  })
                }
              >
                {copied ? "Copied" : "Copy address"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={working || disabled}
                onClick={() => void run(session.disconnect)}
              >
                Disconnect
              </Button>
            </div>
          </>
        ) : (
          <div className="mt-4 flex gap-2">
            {(["metaMask", "rabby"] as EvmWalletId[]).map(id => (
              <Button
                key={id}
                variant="outline"
                disabled={working || disabled}
                onClick={() => void run(() => session.connect(id))}
              >
                {id === "metaMask" ? "MetaMask" : "Rabby"}
              </Button>
            ))}
          </div>
        )}
        {notice && (
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            {notice}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
