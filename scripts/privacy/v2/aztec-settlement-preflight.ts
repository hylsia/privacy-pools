/** Read-only operator check. No dotenv, signer, contract deployment, bridge request, or broadcast. */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  aztecClaimSchema,
  settlementAddress,
} from "../../../shared/aztec/settlement";
import {
  getAztecSettlementReadiness,
  prepareConfiguredAztecClaim,
} from "../../../server/aztec/settlement";

export async function main(args = process.argv.slice(2)) {
  let claimFile: string | undefined;
  let gasPayer: string | undefined;
  let output: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    const value = args[++i];
    if (!value || value.startsWith("--"))
      throw new Error("Each option needs a value");
    if (name === "--claim" && !claimFile) claimFile = value;
    else if (name === "--gas-payer" && !gasPayer) gasPayer = value;
    else if (name === "--output" && !output) output = value;
    else
      throw new Error(
        "Supported options: --claim <public-claim.json> --gas-payer <public-address> --output <new-file.json>"
      );
  }
  if (!!claimFile !== !!gasPayer)
    throw new Error("Use --claim and --gas-payer together");
  const readiness = await getAztecSettlementReadiness();
  let claim;
  if (claimFile && gasPayer) {
    const raw = readFileSync(claimFile, "utf8");
    if (Buffer.byteLength(raw) > 32_768)
      throw new Error("Claim file is too large");
    claim = await prepareConfiguredAztecClaim(
      aztecClaimSchema.parse(JSON.parse(raw)),
      settlementAddress.parse(gasPayer)
    );
  }
  const result = {
    version: 1,
    scope: "Aztec v6 Ethereum settlement only",
    broadcast: false,
    transfersEnabled: false,
    readiness,
    ...(claim ? { claim } : {}),
  };
  const json = JSON.stringify(result, null, 2) + "\n";
  if (output) writeFileSync(output, json, { flag: "wx", mode: 0o600 });
  else process.stdout.write(json);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch(() => {
    // Input validation and RPC errors can echo operator paths or credential-bearing URLs.
    process.stderr.write(
      "Aztec settlement preflight failed. Check the public manifest, claim fields and RPC configuration. No transaction was sent.\n"
    );
    process.exitCode = 1;
  });
}
