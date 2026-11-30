import { describe, expect, it, vi } from "vitest";
import { keccak256, toHex } from "viem";
import {
  ERC20_SOURCE_FILES,
  selectPublicationSources,
  standardLibraries,
  acceptSourcifyResponse,
} from "../../scripts/privacy/v2/erc20-source";
import type { PoolDeployment } from "../../shared/privacy/deploymentTypes";

describe("stablecoin source publication", () => {
  it("treats a documented unverified-contract 404 as a lookup result, while preserving submission/job errors", () => {
    const absent = {
      match: null,
      runtimeMatch: null,
      chainId: "1",
      address: "0x1111111111111111111111111111111111111111",
    };
    expect(acceptSourcifyResponse(404, absent, true)).toBe(absent);
    expect(() => acceptSourcifyResponse(404, absent)).toThrow("HTTP 404");
    expect(() =>
      acceptSourcifyResponse(404, { error: "not found" }, true)
    ).toThrow();
    expect(() => acceptSourcifyResponse(429, absent, true)).toThrow("HTTP 429");
    expect(acceptSourcifyResponse(202, { verificationId: "ticket" })).toEqual({
      verificationId: "ticket",
    });
  });
  const sources = Object.fromEntries(
    ERC20_SOURCE_FILES.map(file => [
      file,
      { keccak256: keccak256(toHex("// " + file)) },
    ])
  );
  it("includes only the five exact compiler-bound Solidity sources", () => {
    const result = selectPublicationSources({ sources }, file => "// " + file);
    expect(Object.keys(result)).toEqual([...ERC20_SOURCE_FILES]);
    expect(() =>
      selectPublicationSources({ sources }, () => "tampered source")
    ).toThrow("hash mismatch");
  });
  it("refuses environment files, symlink paths, and extra sources before reading them", () => {
    for (const file of [
      ".env",
      "../../.env",
      "src/secret.txt",
      "/tmp/private-key",
    ]) {
      const read = vi.fn();
      expect(() =>
        selectPublicationSources({ sources: { ...sources, [file]: {} } }, read)
      ).toThrow("exactly the five");
      expect(read).not.toHaveBeenCalled();
    }
    expect(() => selectPublicationSources({ sources: {} }, vi.fn())).toThrow();
  });
  it("uses exactly the Poseidon library addresses from the deployment", () => {
    const libraries = [
      {
        name: "PoseidonT3",
        address: "0x1111111111111111111111111111111111111111",
      },
      {
        name: "PoseidonT4",
        address: "0x2222222222222222222222222222222222222222",
      },
    ];
    const record = { libraries } as PoolDeployment;
    const flat = Object.fromEntries(
      libraries.map(lib => [
        `lib/poseidon-solidity/${lib.name}.sol:${lib.name}`,
        lib.address,
      ])
    );
    expect(standardLibraries(flat, record)).toEqual({
      "lib/poseidon-solidity/PoseidonT3.sol": {
        PoseidonT3: libraries[0].address,
      },
      "lib/poseidon-solidity/PoseidonT4.sol": {
        PoseidonT4: libraries[1].address,
      },
    });
    expect(() => standardLibraries({}, record)).toThrow("Both deployed");
    expect(() =>
      standardLibraries(
        { ...flat, "src/Other.sol:Other": libraries[0].address },
        record
      )
    ).toThrow("differs");
    expect(() =>
      standardLibraries(
        {
          ...flat,
          "lib/poseidon-solidity/PoseidonT3.sol:PoseidonT3":
            libraries[1].address,
        },
        record
      )
    ).toThrow("differs");
  });
});
