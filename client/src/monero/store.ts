import { browserBackupSchema, type BrowserBackup } from "@shared/moneroBrowser";

export interface MoneroBrowserStore {
  list(): Promise<BrowserBackup[]>;
  read(id: string): Promise<BrowserBackup | null>;
  save(value: BrowserBackup, expectedRevision: number | null): Promise<void>;
}
/** Every update is an IndexedDB compare-and-swap transaction; callers additionally hold a Web Lock. */
export class IndexedMoneroStore implements MoneroBrowserStore {
  private database?: Promise<IDBDatabase>;
  private db() {
    return (this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("hylsia-monero-browser-v1", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("wallets", { keyPath: "id" });
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onblocked = () =>
        reject(
          new Error("Close other Hylsia tabs before updating Monero storage")
        );
      request.onerror = () =>
        reject(new Error("Monero browser storage is unavailable"));
    }));
  }
  async list(): Promise<BrowserBackup[]> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const request = db
        .transaction("wallets", "readonly")
        .objectStore("wallets")
        .getAll();
      request.onsuccess = () => {
        try {
          resolve(
            request.result.map(value => browserBackupSchema.parse(value))
          );
        } catch {
          reject(new Error("Invalid saved Monero wallet data"));
        }
      };
      request.onerror = () =>
        reject(new Error("Could not read saved Monero wallets"));
    });
  }
  async read(id: string): Promise<BrowserBackup | null> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const request = db
        .transaction("wallets", "readonly")
        .objectStore("wallets")
        .get(id);
      request.onsuccess = () => {
        try {
          resolve(
            request.result ? browserBackupSchema.parse(request.result) : null
          );
        } catch {
          reject(new Error("Invalid saved Monero wallet"));
        }
      };
      request.onerror = () =>
        reject(new Error("Could not read the saved Monero wallet"));
    });
  }
  async save(value: BrowserBackup, expectedRevision: number | null) {
    browserBackupSchema.parse(value);
    const db = await this.db();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("wallets", "readwrite", {
          durability: "strict",
        }),
        store = transaction.objectStore("wallets");
      const request = store.get(value.id);
      let conflict = false;
      request.onsuccess = () => {
        if ((request.result?.revision ?? null) !== expectedRevision) {
          conflict = true;
          transaction.abort();
          return;
        }
        store.put(value);
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () =>
        reject(
          new Error(
            conflict
              ? "This Monero wallet changed in another tab. Lock and reopen it"
              : "Could not save Monero wallet data. No new broadcast was authorized"
          )
        );
      transaction.onerror = () =>
        reject(
          new Error(
            "Monero storage failed. Retain your backup and saved transfer"
          )
        );
    });
  }
}
