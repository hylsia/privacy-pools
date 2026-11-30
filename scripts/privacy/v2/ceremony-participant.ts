/** Portable verification/contribution workflow. Names and successful local verification never establish independence. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  assertPublicPhase1,
  hashFile,
  reserveCeremonyWorkspace,
} from "./ceremony-policy";
import { CIRCUITS, safeFile } from "./release-policy";
import { readContributions } from "./read-contributions";
import { verifiedPhase1Evidence } from "./verified-phase1";
import {
  assertContributionExtension,
  assertOpenContributionChain,
  parseParticipantArgs,
} from "./ceremony-participant-policy";

const ROOT = path.resolve(import.meta.dirname, "../../..");
export async function runParticipant(args: string[], root = ROOT) {
  const { values: options, reuse } = parseParticipantArgs(args);
  const ceremony = fs.realpathSync(path.resolve(root, options["--ceremony"]));
  const manifestPath = safeFile(ceremony, "manifest.json");
  if ((await hashFile(manifestPath)) !== options["--manifest-sha256"])
    throw new Error("Ceremony manifest differs from the authenticated digest");
  const setup = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (
    setup.schemaVersion !== 1 ||
    ![1, 4663].includes(setup.targetChainId) ||
    !setup.sources ||
    !setup.circuits ||
    !setup.phase1 ||
    setup.productionReady !== false ||
    setup.broadcastAllowed !== false
  )
    throw new Error("Expected an unapproved ceremony snapshot");
  const files = {
    ...setup.sources,
    ...Object.assign({}, ...CIRCUITS.map(name => setup.circuits[name].files)),
    [setup.phase1.path]: setup.phase1,
  };
  for (const [file, expected] of Object.entries(files) as [
    string,
    { bytes: number; sha256: string },
  ][]) {
    const source = safeFile(ceremony, file);
    if (
      fs.statSync(source).size !== expected.bytes ||
      (await hashFile(source)) !== expected.sha256
    )
      throw new Error("Ceremony snapshot integrity mismatch: " + file);
  }
  const ptau = safeFile(ceremony, setup.phase1.path);
  assertPublicPhase1(await hashFile(ptau, "blake2b512"));
  if (
    (await hashFile(path.join(root, "node_modules/circom2/circom.wasm"))) !==
      setup.toolchain?.circomWasmSha256 ||
    (await hashFile(path.join(root, "node_modules/snarkjs/build/cli.cjs"))) !==
      setup.toolchain?.snarkjsCliSha256
  )
    throw new Error(
      "Installed cryptographic tools differ from the pinned ceremony tools"
    );
  const inputs = Object.fromEntries(
    CIRCUITS.map(name => {
      const file = path.resolve(root, options[`--${name}-zkey`]);
      return [name, safeFile(path.dirname(file), path.basename(file))];
    })
  ) as Record<(typeof CIRCUITS)[number], string>;
  const summaries = {} as Record<
    (typeof CIRCUITS)[number],
    Awaited<ReturnType<typeof readContributions>>
  >;
  for (const name of CIRCUITS) {
    if ((await hashFile(inputs[name])) !== options[`--${name}-sha256`])
      throw new Error(
        "Input key differs from the authenticated digest: " + name
      );
    summaries[name] = await readContributions(inputs[name]);
    assertOpenContributionChain(summaries[name], name === "withdraw" ? 6 : 4);
  }
  const out = reserveCeremonyWorkspace(root, options["--out"]);
  fs.chmodSync(out, 0o700);
  const report: any = {
    schemaVersion: 1,
    action: options["--action"],
    status: "verifying",
    createdAt: new Date().toISOString(),
    ceremonyManifestSha256: options["--manifest-sha256"],
    targetChainId: setup.targetChainId,
    independenceEstablished: false,
    independentReview: false,
    productionReady: false,
    broadcastAllowed: false,
    mainnetTransactionsSent: 0,
    entropyErasure:
      "Not provable; a contribution uses a short-lived worker and best-effort cleanup",
    circuits: {},
  };
  const reportFile = path.join(out, "response.json");
  const save = () =>
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
  save();
  const logDir = path.join(out, "logs");
  fs.mkdirSync(logDir);
  const run = (label: string, argv: string[], cwd = root) => {
    console.log("Ceremony participant: " + label);
    const log = fs.openSync(path.join(logDir, label + ".log"), "wx");
    try {
      execFileSync(process.execPath, argv, {
        cwd,
        env: { PATH: process.env.PATH ?? "" },
        stdio: ["ignore", log, log],
      });
    } finally {
      fs.closeSync(log);
    }
  };
  const cli = path.join(root, "node_modules/snarkjs/build/cli.cjs");
  try {
    // Recompile an isolated copy of authenticated sources; never execute a returned participant script.
    for (const file of Object.keys(setup.sources)) {
      const destination = path.join(out, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(
        safeFile(ceremony, file),
        destination,
        fs.constants.COPYFILE_EXCL
      );
    }
    if (reuse) {
      const verified = await verifiedPhase1Evidence(root, ptau);
      report.phase1Verification = {
        method: "pinned-prior-local-verification",
        hashes: verified.hashes,
      };
    } else {
      run("phase1-verify", [cli, "powersoftau", "verify", ptau, "-v"]);
      report.phase1Verification = {
        method: "fresh-full-verification",
        logSha256: await hashFile(path.join(logDir, "phase1-verify.log")),
      };
    }
    let responseDir: string | undefined, response: any;
    if (options["--action"] === "verify-response") {
      responseDir = fs.realpathSync(path.resolve(root, options["--response"]));
      const file = safeFile(responseDir, "response.json");
      response = JSON.parse(fs.readFileSync(file, "utf8"));
      if (
        response.schemaVersion !== 1 ||
        response.status !== "contributed" ||
        response.ceremonyManifestSha256 !== report.ceremonyManifestSha256 ||
        response.independenceEstablished !== false ||
        response.productionReady !== false
      )
        throw new Error("Response is not bound to this unapproved ceremony");
      report.responseManifestSha256 = await hashFile(file);
    }
    for (const name of CIRCUITS) {
      const build = path.join(out, "recompiled", name);
      fs.mkdirSync(build, { recursive: true });
      run(
        `${name}-recompile`,
        [
          path.join(root, "node_modules/circom2/cli.js"),
          path.join(out, `sources/circuits/v2/${name}.circom`),
          "--r1cs",
          "--O1",
          "-l",
          path.join(out, "sources/node_modules"),
          "-o",
          build,
        ],
        path.join(out, "sources")
      );
      const r1cs = path.join(build, name + ".r1cs");
      if (
        (await hashFile(r1cs)) !==
        setup.circuits[name].files[`${name}/${name}.r1cs`]?.sha256
      )
        throw new Error(
          "Recompiled constraints differ from the ceremony snapshot"
        );
      const input = path.join(out, name + "_input.zkey");
      fs.copyFileSync(inputs[name], input, fs.constants.COPYFILE_EXCL);
      if ((await hashFile(input)) !== options[`--${name}-sha256`])
        throw new Error("Input key changed during copying");
      const copiedSummary = await readContributions(input);
      if (JSON.stringify(copiedSummary) !== JSON.stringify(summaries[name]))
        throw new Error("Input contribution chain changed during verification");
      run(`${name}-input-verify`, [cli, "zkey", "verify", r1cs, ptau, input]);
      const entry: any = {
        inputSha256: await hashFile(input),
        r1csSha256: await hashFile(r1cs),
        input: copiedSummary,
      };
      report.circuits[name] = entry;
      if (options["--action"] === "contribute") {
        const output = path.join(out, name + "_response.zkey");
        run(`${name}-contribute`, [
          "--import",
          "tsx",
          path.join(root, "scripts/privacy/v2/contribution-worker.ts"),
          input,
          output,
          options["--name"],
        ]);
        run(`${name}-response-verify`, [
          cli,
          "zkey",
          "verify",
          r1cs,
          ptau,
          output,
        ]);
        const after = await readContributions(output);
        assertContributionExtension(
          copiedSummary.contributions,
          after.contributions
        );
        entry.response = name + "_response.zkey";
        entry.responseSha256 = await hashFile(output);
        entry.output = after;
      } else if (responseDir) {
        const prior = response.circuits[name];
        if (prior?.inputSha256 !== entry.inputSha256)
          throw new Error("Response extends a different input key");
        const output = safeFile(responseDir, prior.response);
        if ((await hashFile(output)) !== prior.responseSha256)
          throw new Error("Response file changed");
        run(`${name}-response-verify`, [
          cli,
          "zkey",
          "verify",
          r1cs,
          ptau,
          output,
        ]);
        const after = await readContributions(output);
        assertContributionExtension(
          copiedSummary.contributions,
          after.contributions
        );
        if (JSON.stringify(after) !== JSON.stringify(prior.output))
          throw new Error("Response transcript metadata changed");
        entry.responseSha256 = await hashFile(output);
        entry.output = after;
      }
      save();
    }
    report.status =
      options["--action"] === "contribute" ? "contributed" : "verified";
    report.logs = Object.fromEntries(
      await Promise.all(
        fs
          .readdirSync(logDir)
          .sort()
          .map(async file => [
            "logs/" + file,
            await hashFile(path.join(logDir, file)),
          ])
      )
    );
    report.finishedAt = new Date().toISOString();
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        response: reportFile,
        independenceEstablished: false,
        productionReady: false,
      })
    );
    return report;
  } catch (error) {
    report.status = "failed";
    save();
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  runParticipant(process.argv.slice(2))
    .then(() => process.exit(0))
    .catch(error => {
      console.error(
        error instanceof Error ? error.message : "Ceremony participant failed"
      );
      process.exit(1);
    });
