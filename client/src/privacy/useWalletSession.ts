import { useSyncExternalStore } from "react";
import { privacyWagmiConfig } from "./wagmi";
import { createWalletSession } from "./walletSession";

export const walletSession = createWalletSession(privacyWagmiConfig);
const empty = {
  ...privacyWagmiConfig.state,
  connections: new Map(),
  current: null,
  status: "disconnected" as const,
};
const subscribe = (notify: () => void) =>
  privacyWagmiConfig.subscribe(state => state, notify);
/** Isolated pages share the connection without mounting a pool vault or querying balances. */
export function useWalletSession() {
  const state = useSyncExternalStore(
    subscribe,
    () => privacyWagmiConfig.state,
    () => empty
  );
  const connection =
    state.status === "connected" && state.current
      ? state.connections.get(state.current)
      : undefined;
  return {
    ...walletSession,
    status: state.status,
    address: connection?.accounts[0],
    chainId: connection?.chainId,
    connector: connection?.connector,
  };
}
