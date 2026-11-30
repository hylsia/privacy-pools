import type { Address, Hex, PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { PRIVACY_POOL_ABI } from "../../shared/privacy/abi";
import { isMainnetChainId } from "../../shared/privacy/mainnetTargets";
import { applicationDeploymentsForAsset } from "../../shared/privacy/applicationProfiles";
import type { PrivacyChainConfig } from "./config";

/** Runs again immediately before a server-signed mainnet publication, including legacy API/CLI calls. */
export async function requireDedicatedASPSigner(
  cfg: PrivacyChainConfig,
  client: PublicClient,
  signer: Address
): Promise<void> {
  if (!isMainnetChainId(cfg.chainId)) return;
  const [chainId, owner, postman] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: cfg.pool!,
      abi: PRIVACY_POOL_ABI,
      functionName: "owner",
    }),
    client.readContract({
      address: cfg.pool!,
      abi: PRIVACY_POOL_ABI,
      functionName: "aspPostman",
    }),
  ]);
  const record = applicationDeploymentsForAsset(cfg.assetId ?? "eth")[
    cfg.chainId
  ];
  const same = (a: string | undefined | null) =>
    a?.toLowerCase() === signer.toLowerCase();
  const relayer = cfg.relayerPrivateKey
    ? privateKeyToAccount(cfg.relayerPrivateKey as Hex).address
    : null;
  if (
    chainId !== cfg.chainId ||
    !same(postman) ||
    same(owner) ||
    same(record?.owner) ||
    same(record?.deployer) ||
    same(relayer)
  )
    throw new Error(
      "Mainnet ASP automation requires the authorized dedicated publisher, separate from owner, deployer and relayer."
    );
}
