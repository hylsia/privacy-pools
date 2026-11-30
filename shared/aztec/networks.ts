/** Official network pins, checked against https://docs.aztec.network/networks on 24 November 2026. */
export const AZTEC_NETWORKS = {
  mainnet: {
    id: "mainnet",
    label: "Aztec Alpha",
    l1ChainId: 1,
    rollupVersion: 2070860440,
    explorer: "https://aztecscan.xyz",
  },
  testnet: {
    id: "testnet",
    label: "Aztec Testnet",
    l1ChainId: 11155111,
    rollupVersion: 679261766,
    explorer: "https://testnet.aztecscan.xyz",
  },
} as const;
export type AztecNetworkId = keyof typeof AZTEC_NETWORKS;
export type AztecNetwork = (typeof AZTEC_NETWORKS)[AztecNetworkId];

/** L1 deployments from Aztec's network registry; USDC addresses from Circle's token registry. */
export const AZTEC_SETTLEMENT_NETWORKS = {
  mainnet: {
    rollup: "0xE37A2663Cc9c119BA41572C40fAb0bbb23a5402f",
    outbox: "0xFD2a12658A82d7156DA56c7A8d49A69fC966c8D1",
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  testnet: {
    rollup: "0x1f435a7F2dA358caF887A470FAeEE7d5D5f4eFBA",
    outbox: "0xA5A0f7a7BDAf280964a1922A68C83462E5F6E15b",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
  },
} as const;
