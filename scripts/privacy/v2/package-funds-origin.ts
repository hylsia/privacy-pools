/** Package the mainnet certificate application; no hosting credential or wallet key is needed for packaging. */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { packageApplicationRelease } from "./package-private-fund";

export const packageFundsOriginRelease = (
  repository: string,
  destination: string
) => packageApplicationRelease(repository, destination, "funds-origin");

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  assert(
    args.length === 2 && args[0] === "--out",
    "Usage: package-funds-origin.ts --out <new-release-directory>"
  );
  const root = path.resolve(import.meta.dirname, "../../..");
  console.log(
    JSON.stringify(
      packageFundsOriginRelease(root, path.resolve(root, args[1])),
      null,
      2
    )
  );
}
