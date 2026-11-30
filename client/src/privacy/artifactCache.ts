/** Best-effort persistent storage for public, hash-verified proving files only. */
export interface ArtifactCache {
  get(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
  delete(key: string): Promise<void>;
}

export const ARTIFACT_CACHE_NAME = "hylsia-proving-artifacts-v1";
export const ARTIFACT_CACHE_MAX_BYTES = 192 * 1024 * 1024;
export const ARTIFACT_CACHE_MAX_FILES = 24;

/** Cache Storage needs no service worker. Disabled storage and quota errors never block proving. */
export function createBrowserArtifactCache(): ArtifactCache {
  const open = async () => {
    try {
      return typeof globalThis.caches === "undefined"
        ? null
        : await globalThis.caches.open(ARTIFACT_CACHE_NAME);
    } catch {
      return null;
    }
  };
  // Serialize writes in this document so parallel wasm/zkey downloads trim a consistent cache.
  let writes: Promise<void> = Promise.resolve();
  return {
    async get(key) {
      try {
        return await (await open())?.match(key);
      } catch {
        return undefined;
      }
    },
    async put(key, response) {
      const write = writes.then(async () => {
        const cache = await open();
        if (!cache) return;
        try {
          // Remove the old entry first so insertion order represents a FIFO of successful writes.
          await cache.delete(key);
          await cache.put(key, response);
          const keys = await cache.keys();
          const sizes = await Promise.all(
            keys.map(async request => {
              const entry = await cache.match(request);
              const size = Number(entry?.headers.get("Content-Length"));
              return Number.isSafeInteger(size) && size > 0
                ? size
                : ARTIFACT_CACHE_MAX_BYTES + 1;
            })
          );
          let total = sizes.reduce((sum, size) => sum + size, 0);
          let count = keys.length;
          for (
            let i = 0;
            i < keys.length &&
            (total > ARTIFACT_CACHE_MAX_BYTES ||
              count > ARTIFACT_CACHE_MAX_FILES);
            i++
          ) {
            await cache.delete(keys[i]);
            total -= sizes[i];
            count--;
          }
        } catch {
          // A full disk, private browsing, or a tab racing us only makes the cache less useful.
        }
      });
      writes = write.catch(() => {});
      await writes;
    },
    async delete(key) {
      try {
        await (await open())?.delete(key);
      } catch {
        // The loader still refuses an invalid entry if it cannot be removed.
      }
    },
  };
}
