import { getAddress, zeroAddress, type Address, type Hex } from "viem";
import { z } from "zod";
import { contentId } from "./release-policy";
import {
  REVIEWED_FACTORY_RELEASES,
  type PoolFactoryKind,
  type ReviewedFactoryRelease,
} from "../../../shared/privacy/poolFactory";

const address = z.string().transform((value, ctx): Address => {
  try {
    const result = getAddress(value);
    if (result !== zeroAddress) return result;
  } catch {}
  ctx.addIssue({
    code: "custom",
    message: "A nonzero Ethereum address is required",
  });
  return z.NEVER;
});
const digest = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .refine(value => /^0x[0-9a-fA-F]{64}$/.test(value) && BigInt(value) !== 0n)
  .transform(value => value.toLowerCase() as Hex);
const common = {
  chainId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  from: address,
  kind: z.enum(["eth", "erc20"]),
};
export const factoryRequestSchema = z.discriminatedUnion("operation", [
  z
    .object({
      ...common,
      operation: z.literal("deploy"),
      releaseId: digest,
      artifactManifestSha256: digest,
      withdrawVerifier: address,
      commitmentVerifier: address,
      poseidonT3: address,
      poseidonT4: address,
    })
    .strict(),
  z
    .object({
      ...common,
      operation: z.literal("create"),
      factory: address,
      publisher: address,
      minimumDeposit: z
        .string()
        .max(39)
        .regex(/^(0|[1-9][0-9]*)$/)
        .refine(
          value =>
            /^[0-9]{1,39}$/.test(value) && BigInt(value) <= (1n << 128n) - 1n
        ),
      asset: address.optional(),
    })
    .strict()
    .superRefine((request, ctx) => {
      if ((request.kind === "erc20") !== !!request.asset)
        ctx.addIssue({
          code: "custom",
          message: "Only ERC-20 pool creation requires an asset address",
        });
    }),
]);
export type FactoryRequest = z.infer<typeof factoryRequestSchema>;

/** Refuse public development bypasses and unreviewed releases before any RPC call. */
export function factoryRequestPolicy(
  request: FactoryRequest,
  rpc: string,
  localDev: boolean
): ReviewedFactoryRelease | undefined {
  const url = new URL(rpc);
  if (url.username || url.password || url.hash)
    throw new Error("RPC URL must not contain credentials or a fragment");
  if (localDev) {
    if (
      ![31337, 31338].includes(request.chainId) ||
      !["127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.protocol !== "http:"
    )
      throw new Error(
        "--local-dev requires an HTTP loopback RPC and chain 31337 or 31338"
      );
    return undefined;
  }
  const review = REVIEWED_FACTORY_RELEASES.find(
    entry =>
      entry.chainId === request.chainId &&
      entry.kind === request.kind &&
      (request.operation === "deploy"
        ? entry.releaseId === request.releaseId &&
          entry.artifactManifestSha256 === request.artifactManifestSha256 &&
          getAddress(entry.withdrawVerifier.address) ===
            request.withdrawVerifier &&
          getAddress(entry.commitmentVerifier.address) ===
            request.commitmentVerifier &&
          getAddress(entry.poseidonT3.address) === request.poseidonT3 &&
          getAddress(entry.poseidonT4.address) === request.poseidonT4
        : entry.factories.some(
            factory => getAddress(factory.address) === request.factory
          ))
  );
  if (!review?.auditEvidence || !review.ceremonyEvidence)
    throw new Error(
      "Factory deployment blocked: no exact independently reviewed factory release and ceremony. Single-operator authorizations do not enable this path."
    );
  if (url.protocol !== "https:")
    throw new Error("Reviewed public deployments require HTTPS RPC");
  return review;
}

export interface FactoryArtifact {
  abi: readonly unknown[];
  bytecode: {
    object: string;
    linkReferences: Record<
      string,
      Record<string, { start: number; length: number }[]>
    >;
  };
  deployedBytecode: {
    object: string;
    immutableReferences: unknown;
    linkReferences: unknown;
  };
}
export function factoryContractName(kind: PoolFactoryKind) {
  return kind === "eth"
    ? "PrivacyPoolV2ETHFactory"
    : "PrivacyPoolV2ERC20Factory";
}
export function factoryBuildId(artifact: FactoryArtifact) {
  return contentId({
    bytecode: artifact.bytecode,
    deployedBytecode: artifact.deployedBytecode,
  });
}
export function linkFactoryBytecode(
  artifact: FactoryArtifact,
  libraries: Record<"PoseidonT3" | "PoseidonT4", Address>
): Hex {
  let code = artifact.bytecode.object.replace(/^0x/, "");
  const seen = new Set<string>();
  for (const group of Object.values(artifact.bytecode.linkReferences)) {
    for (const [name, refs] of Object.entries(group)) {
      if (name !== "PoseidonT3" && name !== "PoseidonT4")
        throw new Error("Unexpected factory library: " + name);
      const bytes = libraries[name].slice(2).toLowerCase();
      for (const ref of refs) {
        if (
          ref.length !== 20 ||
          ref.start < 0 ||
          ref.start * 2 + 40 > code.length
        )
          throw new Error("Invalid factory library reference");
        code =
          code.slice(0, ref.start * 2) +
          bytes +
          code.slice((ref.start + 20) * 2);
      }
      seen.add(name);
    }
  }
  if (seen.size !== 2 || !/^[0-9a-fA-F]+$/.test(code))
    throw new Error("Incomplete factory library linking");
  return `0x${code}`;
}
