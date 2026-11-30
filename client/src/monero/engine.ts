import type { MoneroNetwork } from "@shared/monero";
export const MONERO_ENGINE_URL = "/monero/0.11.22/hylsia.worker.js";
export const MONERO_NETWORK_NUMBER = {
  mainnet: 0,
  testnet: 1,
  stagenet: 2,
} as const;
export interface MoneroEngine {
  call<T = any>(method: string, ...args: any[]): Promise<T>;
  progress?: (height: number, end: number, percent: number) => void;
  stop(): void;
}
/** Small adapter to the pinned SDK worker protocol. The SDK itself is never imported into the UI bundle. */
export class WorkerMoneroEngine implements MoneroEngine {
  private worker: Worker;
  private stopped = false;
  private id = crypto.randomUUID();
  private pending = new Map<
    string,
    { resolve: (value: any) => void; reject: (error: Error) => void }
  >();
  progress?: (height: number, end: number, percent: number) => void;
  constructor() {
    this.worker = new Worker(MONERO_ENGINE_URL);
    this.worker.onmessage = event => {
      const [id, callback, payload, ...rest] = event.data ?? [];
      if (id !== this.id) return;
      if (callback === "onSyncProgress_hylsia-progress") {
        this.progress?.(payload, rest[1], rest[2]);
        return;
      }
      const pending = this.pending.get(callback);
      if (!pending) return;
      this.pending.delete(callback);
      if (payload?.error)
        pending.reject(
          new Error(
            "Monero operation failed. Check the password, wallet, network and selected node"
          )
        );
      else pending.resolve(payload?.result);
    };
    this.worker.onerror = () => this.stop();
  }
  call<T = any>(method: string, ...args: any[]): Promise<T> {
    if (this.stopped)
      return Promise.reject(
        new Error("Monero browser engine stopped. Lock and reopen the wallet")
      );
    const callback = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(callback, { resolve, reject });
      try {
        this.worker.postMessage([this.id, method, callback, ...args]);
      } catch {
        this.pending.delete(callback);
        reject(new Error("Monero browser engine is unavailable"));
      }
    });
  }
  stop() {
    this.stopped = true;
    this.worker.terminate();
    for (const pending of this.pending.values())
      pending.reject(
        new Error("Monero wallet locked or browser engine stopped")
      );
    this.pending.clear();
  }
}
