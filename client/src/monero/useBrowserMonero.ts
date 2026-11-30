import { useEffect, useRef, useState } from "react";
import { BrowserMoneroWallet } from "./wallet";
import type { BrowserBackup } from "@shared/moneroBrowser";
export function useBrowserMonero() {
  const controller = useRef<BrowserMoneroWallet | null>(null);
  if (!controller.current) controller.current = new BrowserMoneroWallet();
  const wallet = controller.current;
  const [, render] = useState(0),
    [profiles, setProfiles] = useState<
      Pick<BrowserBackup, "id" | "network" | "createdAt">[]
    >([]);
  const [progress, setProgress] = useState<{
    height: number;
    end: number;
    percent: number;
  } | null>(null);
  const refreshProfiles = async () =>
    setProfiles(
      (await wallet.store.list()).map(({ id, network, createdAt }) => ({
        id,
        network,
        createdAt,
      }))
    );
  useEffect(() => {
    let mounted = true;
    wallet.onChange = () => {
      if (mounted) render(value => value + 1);
    };
    wallet.progress = (height, end, percent) => {
      if (mounted) setProgress({ height, end, percent });
    };
    void refreshProfiles().catch(() => undefined);
    let timer: ReturnType<typeof setTimeout>;
    const idle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => wallet.lock(), 5 * 60_000);
    };
    window.addEventListener("pointerdown", idle);
    window.addEventListener("keydown", idle);
    idle();
    return () => {
      mounted = false;
      wallet.onChange = undefined;
      wallet.progress = undefined;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", idle);
      window.removeEventListener("keydown", idle);
      wallet.lock();
    };
  }, [wallet]);
  return {
    wallet,
    view: wallet.view,
    profiles,
    refreshProfiles,
    progress,
    clearProgress: () => setProgress(null),
  };
}
