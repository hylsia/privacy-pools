import features from "../../config/features.json";

/** Shared build/operator switch. Re-enabling requires an intentional config change and rebuild. */
export const PRIVATE_FUND_ENABLED = features.privateFund === true;
export const PRIVATE_FUND_DISABLED_MESSAGE = "Private Fund is temporarily disabled.";

export function requirePrivateFundEnabled(): void {
  if (!PRIVATE_FUND_ENABLED) throw new Error(PRIVATE_FUND_DISABLED_MESSAGE);
}
