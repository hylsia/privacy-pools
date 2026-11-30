import {
  applicationProfileHref,
  applicationSelection,
  mainnetApplicationEnabled,
} from "@shared/privacy/applicationProfiles";

export const MAINNET_APPLICATION_ENABLED = mainnetApplicationEnabled(
  import.meta.env.VITE_PRIVACY_ENABLE_MAINNET_APP,
  import.meta.env.PROD
);
const selection = applicationSelection({
  search: typeof window !== "undefined" ? window.location.search : "",
  pathname: typeof window !== "undefined" ? window.location.pathname : "",
  mainnetEnabled: MAINNET_APPLICATION_ENABLED,
  configuredAsset: import.meta.env.VITE_PRIVACY_ASSET,
  configuredChainIds: import.meta.env.VITE_PRIVACY_CHAIN_IDS ?? import.meta.env.VITE_PRIVACY_CHAIN_ID,
});
export const APPLICATION_ASSET = selection.asset;
export const APPLICATION_PROFILE = selection.profile;
export const ASSET_REQUEST_HEADERS = APPLICATION_ASSET === "eth" ? {} : { "x-hylsia-asset": APPLICATION_ASSET };
export const profileHref = (href: string) =>
  applicationProfileHref(href, APPLICATION_PROFILE, APPLICATION_ASSET);
