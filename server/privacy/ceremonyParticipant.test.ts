import { describe, expect, it } from "vitest";
import {
  assertContributionExtension,
  assertOpenContributionChain,
  parseParticipantArgs,
} from "../../scripts/privacy/v2/ceremony-participant-policy";
import { assertPublicChallengePath } from "../../scripts/privacy/v2/ceremony-handoff-policy";

const contribution = (digit: string, name = "public-name") => ({
  type: 0,
  transcript: digit.repeat(128),
  name,
});
const options = [
  "--action",
  "verify",
  "--ceremony",
  "ceremonies/source",
  "--manifest-sha256",
  "a".repeat(64),
  "--withdraw-zkey",
  "withdraw.zkey",
  "--withdraw-sha256",
  "b".repeat(64),
  "--commitment-zkey",
  "commitment.zkey",
  "--commitment-sha256",
  "c".repeat(64),
  "--out",
  "ceremonies/new-verification",
];

describe("independent contribution tooling boundaries", () => {
  it("keeps environment files, later keys and arbitrary executables out of public handoffs", () => {
    for (const file of [
      "phase1.ptau",
      "sources/circuits/v2/withdraw.circom",
      "sources/node_modules/circomlib/circuits/poseidon.circom",
      "sources/node_modules/circomlib/circuits/README.md",
      "commitment/commitment_0000.zkey",
    ])
      expect(() => assertPublicChallengePath(file)).not.toThrow();
    for (const file of [
      ".env",
      "sources/.env",
      "sources/node_modules/circomlib/circuits/.env.circom",
      "../private-key",
      "/tmp/key",
      "sources/../../.env",
      "withdraw/withdraw_final.zkey",
      "operator/entropy.txt",
      "sources/postinstall.js",
      "sources/node_modules/../../.env",
    ])
      expect(() => assertPublicChallengePath(file)).toThrow();
  });
  it("accepts an unfinished input but refuses finalized beacon keys and a different signal layout", () => {
    expect(() =>
      assertOpenContributionChain({ nPublic: 6, contributions: [] }, 6)
    ).not.toThrow();
    expect(() =>
      assertOpenContributionChain(
        { nPublic: 6, contributions: [contribution("a")] },
        6
      )
    ).not.toThrow();
    expect(() =>
      assertOpenContributionChain({ nPublic: 4, contributions: [] }, 6)
    ).toThrow("selected circuit");
    expect(() =>
      assertOpenContributionChain(
        { nPublic: 6, contributions: [{ ...contribution("a"), type: 1 }] },
        6
      )
    ).toThrow("finalized");
  });
  it("requires an exact one-contribution extension and rejects rewritten, repeated or beacon transcripts", () => {
    const before = [contribution("a")];
    expect(() =>
      assertContributionExtension(before, [...before, contribution("b")])
    ).not.toThrow();
    for (const after of [
      before,
      [contribution("c"), contribution("b")],
      [...before, contribution("a")],
      [...before, contribution("b"), contribution("c")],
      [...before, { ...contribution("b"), type: 1 }],
      [...before, { ...contribution("b"), transcript: "invalid" }],
    ])
      expect(() => assertContributionExtension(before, after)).toThrow(
        "exact input chain"
      );
  });
  it("permits identical public names without pretending they establish independent people", () => {
    expect(() =>
      assertContributionExtension(
        [contribution("a", "same")],
        [contribution("a", "same"), contribution("b", "same")]
      )
    ).not.toThrow();
  });
  it("rejects entropy, signing keys, approval flags and repeated options", () => {
    for (const flag of [
      "--entropy",
      "--private-key",
      "--independent",
      "--production-ready",
      "--force",
    ])
      expect(() => parseParticipantArgs([...options, flag, "value"])).toThrow(
        "Unknown"
      );
    expect(() =>
      parseParticipantArgs([...options, "--out", "ceremonies/overwrite"])
    ).toThrow("repeated");
    expect(() =>
      parseParticipantArgs([
        ...options,
        "--reuse-verified-phase1",
        "--reuse-verified-phase1",
      ])
    ).toThrow("Repeated");
  });
  it("requires an authenticated digest and the appropriate public identity/response input", () => {
    expect(parseParticipantArgs(options).values["--action"]).toBe("verify");
    const missingDigest = [...options];
    missingDigest[5] = "wrong";
    expect(() => parseParticipantArgs(missingDigest)).toThrow("authenticated");
    const contribute = [...options];
    contribute[1] = "contribute";
    expect(() => parseParticipantArgs(contribute)).toThrow(
      "public contributor name"
    );
    expect(
      parseParticipantArgs([...contribute, "--name", "LOCAL-TOOLING-SMOKE"])
        .values["--name"]
    ).toBe("LOCAL-TOOLING-SMOKE");
    expect(() =>
      parseParticipantArgs([...contribute, "--name", "bad\nname"])
    ).toThrow("public contributor name");
    expect(() =>
      parseParticipantArgs([...options, "--name", "wrong-action"])
    ).toThrow("only accepted");
    const response = [...options];
    response[1] = "verify-response";
    expect(() => parseParticipantArgs(response)).toThrow(
      "requires a response directory"
    );
    expect(() =>
      parseParticipantArgs([...response, "--response", "ceremonies/returned"])
    ).not.toThrow();
  });
});
