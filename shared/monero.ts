/** Native XMR is independent of EVM pools, stealth profiles and their backups. */
export const MONERO_PATH = "/pools/monero";
export const MONERO_DECIMALS = 12;
export const MONERO_ATOMIC_UNITS = 1_000_000_000_000n;
export const MONERO_UINT64_MAX = (1n << 64n) - 1n;
export type MoneroNetwork = "mainnet" | "stagenet" | "testnet";

export function parseXmr(value: string): bigint {
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,12})?$/.test(value))
    throw new Error("Enter an XMR amount with up to 12 decimal places");
  const [whole, fraction = ""] = value.split(".");
  const atomic =
    BigInt(whole) * MONERO_ATOMIC_UNITS + BigInt(fraction.padEnd(12, "0"));
  if (atomic <= 0n || atomic > MONERO_UINT64_MAX)
    throw new Error(
      "XMR amount must be positive and within the wallet's supported range"
    );
  return atomic;
}
export function formatXmr(value: string | bigint): string {
  const atomic = BigInt(value);
  if (atomic < 0n || atomic > MONERO_UINT64_MAX)
    throw new Error("Invalid XMR balance");
  const fraction = (atomic % MONERO_ATOMIC_UNITS)
    .toString()
    .padStart(12, "0")
    .replace(/0+$/, "");
  return `${atomic / MONERO_ATOMIC_UNITS}${fraction ? `.${fraction}` : ""}`;
}
/** Shape only: the wallet RPC validates checksum, curve keys and the selected network. */
export function moneroAddressShape(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{95}$/.test(value);
}
export interface MoneroReview {
  id: string;
  network: MoneroNetwork;
  walletAddress: string;
  address: string;
  amount: string;
  fee: string;
  txHash: string;
  createdAt: number;
  expiresAt: number;
  status: "review" | "unknown" | "submitted" | "confirmed";
}
export interface MoneroSnapshot {
  network: MoneroNetwork;
  walletAddress: string;
  walletHeight: number;
  daemonHeight: number;
  walletType: string;
  canSend: boolean;
  balance: string;
  unlockedBalance: string;
  blocksToUnlock: number;
  outbox: MoneroReview | null;
}
export interface MoneroTransfer {
  txHash: string;
  type: "in" | "out" | "pending" | "failed" | "pool";
  amount: string;
  fee: string;
  confirmations: number;
  timestamp: number;
}
