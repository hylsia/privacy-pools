import type { CeremonyContribution } from "./release-policy";

export function assertOpenContributionChain(
  summary: { nPublic: number; contributions: CeremonyContribution[] },
  nPublic: number
) {
  if (
    summary.nPublic !== nPublic ||
    summary.contributions.some(item => item.type !== 0)
  )
    throw new Error(
      "Expected the selected circuit's unfinished phase-2 contribution chain; finalized beacon keys are not accepted"
    );
}

export function assertContributionExtension(
  before: readonly CeremonyContribution[],
  after: readonly CeremonyContribution[]
) {
  if (
    after.length !== before.length + 1 ||
    after.at(-1)?.type !== 0 ||
    before.some(
      (item, index) => JSON.stringify(item) !== JSON.stringify(after[index])
    ) ||
    after.some(item => !/^[0-9a-f]{128}$/.test(item.transcript)) ||
    new Set(after.map(item => item.transcript)).size !== after.length
  )
    throw new Error(
      "Response must extend the exact input chain by one ordinary phase-2 contribution"
    );
}

export function parseParticipantArgs(args: string[]) {
  const values: Record<string, string> = {};
  let reuse = false;
  const allowed = [
    "--action",
    "--ceremony",
    "--manifest-sha256",
    "--withdraw-zkey",
    "--withdraw-sha256",
    "--commitment-zkey",
    "--commitment-sha256",
    "--out",
    "--name",
    "--response",
  ];
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === "--reuse-verified-phase1") {
      if (reuse) throw new Error("Repeated phase-1 flag");
      reuse = true;
    } else {
      const value = args[++i];
      if (
        !allowed.includes(key) ||
        values[key] !== undefined ||
        !value ||
        value.startsWith("--")
      )
        throw new Error("Unknown, repeated or incomplete participant option");
      values[key] = value;
    }
  }
  for (const key of allowed.slice(0, 8))
    if (!values[key]) throw new Error("Missing participant option: " + key);
  if (!["verify", "contribute", "verify-response"].includes(values["--action"]))
    throw new Error("Unknown participant action");
  for (const key of [
    "--manifest-sha256",
    "--withdraw-sha256",
    "--commitment-sha256",
  ])
    if (!/^[0-9a-f]{64}$/.test(values[key]))
      throw new Error("An authenticated SHA-256 is required: " + key);
  if (values["--action"] === "contribute") {
    const name = values["--name"] ?? "";
    if (!/^[A-Za-z0-9][A-Za-z0-9 ._@-]{0,63}$/.test(name))
      throw new Error(
        "A public contributor name of 1–64 ASCII characters is required"
      );
  } else if (values["--name"])
    throw new Error("A contributor name is only accepted for a contribution");
  if ((values["--action"] === "verify-response") !== !!values["--response"])
    throw new Error("Only verify-response requires a response directory");
  return { values, reuse };
}
