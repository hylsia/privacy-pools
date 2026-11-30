import {
  AZTEC_APP_ID,
  AZTEC_NETWORKS,
  isAztecAccount,
  matchesAztecNetwork,
  type AztecNetwork,
  type AztecNetworkId,
} from "./config";

export interface AztecAccount {
  address: string;
  alias: string;
}
export interface ConnectedAztecWallet {
  getChainInfo(): Promise<{ chainId: bigint; version: bigint }>;
  requestAccounts(origin: string): Promise<AztecAccount[]>;
}
export interface PendingAztecConnection {
  emojis: string;
  confirm(): Promise<ConnectedAztecWallet>;
  cancel(): void;
}
export interface AztecWalletProvider {
  id: string;
  name: string;
  establishSecureChannel(appId: string): Promise<PendingAztecConnection>;
  disconnect(): Promise<void>;
  onDisconnect(callback: () => void): () => void;
}
export interface AztecSdk {
  discover(
    network: AztecNetwork,
    onProvider: (provider: AztecWalletProvider) => void
  ): { cancel(): void; done: Promise<void> };
}
export type AztecWalletStatus =
  | "idle"
  | "loading"
  | "discovering"
  | "selecting"
  | "connecting"
  | "verifying"
  | "authorizing"
  | "connected"
  | "error";
export interface AztecWalletState {
  status: AztecWalletStatus;
  network: AztecNetworkId;
  providers: Array<{ id: string; name: string }>;
  providerName: string | null;
  emojis: string | null;
  accounts: AztecAccount[];
  account: string | null;
  error: string | null;
}
const initial = (network: AztecNetworkId): AztecWalletState => ({
  status: "idle",
  network,
  providers: [],
  providerName: null,
  emojis: null,
  accounts: [],
  account: null,
  error: null,
});
const CONNECTION_ERROR =
  "The Aztec wallet connection could not be completed. Check your wallet and try again.";
class ConnectionError extends Error {}

/** A page-scoped, memory-only session. Loading/discovery always require a user action. No EVM provider or vault access. */
export class AztecWalletSession {
  private state: AztecWalletState;
  private generation = 0;
  private listeners = new Set<() => void>();
  private providers = new Map<string, AztecWalletProvider>();
  private discovery: { cancel(): void } | null = null;
  private pending: PendingAztecConnection | null = null;
  private provider: AztecWalletProvider | null = null;
  private stopDisconnect: (() => void) | null = null;
  constructor(
    private loadSdk: () => Promise<AztecSdk>,
    private origin: string,
    network: AztecNetworkId = "mainnet"
  ) {
    this.state = initial(network);
  }
  getSnapshot = (): AztecWalletState => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<AztecWalletState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private release() {
    const discovery = this.discovery;
    this.discovery = null;
    const pending = this.pending;
    this.pending = null;
    const unsubscribe = this.stopDisconnect;
    this.stopDisconnect = null;
    const provider = this.provider;
    this.provider = null;
    this.providers.clear();
    for (const cleanup of [
      () => discovery?.cancel(),
      () => pending?.cancel(),
      () => unsubscribe?.(),
    ]) {
      try {
        cleanup();
      } catch {
        /* A closed extension must not prevent local session cleanup. */
      }
    }
    if (provider)
      void Promise.resolve()
        .then(() => provider.disconnect())
        .catch(() => {});
  }
  disconnect = () => {
    this.generation++;
    this.release();
    this.update(initial(this.state.network));
  };
  setNetwork = (network: AztecNetworkId) => {
    if (!Object.hasOwn(AZTEC_NETWORKS, network) || network === this.state.network) return;
    this.generation++;
    this.release();
    this.update(initial(network));
  };
  selectAccount = (address: string) => {
    if (
      this.state.status === "connected" &&
      this.state.accounts.some(account => account.address === address)
    )
      this.update({ account: address });
  };
  discover = async () => {
    this.disconnect();
    const generation = this.generation;
    this.update({ status: "loading" });
    try {
      const sdk = await this.loadSdk();
      if (generation !== this.generation) return;
      this.update({ status: "discovering" });
      const discovery = sdk.discover(
        AZTEC_NETWORKS[this.state.network],
        provider => {
          if (
            generation !== this.generation ||
            this.providers.has(provider.id) ||
            this.providers.size >= 20
          )
            return;
          if (
            typeof provider.id !== "string" ||
            !provider.id ||
            provider.id.length > 200 ||
            typeof provider.name !== "string" ||
            !provider.name ||
            provider.name.length > 120
          )
            return;
          this.providers.set(provider.id, provider);
          this.update({
            providers: [...this.providers.values()].map(({ id, name }) => ({
              id,
              name,
            })),
          });
        }
      );
      this.discovery = discovery;
      await discovery.done;
      if (generation === this.generation) {
        this.discovery = null;
        this.update({ status: "selecting" });
      }
    } catch {
      if (generation === this.generation) {
        this.release();
        this.update({ status: "error", error: CONNECTION_ERROR });
      }
    }
  };
  connect = async (id: string) => {
    if (!["discovering", "selecting"].includes(this.state.status)) return;
    const provider = this.providers.get(id);
    if (!provider) return;
    try {
      this.discovery?.cancel();
    } catch {
      /* A completed discovery may already be closed. */
    }
    this.discovery = null;
    const generation = ++this.generation;
    this.provider = provider;
    this.update({
      status: "connecting",
      providerName: provider.name,
      error: null,
    });
    try {
      const pending = await provider.establishSecureChannel(AZTEC_APP_ID);
      if (generation !== this.generation) {
        pending.cancel();
        return;
      }
      if (!pending.emojis || pending.emojis.length > 250) {
        pending.cancel();
        throw new ConnectionError(
          "The wallet did not provide a valid verification code."
        );
      }
      this.pending = pending;
      this.update({ status: "verifying", emojis: pending.emojis });
    } catch (error) {
      if (generation === this.generation) {
        this.release();
        this.update({
          status: "error",
          emojis: null,
          error:
            error instanceof ConnectionError ? error.message : CONNECTION_ERROR,
        });
      }
    }
  };
  confirm = async () => {
    if (this.state.status !== "verifying" || !this.pending || !this.provider)
      return;
    const generation = this.generation;
    const pending = this.pending;
    const provider = this.provider;
    this.update({ status: "authorizing", error: null });
    try {
      const wallet = await pending.confirm();
      if (generation !== this.generation) {
        void provider.disconnect().catch(() => {});
        return;
      }
      this.pending = null;
      this.stopDisconnect = provider.onDisconnect(() => {
        if (generation === this.generation) this.disconnect();
      });
      const chain = await wallet.getChainInfo();
      if (generation !== this.generation) return;
      if (!matchesAztecNetwork(chain, AZTEC_NETWORKS[this.state.network]))
        throw new ConnectionError(
          "The wallet network or rollup version does not match. Select the requested Aztec network and reconnect."
        );
      const shared = await wallet.requestAccounts(this.origin);
      if (generation !== this.generation) return;
      if (
        !Array.isArray(shared) ||
        shared.length > 20 ||
        shared.some(account => !isAztecAccount(account.address))
      )
        throw new ConnectionError(
          "The wallet returned an invalid Aztec account. An Ethereum address cannot be used as an Aztec account."
        );
      const accounts = [
        ...new Map(
          shared.map(account => [
            account.address.toLowerCase(),
            {
              address: account.address.toLowerCase(),
              alias:
                typeof account.alias === "string"
                  ? account.alias.slice(0, 80)
                  : "Aztec account",
            },
          ])
        ).values(),
      ];
      if (!accounts.length)
        throw new ConnectionError(
          "No Aztec account was shared. Approve account access in your wallet to connect."
        );
      this.update({
        status: "connected",
        emojis: null,
        accounts,
        account: accounts[0].address,
        error: null,
      });
    } catch (error) {
      if (generation === this.generation) {
        this.release();
        this.update({
          status: "error",
          emojis: null,
          accounts: [],
          account: null,
          error:
            error instanceof ConnectionError ? error.message : CONNECTION_ERROR,
        });
      }
    }
  };
}
