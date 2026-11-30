import { describe, expect, it, vi, afterEach } from "vitest";
import { getAddress } from "viem";
import { REVIEWED_FACTORY_RELEASES } from "../../shared/privacy/poolFactory";
import {
  factoryRequestSchema,
  factoryRequestPolicy,
  linkFactoryBytecode,
  factoryBuildId,
  type FactoryArtifact,
} from "../../scripts/privacy/v2/factory-policy";
import { prepareFactoryTransaction } from "../../scripts/privacy/v2/prepare-factory";

const account = getAddress("0x1111111111111111111111111111111111111111");
const publisher = getAddress("0x2222222222222222222222222222222222222222");
const factory = getAddress("0x3333333333333333333333333333333333333333");
const request = {
  operation: "create",
  chainId: 31337,
  kind: "eth",
  from: account,
  factory,
  publisher,
  minimumDeposit: "0",
};
afterEach(() => vi.unstubAllGlobals());

describe("permissionless pool deployment boundaries", () => {
  it("allows development preparation only on literal loopback local chains", () => {
    const parsed = factoryRequestSchema.parse(request);
    expect(
      factoryRequestPolicy(parsed, "http://127.0.0.1:8545", true)
    ).toBeUndefined();
    expect(
      factoryRequestPolicy(parsed, "http://[::1]:8545", true)
    ).toBeUndefined();
    for (const rpc of [
      "https://rpc.example.com",
      "http://127.0.0.1.example.com",
      "http://localhost:8545",
      "file:///tmp/rpc",
      "http://user:password@127.0.0.1:8545",
      "http://127.0.0.1:8545#fragment",
    ])
      expect(() => factoryRequestPolicy(parsed, rpc, true)).toThrow();
    for (const chainId of [1, 4663, 46630, 11155111])
      expect(() =>
        factoryRequestPolicy(
          factoryRequestSchema.parse({ ...request, chainId }),
          "http://127.0.0.1:8545",
          true
        )
      ).toThrow("loopback");
  });

  it("refuses unreviewed public releases before RPC, compilation, or signing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(REVIEWED_FACTORY_RELEASES).toEqual([]);
    await expect(
      prepareFactoryTransaction(
        { ...request, chainId: 1 },
        "https://rpc.example.com"
      )
    ).rejects.toThrow("no exact independently reviewed");
    await expect(
      prepareFactoryTransaction(
        {
          operation: "deploy",
          chainId: 1,
          kind: "eth",
          from: account,
          releaseId: "0x" + "1".repeat(64),
          artifactManifestSha256: "0x" + "2".repeat(64),
          withdrawVerifier: publisher,
          commitmentVerifier: factory,
          poseidonT3: account,
          poseidonT4: publisher,
        },
        "https://rpc.example.com"
      )
    ).rejects.toThrow("Single-operator authorizations do not enable");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects secrets, arbitrary transaction data, and caller-supplied approval switches", () => {
    for (const field of [
      "privateKey",
      "seed",
      "note",
      "entropy",
      "data",
      "value",
      "owner",
      "independentlyReviewed",
      "operatorAuthorized",
    ])
      expect(() =>
        factoryRequestSchema.parse({ ...request, [field]: "unexpected" })
      ).toThrow();
  });

  it("requires valid nonzero roles, a bounded integer minimum, and the right asset layout", () => {
    for (const patch of [
      { from: "0x" + "0".repeat(40) },
      { publisher: "0x" + "0".repeat(40) },
      { factory: "not-an-address" },
      { chainId: 1.5 },
      { minimumDeposit: "-1" },
      { minimumDeposit: "1.0" },
      { minimumDeposit: "01" },
      { minimumDeposit: (1n << 128n).toString() },
      { asset: publisher },
      { kind: "erc20" },
    ])
      expect(
        factoryRequestSchema.safeParse({ ...request, ...patch }).success
      ).toBe(false);
    expect(
      factoryRequestSchema.parse({
        ...request,
        minimumDeposit: ((1n << 128n) - 1n).toString(),
      })
    ).toMatchObject({ minimumDeposit: ((1n << 128n) - 1n).toString() });
    expect(
      factoryRequestSchema.parse({
        ...request,
        kind: "erc20",
        asset: publisher,
      })
    ).toMatchObject({ asset: publisher });
  });

  it("does not accept unidentified release digests", () => {
    const deploy = {
      operation: "deploy",
      chainId: 31337,
      kind: "eth",
      from: account,
      releaseId: "0x" + "1".repeat(64),
      artifactManifestSha256: "0x" + "2".repeat(64),
      withdrawVerifier: account,
      commitmentVerifier: publisher,
      poseidonT3: account,
      poseidonT4: publisher,
    };
    for (const bad of ["", "0x" + "0".repeat(64), "0x1234", "g".repeat(64)]) {
      expect(
        factoryRequestSchema.safeParse({ ...deploy, releaseId: bad }).success
      ).toBe(false);
      expect(
        factoryRequestSchema.safeParse({
          ...deploy,
          artifactManifestSha256: bad,
        }).success
      ).toBe(false);
    }
  });
});

describe("factory build and library binding", () => {
  const artifact: FactoryArtifact = {
    abi: [],
    bytecode: {
      object: "0x6000" + "_".repeat(80) + "00",
      linkReferences: {
        "Poseidon.sol": {
          PoseidonT3: [{ start: 2, length: 20 }],
          PoseidonT4: [{ start: 22, length: 20 }],
        },
      },
    },
    deployedBytecode: {
      object: "0x1234",
      linkReferences: {},
      immutableReferences: {},
    },
  };
  it("links both exact library slots and rejects missing or unexpected dependencies", () => {
    expect(
      linkFactoryBytecode(artifact, {
        PoseidonT3: account,
        PoseidonT4: publisher,
      })
    ).toBe("0x6000" + account.slice(2) + publisher.slice(2) + "00");
    for (const linkReferences of [
      {},
      { lib: { UnknownLibrary: [{ start: 2, length: 20 }] } },
      { lib: { PoseidonT3: [{ start: 200, length: 20 }] } },
      { lib: { PoseidonT3: [{ start: 2, length: 19 }] } },
    ])
      expect(() =>
        linkFactoryBytecode(
          { ...artifact, bytecode: { ...artifact.bytecode, linkReferences } },
          { PoseidonT3: account, PoseidonT4: publisher }
        )
      ).toThrow();
  });
  it("binds the review identifier to constructor and runtime bytecode", () => {
    expect(factoryBuildId(artifact)).not.toBe(
      factoryBuildId({
        ...artifact,
        bytecode: { ...artifact.bytecode, object: "0x00" },
      })
    );
    expect(factoryBuildId(artifact)).not.toBe(
      factoryBuildId({
        ...artifact,
        deployedBytecode: { ...artifact.deployedBytecode, object: "0x00" },
      })
    );
  });
});
