/** Public, shared beta policy. It gates deposits only; it cannot enforce a contract TVL cap. */
import { erc20Abi, type Address, type PublicClient } from "viem";
import config from "../../config/flagship-beta.json";
import deployment from "../../contracts/deployments/erc20/1-usdc.json";
import { assetAddress, formatAssetAmount, parseAssetAmount } from "./assets";

import robinhoodConfig from "../../config/robinhood-usdg-beta.json";
import robinhoodDeployment from "../../contracts/deployments/erc20/4663-usdg.json";
import { POOL_ASSETS } from "./assets";
import { V2_ERC20_PROTOCOL } from "./protocols";

type PolicyConfig = typeof config;
function createBetaPolicy(config: PolicyConfig, record: typeof deployment) {
  const assetId = config.assetId;
  if (assetId !== "usdc" && assetId !== "usdg")
    throw new Error("Invalid beta token configuration");
  const asset = assetAddress(assetId, config.chainId);
  const units = (value: string): bigint => {
    const parsed = parseAssetAmount(value, assetId);
    if (parsed === null || parsed <= 0n)
      throw new Error("Invalid beta amount configuration");
    return parsed;
  };
  const policy = Object.freeze({
    chainId: config.chainId,
    pool: config.pool as Address,
    assetId,
    asset: asset!,
    maxDeposit: units(config.maxDeposit),
    maxPoolBalance: units(config.maxPoolBalance),
    depositAmounts: Object.freeze(config.depositAmounts.map(units)),
    allowCustomAmounts: config.allowCustomAmounts,
    refreshIntervalMs: config.refreshIntervalMs,
    comparisonMaxAgeMs: config.comparisonMaxAgeMs,
  });
  if (
    config.chainId !== record.chainId ||
    config.pool.toLowerCase() !== record.pool.toLowerCase() ||
    assetId !== record.assetId ||
    !asset ||
    asset.toLowerCase() !== record.asset.toLowerCase() ||
    typeof config.allowCustomAmounts !== "boolean" ||
    !policy.depositAmounts.length ||
    new Set(policy.depositAmounts).size !== policy.depositAmounts.length ||
    policy.depositAmounts.some(amount => amount > policy.maxDeposit) ||
    policy.maxDeposit > policy.maxPoolBalance ||
    !Number.isSafeInteger(config.refreshIntervalMs) ||
    config.refreshIntervalMs <= 0 ||
    !Number.isSafeInteger(config.comparisonMaxAgeMs) ||
    config.comparisonMaxAgeMs < config.refreshIntervalMs
  ) {
    throw new Error("Invalid beta deposit policy");
  }
  return policy;
}
export type BetaDepositPolicy = ReturnType<typeof createBetaPolicy>;
/** Kept as the Ethereum default for existing callers and the legacy input-less API. */
export const BETA_DEPOSIT_POLICY = createBetaPolicy(config, deployment);
export const ROBINHOOD_BETA_DEPOSIT_POLICY = createBetaPolicy(
  robinhoodConfig,
  robinhoodDeployment
);
export const BETA_DEPOSIT_POLICIES = Object.freeze([
  BETA_DEPOSIT_POLICY,
  ROBINHOOD_BETA_DEPOSIT_POLICY,
]);
export interface BetaPoolTarget {
  chainId: number;
  pool: string | null;
  assetId?: string;
  asset?: string;
  protocol?: string;
}

export function betaDepositPolicyFor(
  ref: BetaPoolTarget | null | undefined
): BetaDepositPolicy | null {
  if (
    !ref?.pool ||
    (ref.protocol !== undefined && ref.protocol !== V2_ERC20_PROTOCOL)
  )
    return null;
  const pool = ref.pool;
  return (
    BETA_DEPOSIT_POLICIES.find(
      policy =>
        ref.chainId === policy.chainId &&
        pool.toLowerCase() === policy.pool.toLowerCase() &&
        (ref.assetId === undefined || ref.assetId === policy.assetId) &&
        (ref.asset === undefined ||
          ref.asset.toLowerCase() === policy.asset.toLowerCase())
    ) ?? null
  );
}

export const BETA_CAPACITY_FULL = "kapasitas beta penuh";
export const betaAmountLabel = (
  amount: bigint,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
) =>
  `${formatAssetAmount(amount, policy.assetId)} ${POOL_ASSETS[policy.assetId].symbol}`;
export const betaAmountChoices = (
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
) =>
  policy.depositAmounts
    .map(amount => betaAmountLabel(amount, policy))
    .join(" / ");

/** Chain + address binding: never apply this policy to another asset/network's pool. */
export function usesBetaDepositLimits(
  ref: BetaPoolTarget | null | undefined
): boolean {
  return betaDepositPolicyFor(ref) !== null;
}

export function assertBetaDepositAmount(
  amount: bigint,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): void {
  if (amount <= 0n) throw new Error("Choose a valid beta deposit amount");
  if (amount > policy.maxDeposit)
    throw new Error(
      `Maximum beta deposit is ${betaAmountLabel(policy.maxDeposit, policy)}`
    );
  if (!policy.allowCustomAmounts && !policy.depositAmounts.includes(amount))
    throw new Error(`Choose ${betaAmountChoices(policy)}`);
}

export interface BetaDepositCapacity {
  chainId: number;
  pool: Address;
  asset: Address;
  blockNumber: string;
  balanceBaseUnits: string;
  remainingBaseUnits: string;
  maxAllowedDepositBaseUnits: string;
  maxDepositBaseUnits: string;
  maxPoolBalanceBaseUnits: string;
  depositAmountsBaseUnits: string[];
  availableAmountsBaseUnits: string[];
  full: boolean;
  soft: true;
}

export function betaDepositCapacity(
  balance: bigint,
  blockNumber: bigint,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): BetaDepositCapacity {
  if (balance < 0n || blockNumber < 0n)
    throw new Error("Invalid beta capacity snapshot");
  const remaining =
    balance >= policy.maxPoolBalance ? 0n : policy.maxPoolBalance - balance;
  const maximum = remaining < policy.maxDeposit ? remaining : policy.maxDeposit;
  const available = policy.depositAmounts.filter(amount => amount <= maximum);
  return {
    chainId: policy.chainId,
    pool: policy.pool,
    asset: policy.asset,
    blockNumber: blockNumber.toString(),
    balanceBaseUnits: balance.toString(),
    remainingBaseUnits: remaining.toString(),
    maxAllowedDepositBaseUnits: (policy.allowCustomAmounts
      ? maximum
      : available.reduce((max, amount) => (amount > max ? amount : max), 0n)
    ).toString(),
    maxDepositBaseUnits: policy.maxDeposit.toString(),
    maxPoolBalanceBaseUnits: policy.maxPoolBalance.toString(),
    depositAmountsBaseUnits: policy.depositAmounts.map(String),
    availableAmountsBaseUnits: available.map(String),
    full: remaining === 0n,
    soft: true,
  };
}

/** Never cache capacity for submission. Reads the canonical token balance at one fresh block. */
export async function readBetaDepositCapacity(
  client: PublicClient,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): Promise<BetaDepositCapacity> {
  const [chainId, blockNumber] = await Promise.all([
    client.getChainId(),
    client.getBlockNumber({ cacheTime: 0 }),
  ]);
  if (chainId !== policy.chainId)
    throw new Error("Beta capacity RPC is on the wrong network");
  const balance = await client.readContract({
    address: policy.asset,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [policy.pool],
    blockNumber,
  });
  return betaDepositCapacity(balance, blockNumber, policy);
}

/** Validate server responses against local config and recompute every derived field. */
export function checkedBetaCapacity(
  value: BetaDepositCapacity,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): BetaDepositCapacity {
  try {
    if (
      !/^\d+$/.test(value.balanceBaseUnits) ||
      !/^\d+$/.test(value.blockNumber)
    )
      throw new Error();
    const expected = betaDepositCapacity(
      BigInt(value.balanceBaseUnits),
      BigInt(value.blockNumber),
      policy
    );
    for (const key of Object.keys(expected) as (keyof BetaDepositCapacity)[]) {
      if (JSON.stringify(value[key]) !== JSON.stringify(expected[key]))
        throw new Error();
    }
    return expected;
  } catch {
    throw new Error(
      "Beta deposit capacity could not be verified. Refresh before depositing."
    );
  }
}

export function assertBetaDepositCapacity(
  amount: bigint,
  capacity: BetaDepositCapacity,
  policy: BetaDepositPolicy = BETA_DEPOSIT_POLICY
): void {
  assertBetaDepositAmount(amount, policy);
  const checked = checkedBetaCapacity(capacity, policy);
  if (checked.full) throw new Error(BETA_CAPACITY_FULL);
  if (amount > BigInt(checked.maxAllowedDepositBaseUnits))
    throw new Error(
      `Remaining beta capacity is ${betaAmountLabel(BigInt(checked.remainingBaseUnits), policy)}`
    );
}

/** Fixed public beta pools for every visitor; no request selects an amount, wallet or pool. */
export interface BetaCapacitiesAnswer {
  capacities: BetaDepositCapacity[];
  unavailable: { chainId: number; pool: Address; assetId: string }[];
}

export function selectBetaCapacity(
  answer: BetaCapacitiesAnswer | undefined,
  ref: BetaPoolTarget | null | undefined
): BetaDepositCapacity | undefined {
  const policy = betaDepositPolicyFor(ref);
  if (!policy || !answer) return undefined;
  if (
    answer.unavailable.some(
      item =>
        item.chainId === policy.chainId &&
        item.pool.toLowerCase() === policy.pool.toLowerCase()
    )
  )
    return undefined;
  const rows = answer.capacities.filter(
    item =>
      item.chainId === policy.chainId &&
      item.pool.toLowerCase() === policy.pool.toLowerCase()
  );
  if (rows.length !== 1) return undefined;
  return checkedBetaCapacity(rows[0], policy);
}
