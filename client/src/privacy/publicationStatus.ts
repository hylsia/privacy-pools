import type { ASPScreening } from "@shared/privacy/api";
import {
  checkCurrentRoot,
  rootDueFor,
  verifySet,
} from "@shared/privacy/screening";
import type { PoolState } from "./PrivacyProvider";

/** Display only: reconcile a cached due snapshot with newer, fully verified local chain history.
 * No request, note lookup or change to withdrawal/proof authorization.
 */
export function publishedSnapshot(
  pool: Pick<
    PoolState,
    "status" | "inSync" | "historyVerified" | "aspRoot" | "events"
  >,
  screening: ASPScreening | null | undefined
) {
  if (
    pool.status !== "ready" ||
    !pool.inSync ||
    !pool.historyVerified ||
    !screening ||
    !/^[0-9]{1,80}$/.test(screening.snapshot.root)
  )
    return null;
  const root = BigInt(screening.snapshot.root);
  if (pool.aspRoot === 0n || pool.aspRoot !== root) return null;
  const snapshot = verifySet(root, screening.snapshot.cid, pool.events);
  const current = checkCurrentRoot({
    events: pool.events,
    currentRoot: pool.aspRoot,
  });
  if (
    !snapshot ||
    current?.source !== "event" ||
    current.check.status !== "verified" ||
    snapshot.recipe.version !== screening.policyVersion ||
    current.check.set.recipe.version !== snapshot.recipe.version
  )
    return null;
  return rootDueFor({
    currentRoot: pool.aspRoot,
    current: current.check,
    snapshot,
  })
    ? null
    : current.check.set;
}
