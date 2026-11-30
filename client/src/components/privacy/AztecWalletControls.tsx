import { useState } from "react";
import { Wallet, ChevronDown, Lock } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAztecWallet } from "@/aztec/AztecWalletProvider";
import { AZTEC_NETWORKS, type AztecNetworkId } from "@/aztec/config";

export function AztecNetworkMenu() {
  const { state, session } = useAztecWallet();
  return (
    <label className="pf-network-control">
      <span>Network</span>
      <span className="pf-network-field">
        <select
          aria-label="Aztec network"
          value={state.network}
          onChange={event =>
            session.setNetwork(event.target.value as AztecNetworkId)
          }
          className="pf-network-select"
        >
          <option value="mainnet">Aztec Alpha · Mainnet</option>
          <option value="testnet">Aztec Testnet · Sepolia</option>
        </select>
        <ChevronDown className="h-3 w-3" aria-hidden />
      </span>
      {state.status === "connected" && (
        <span className="pf-network-hint">
          Switching disconnects this wallet.
        </span>
      )}
    </label>
  );
}

/** All controls use the same Private Fund-only session. No injected Ethereum provider is queried. */
export default function AztecWalletControls({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { state, session } = useAztecWallet();
  const [open, setOpen] = useState(false);
  const connected = state.status === "connected" && !!state.account;
  const active = [
    "loading",
    "discovering",
    "connecting",
    "verifying",
    "authorizing",
  ].includes(state.status);
  const show = () => {
    setOpen(true);
    if (
      !connected &&
      state.status !== "verifying" &&
      state.status !== "authorizing"
    )
      void session.discover();
  };
  return (
    <>
      <Button
        type="button"
        variant={compact || connected ? "outline" : "default"}
        className={`${
          compact
            ? "h-10 max-w-[140px] gap-1.5 rounded-xl px-3 text-sm sm:max-w-[210px] sm:gap-2"
            : "min-h-11 rounded-xl"
        } ${className}`}
        onClick={show}
        aria-label={connected ? "Manage Aztec wallet" : "Connect Aztec wallet"}
      >
        <Wallet className="h-4 w-4 shrink-0" aria-hidden />
        {compact ? (
          <>
            <span className="truncate sm:hidden">
              {connected ? "Aztec wallet" : "Connect Aztec"}
            </span>
            <span className="hidden truncate sm:inline">
              {connected
                ? `Aztec ${state.account!.slice(0, 6)}…${state.account!.slice(-4)}`
                : "Connect Aztec wallet"}
            </span>
          </>
        ) : (
          <span className="truncate">
            {connected
              ? `Aztec ${state.account!.slice(0, 6)}…${state.account!.slice(-4)}`
              : "Connect Aztec wallet"}
          </span>
        )}
      </Button>
      <Dialog
        open={open}
        onOpenChange={value => {
          setOpen(value);
          if (!value && state.status !== "connected") session.disconnect();
        }}
      >
        <DialogContent className="aztec-wallet-dialog max-h-[85dvh] overflow-y-auto rounded-2xl p-6 sm:p-7">
          <DialogHeader>
            <DialogTitle>
              {connected ? "Aztec wallet" : "Connect your Aztec wallet"}
            </DialogTitle>
            <DialogDescription>
              {AZTEC_NETWORKS[state.network].label}.{" "}
              {connected
                ? "Manage the account shared with Private Fund."
                : "Choose an Aztec wallet to connect your private account."}
            </DialogDescription>
          </DialogHeader>
          {state.error && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm leading-relaxed"
            >
              {state.error}
            </p>
          )}
          {connected ? (
            <div className="space-y-4">
              <p className="text-sm font-medium">{state.providerName}</p>
              <label
                className="block text-sm font-medium"
                htmlFor="aztec-account"
              >
                Aztec account
              </label>
              <select
                id="aztec-account"
                value={state.account!}
                onChange={event => session.selectAccount(event.target.value)}
                className="aztec-account-select h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                {state.accounts.map((account, index) => (
                  <option key={account.address} value={account.address}>
                    {account.alias || `Account ${index + 1}`} ·{" "}
                    {account.address.slice(0, 8)}…{account.address.slice(-6)}
                  </option>
                ))}
              </select>
              <p className="break-all rounded-xl bg-background p-4 font-mono text-sm leading-relaxed">
                {state.account}
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full rounded-xl"
                onClick={() => {
                  session.disconnect();
                  setOpen(false);
                }}
              >
                Disconnect Aztec wallet
              </Button>
            </div>
          ) : state.status === "verifying" ? (
            <div className="space-y-5">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Check that these nine emojis match the verification shown by
                your selected wallet, then approve the connection.
              </p>
              <div
                className="aztec-emoji-grid"
                aria-label="Wallet verification emojis"
              >
                {Array.from(
                  new Intl.Segmenter("en", { granularity: "grapheme" }).segment(
                    state.emojis ?? ""
                  ),
                  part => part.segment
                ).map((emoji, index) => (
                  <span key={index}>{emoji}</span>
                ))}
              </div>
              <Button
                type="button"
                className="w-full rounded-xl"
                onClick={() => void session.confirm()}
              >
                Emojis match · Continue
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full rounded-xl"
                onClick={session.disconnect}
              >
                Cancel connection
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <p
                className="text-sm leading-relaxed text-muted-foreground"
                role="status"
              >
                {state.status === "loading"
                  ? "Loading the Aztec wallet connector…"
                  : state.status === "connecting"
                    ? "Establishing an encrypted wallet connection…"
                    : state.status === "authorizing"
                      ? "Approve account access in your wallet…"
                      : state.status === "discovering"
                        ? "Open your Aztec wallet extension and approve discovery for this site. Available wallets will appear below."
                        : state.providers.length
                          ? "Choose the wallet you approved for this site."
                          : "No compatible Aztec wallet was shared. Unlock your wallet extension, approve this site and search again."}
              </p>
              {state.providers.map(provider => (
                <Button
                  type="button"
                  key={provider.id}
                  variant="outline"
                  className="aztec-provider-choice min-h-12 w-full justify-start rounded-xl"
                  disabled={
                    !["discovering", "selecting"].includes(state.status)
                  }
                  onClick={() => void session.connect(provider.id)}
                >
                  <Wallet className="h-4 w-4" aria-hidden />
                  {provider.name}
                </Button>
              ))}
              {!active && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-xl"
                  onClick={() => void session.discover()}
                >
                  Search for Aztec wallets
                </Button>
              )}
              {active && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-xl"
                  onClick={session.disconnect}
                >
                  Cancel
                </Button>
              )}
              <a
                href="https://docs.aztec.network/participate/basics/wallets"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
              >
                Aztec wallet guide
              </a>
            </div>
          )}
          <p className="aztec-wallet-permission-note">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Only approved account addresses are shared. No transfer or signing
            permission is requested.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
