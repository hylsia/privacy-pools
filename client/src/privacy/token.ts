/** Finite, wallet-approved ERC-20 allowance for the selected, token-bound pool only. */
import { erc20Abi, type Hex, type PublicClient, type WalletClient } from "viem";
import { assetAddress } from "@shared/privacy/assets";
import { V2_ERC20_PROTOCOL } from "@shared/privacy/protocols";
import type { PoolRef } from "./config";

export async function approvePoolToken(options: {
  ref: PoolRef; wallet: WalletClient; client: PublicClient; amount: bigint;
  progress: (stage: "awaiting_approval" | "approval_pending", hash?: Hex) => void;
}) {
  const { ref, wallet, client, amount, progress } = options;
  if (ref.protocol !== V2_ERC20_PROTOCOL || !ref.assetId || !ref.asset || amount <= 0n || !wallet.account)
    throw new Error("Token pool configuration is incomplete");
  const expected = assetAddress(ref.assetId, ref.chainId);
  if (!expected || expected.toLowerCase() !== ref.asset.toLowerCase()) throw new Error("Token does not match the selected pool");
  if (await client.getChainId() !== ref.chainId || await wallet.getChainId() !== ref.chainId)
    throw new Error("Switch to the selected pool network before approving tokens");
  const allowance = () => client.readContract({ address: ref.asset!, abi: erc20Abi, functionName: "allowance", args: [wallet.account!.address, ref.pool] });
  if (await allowance() >= amount) return;
  progress("awaiting_approval");
  const hash = await wallet.writeContract({ address: ref.asset, abi: erc20Abi, functionName: "approve", args: [ref.pool, amount], account: wallet.account, chain: ref.network.chain });
  progress("approval_pending", hash);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || await allowance() < amount)
    throw new Error("Token spending approval was not confirmed; no pool deposit was sent");
}
