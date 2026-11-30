import type { AztecNetwork } from "@shared/aztec/networks";
export {
  AZTEC_NETWORKS,
  type AztecNetworkId,
  type AztecNetwork,
} from "@shared/aztec/networks";
export const AZTEC_SDK_VERSION = "6.0.0";
export const AZTEC_APP_ID = "hylsia-private-fund";
const FIELD_MODULUS =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** Aztec accounts are field-sized addresses, not 20-byte EVM addresses. */
export function isAztecAccount(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^0x[\da-fA-F]{64}$/.test(value) &&
    BigInt(value) > 0n &&
    BigInt(value) < FIELD_MODULUS
  );
}

export function matchesAztecNetwork(
  chain: { chainId: bigint; version: bigint },
  network: AztecNetwork
): boolean {
  return (
    chain.chainId === BigInt(network.l1ChainId) &&
    chain.version === BigInt(network.rollupVersion)
  );
}

/** No token portal or exit relayer has been approved for this new route. Never fall back to a Hylsia pool. */
export const AZTEC_FUNDING_ROUTE = {
  enabled: false,
  asset: "USDC",
  reason:
    "Aztec funding is not activated yet. The USDC portal and withdrawal relayer must be configured and the complete Polymarket route validated before transfers are enabled.",
} as const;
