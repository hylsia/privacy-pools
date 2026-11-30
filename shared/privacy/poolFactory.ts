import { parseAbi, type Address, type Hex } from "viem";

export type PoolFactoryKind = "eth" | "erc20";
export const POOL_FACTORY_VERSION = "hylsia-pp-v2-factory-1";
export const POOL_FACTORY_ABI = parseAbi([
  "function FACTORY_VERSION() view returns (string)",
  "function WITHDRAW_VERIFIER() view returns (address)",
  "function COMMITMENT_VERIFIER() view returns (address)",
  "function WITHDRAW_VERIFIER_CODE_HASH() view returns (bytes32)",
  "function COMMITMENT_VERIFIER_CODE_HASH() view returns (bytes32)",
  "function RELEASE_ID() view returns (bytes32)",
  "function ARTIFACT_MANIFEST_SHA256() view returns (bytes32)",
  "function creatorOf(address pool) view returns (address)",
  "function createPool(address publisher, uint256 minimumDeposit) returns (address pool)",
  "function createPool(address asset, address publisher, uint256 minimumDeposit) returns (address pool)",
  "event PoolCreated(address indexed pool, address indexed creator, address indexed asset, address publisher, uint256 minimumDeposit, uint256 scope)",
]);

interface CodePin {
  address: Address;
  codeHash: Hex;
}

/** Maintainer-reviewed evidence for one exact factory build and ceremony release on one chain. */
export interface ReviewedFactoryRelease {
  chainId: number;
  kind: PoolFactoryKind;
  releaseId: Hex;
  artifactManifestSha256: Hex;
  factoryBuildId: string;
  withdrawVerifier: CodePin;
  commitmentVerifier: CodePin;
  poseidonT3: CodePin;
  poseidonT4: CodePin;
  ceremonyEvidence: string;
  auditEvidence: string;
  /** Add only after successful receipts and runtime/constructor reconciliation. */
  factories: readonly CodePin[];
}

/** No factory release has an independent ceremony and audit yet. User input cannot add approvals. */
export const REVIEWED_FACTORY_RELEASES: readonly ReviewedFactoryRelease[] =
  Object.freeze([]);
