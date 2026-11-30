import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ARTIFACT_CACHE_MAX_BYTES,
  ARTIFACT_CACHE_MAX_FILES,
  ARTIFACT_CACHE_NAME,
  createBrowserArtifactCache,
} from "../../client/src/privacy/artifactCache";

function storage() {
  const entries = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: string) => entries.get(key)?.clone()),
    put: vi.fn(async (key: string, response: Response) => {
      entries.set(key, response.clone());
    }),
    delete: vi.fn(async (key: string) => entries.delete(key)),
    keys: vi.fn(async () => [...entries.keys()]),
  };
  const open = vi.fn(async () => cache);
  vi.stubGlobal("caches", { open });
  return { entries, cache, open };
}
const response = (length = 1) =>
  new Response(new Uint8Array([1]), {
    headers: { "Content-Length": String(length) },
  });
afterEach(() => vi.unstubAllGlobals());

describe("bounded persistent public artifact storage", () => {
  it("uses only its own named cache and returns independently readable responses", async () => {
    const saved = storage();
    const cache = createBrowserArtifactCache();
    await cache.put("/artifact", response());
    expect(await (await cache.get("/artifact"))?.arrayBuffer()).toEqual(
      new Uint8Array([1]).buffer
    );
    expect(await (await cache.get("/artifact"))?.arrayBuffer()).toEqual(
      new Uint8Array([1]).buffer
    );
    expect(
      saved.open.mock.calls.every(([name]) => name === ARTIFACT_CACHE_NAME)
    ).toBe(true);
  });

  it("bounds bytes and entry count, trimming older files within its own cache", async () => {
    const saved = storage();
    const cache = createBrowserArtifactCache();
    await cache.put("/old", response(ARTIFACT_CACHE_MAX_BYTES - 1));
    await cache.put("/new", response(2));
    expect([...saved.entries.keys()]).toEqual(["/new"]);
    for (let i = 0; i < ARTIFACT_CACHE_MAX_FILES; i++)
      await cache.put(`/file-${i}`, response());
    expect(saved.entries.size).toBe(ARTIFACT_CACHE_MAX_FILES);
    expect(saved.entries.has("/new")).toBe(false);
    expect(saved.entries.has(`/file-${ARTIFACT_CACHE_MAX_FILES - 1}`)).toBe(
      true
    );
  });

  it("handles disabled storage and quota failures as cache misses", async () => {
    vi.stubGlobal("caches", undefined);
    const cache = createBrowserArtifactCache();
    await expect(cache.get("/file")).resolves.toBeUndefined();
    await expect(cache.put("/file", response())).resolves.toBeUndefined();
    const saved = storage();
    saved.cache.put.mockRejectedValue(new Error("QuotaExceededError"));
    await expect(cache.put("/file", response())).resolves.toBeUndefined();
    saved.open.mockRejectedValue(new Error("SecurityError"));
    await expect(cache.get("/file")).resolves.toBeUndefined();
    await expect(cache.delete("/file")).resolves.toBeUndefined();
  });
});
