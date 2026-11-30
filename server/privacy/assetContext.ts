/** Request-local public asset selection. Never use a process-global mutable asset switch. */
import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler } from "express";
import { isPoolAssetId, type PoolAssetId } from "../../shared/privacy/assets";

const context = new AsyncLocalStorage<PoolAssetId>();
export const requestPoolAsset = (): PoolAssetId => context.getStore() ?? "eth";
export function withPoolAsset<T>(asset: PoolAssetId, operation: () => T): T { return context.run(asset, operation); }

export const poolAssetMiddleware: RequestHandler = (req, res, next) => {
  const value = req.headers["x-hylsia-asset"];
  if (value !== undefined && (typeof value !== "string" || !isPoolAssetId(value))) {
    res.status(400).json({ error: "Unsupported pool asset" });
    return;
  }
  // Different public asset profiles must not share CDN/API responses.
  res.vary("x-hylsia-asset");
  withPoolAsset((value as PoolAssetId | undefined) ?? "eth", next);
};

/** tRPC constructs its own Headers and would otherwise overwrite Express Vary. */
export const poolAssetResponseMeta = () => ({
  headers: new Headers({ Vary: "x-hylsia-asset", "Cache-Control": "no-store" }),
});
