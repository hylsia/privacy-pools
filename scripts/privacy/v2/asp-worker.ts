/** Default is read-only; never imports project .env or reads a signer for check/prepare. */
import fs from "node:fs";
import {
  inspectASPWorker,
  prepareASPRotation,
  runASPWorker,
  workerPublicClient,
} from "../../../server/privacy/aspWorker";

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--run" && args.length === 1) {
    const worker = await runASPWorker();
    for (const signal of ["SIGTERM", "SIGINT"] as const)
      process.once(signal, () => {
        void worker.stop().then(() => process.exit(0));
      });
    return;
  }
  if (args.length === 0 || (args[0] === "--check" && args.length === 1)) {
    console.log(
      JSON.stringify(await inspectASPWorker(workerPublicClient()), null, 2)
    );
    return;
  }
  if (
    args[0] === "--prepare" &&
    (args.length === 1 || (args[1] === "--out" && args.length === 3))
  ) {
    const report = await prepareASPRotation(workerPublicClient());
    const json = JSON.stringify(report, null, 2) + "\n";
    if (args[2]) fs.writeFileSync(args[2], json, { flag: "wx", mode: 0o644 });
    console.log(json);
    return;
  }
  throw new Error(
    "Usage: asp-worker.ts [--check | --prepare [--out public-report.json] | --run]"
  );
}
main().catch(() => {
  console.error(
    "ASP worker refused or failed. Check public configuration, role rotation, dedicated secret permissions and RPC availability; no secret details are logged."
  );
  process.exitCode = 1;
});
