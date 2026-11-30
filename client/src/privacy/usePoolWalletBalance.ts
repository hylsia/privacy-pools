import { useBalance, useReadContract } from "wagmi";
import { erc20Abi, zeroAddress, type Address } from "viem";
import { assetAddress } from "@shared/privacy/assets";
import { POOL_ASSET, POOL_ASSET_ID } from "./config";

/** Selected-asset balances and native gas balances stay distinct. No reads occur when disabled. */
export function usePoolWalletBalance(address: Address | undefined, chainId: number | undefined, enabled = true) {
  const erc20 = POOL_ASSET.kind === "erc20";
  const token = chainId === undefined ? undefined : assetAddress(POOL_ASSET_ID, chainId) ?? undefined;
  const gas = useBalance({ address, chainId, query: { enabled: enabled && !!address && chainId !== undefined } });
  const asset = useReadContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? zeroAddress], chainId,
    query: { enabled: enabled && erc20 && !!token && !!address && chainId !== undefined } });
  return { gasBalance: gas.data, assetBalance: erc20 ? asset.data === undefined ? undefined : { value: asset.data } : gas.data };
}
