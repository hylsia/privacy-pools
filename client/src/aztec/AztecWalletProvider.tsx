import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AztecWalletSession } from "./walletSession";

const Context = createContext<AztecWalletSession | null>(null);
export function AztecWalletProvider({ children }: { children: ReactNode }) {
  const [session] = useState(
    () =>
      new AztecWalletSession(
        async () => (await import("./sdk")).createAztecSdk(),
        typeof window === "undefined"
          ? "https://www.hylsiapools.tech"
          : window.location.origin
      )
  );
  useEffect(() => () => session.disconnect(), [session]);
  return <Context.Provider value={session}>{children}</Context.Provider>;
}
export function useAztecWallet() {
  const session = useContext(Context);
  if (!session)
    throw new Error("Aztec wallet is available only inside Private Fund");
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot
  );
  return { state, session };
}
