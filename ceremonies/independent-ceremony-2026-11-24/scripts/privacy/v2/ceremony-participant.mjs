// scripts/privacy/v2/ceremony-participant.ts
import fs4 from "node:fs";
import path5 from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL as pathToFileURL2 } from "node:url";

// scripts/privacy/v2/ceremony-policy.ts
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
var PUBLIC_PHASE1 = Object.freeze({
  url: "https://circom.info/powersOfTau28_hez_final_16.ptau",
  provenance: "https://github.com/iden3/snarkjs#7-prepare-phase-2",
  blake2b512: "6a6277a2f74e1073601b4f9fed6e1e55226917efb0f0db8a07d98ab01df1ccf43eb0e8c3159432acd4960e2f29fe84a4198501fa54c8dad9e43297453efec125"
});
function assertPublicPhase1(digest) {
  if (digest !== PUBLIC_PHASE1.blake2b512)
    throw new Error(
      "Phase-1 transcript differs from the pinned public ceremony. Local development ptau is not accepted."
    );
}
async function hashFile(file, algorithm = "sha256") {
  const hash = createHash(algorithm);
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
function reserveCeremonyWorkspace(root, requested) {
  const base = path.join(path.resolve(root), "ceremonies");
  const out = path.resolve(root, requested);
  const relative = path.relative(base, out);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Output must be a new directory under ceremonies/.");
  let current = base;
  for (const part of ["", ...relative.split(path.sep)]) {
    current = part ? path.join(current, part) : current;
    if (!fs.existsSync(current)) {
      try {
        fs.lstatSync(current);
        throw new Error("Symlinked output is forbidden.");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      fs.mkdirSync(current);
    } else {
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error("Output ancestors must be real directories.");
      if (current === out)
        throw new Error(
          "Ceremony output already exists; choose a new directory."
        );
    }
  }
  return out;
}

// scripts/privacy/v2/release-policy.ts
import fs2 from "node:fs";
import path2 from "node:path";

// shared/privacy/constants.ts
import { keccak256, toBytes } from "viem";
var SNARK_SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
var MAX_VALUE = (1n << 128n) - 1n;
var ZERO_VALUE = BigInt(keccak256(toBytes("hylsia.privacy-pool.v1.zero"))) % SNARK_SCALAR_FIELD;
var PROTOCOL_VERSION = "hylsia-pp-v1";
var ROBINHOOD_MAINNET = {
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: {
    default: { name: "Robinhood Chain Explorer", url: "https://robinhoodchain.blockscout.com" }
  },
  testnet: false
};
var ROBINHOOD_TESTNET = {
  id: 46630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } },
  blockExplorers: {
    default: { name: "Robinhood Chain Testnet Explorer", url: "https://explorer.testnet.chain.robinhood.com" }
  },
  testnet: true
};
var ANVIL_CHAIN = {
  id: 31337,
  name: "Anvil",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
  testnet: true
};
var ANVIL_CHAIN_B = {
  id: 31338,
  name: "Anvil B",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8546"] } },
  testnet: true
};

// shared/privacy/protocols.ts
var V2_PROTOCOL = "hylsia-pp-v2-candidate";
var V2_ETH_PROTOCOL = "hylsia-pp-v2-eth";
var V2_ERC20_PROTOCOL = "hylsia-pp-v2-erc20";
var PRIVACY_PROTOCOLS = Object.freeze({
  [PROTOCOL_VERSION]: Object.freeze({
    id: PROTOCOL_VERSION,
    artifactBase: "/zk",
    candidate: false
  }),
  [V2_PROTOCOL]: Object.freeze({
    id: V2_PROTOCOL,
    artifactBase: "/zk-v2-dev",
    candidate: true
  }),
  [V2_ETH_PROTOCOL]: Object.freeze({
    id: V2_ETH_PROTOCOL,
    artifactBase: "/zk-v2-eth",
    candidate: false
  }),
  [V2_ERC20_PROTOCOL]: Object.freeze({
    id: V2_ERC20_PROTOCOL,
    artifactBase: "/zk-v2-erc20",
    candidate: false
  })
});

// shared/privacy/assets.ts
import { formatUnits, parseUnits } from "viem";
var POOL_ASSETS = Object.freeze({
  eth: Object.freeze({
    id: "eth",
    symbol: "ETH",
    name: "Ether",
    decimals: 18,
    kind: "native",
    logo: "/crypto-icons/eth.svg",
    tokens: {},
    source: "https://docs.robinhood.com/chain/connecting/"
  }),
  usdg: Object.freeze({
    id: "usdg",
    symbol: "USDG",
    name: "Global Dollar",
    decimals: 6,
    kind: "erc20",
    logo: "/crypto-icons/usdg.png",
    tokens: {
      1: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
      4663: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"
    },
    source: "https://docs.paxos.com/guides/stablecoin/usdg/mainnet"
  }),
  usdc: Object.freeze({
    id: "usdc",
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    kind: "erc20",
    logo: "/crypto-icons/usdc.svg",
    tokens: { 1: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    source: "https://developers.circle.com/stablecoins/usdc-contract-addresses"
  })
});
var POOL_ASSET_IDS = Object.freeze(Object.keys(POOL_ASSETS));

// shared/privacy/chains.ts
import { defineChain } from "viem";
import { mainnet } from "viem/chains";
var robinhoodTestnet = defineChain({ ...ROBINHOOD_TESTNET });
var robinhoodMainnet = defineChain({ ...ROBINHOOD_MAINNET });
var ethereumMainnet = defineChain({
  ...mainnet,
  rpcUrls: { default: { http: ["https://ethereum-rpc.publicnode.com"] } }
});
var anvil = defineChain({ ...ANVIL_CHAIN });
var anvilB = defineChain({ ...ANVIL_CHAIN_B });
var ORDERED = [
  robinhoodTestnet,
  robinhoodMainnet,
  ethereumMainnet,
  anvil,
  anvilB
];
var PRIVACY_CHAINS = Object.fromEntries(ORDERED.map((c) => [c.id, c]));
var SUPPORTED_CHAIN_IDS = ORDERED.map((c) => c.id);

// shared/privacy/mainnetTargets.ts
var MAINNET_TARGETS = Object.freeze({
  "ethereum-mainnet": Object.freeze({
    slug: "ethereum-mainnet",
    chainId: 1,
    chain: ethereumMainnet,
    verifierApi: "https://eth.blockscout.com/api/"
  }),
  "robinhood-mainnet": Object.freeze({
    slug: "robinhood-mainnet",
    chainId: 4663,
    chain: robinhoodMainnet,
    verifierApi: "https://robinhoodchain.blockscout.com/api/"
  })
});

// scripts/privacy/v2/release-policy.ts
var CIRCUITS = ["withdraw", "commitment"];
function safeFile(base, relative) {
  if (!relative || path2.isAbsolute(relative) || relative.includes("\\") || relative.split("/").some((p) => !p || p === "." || p === ".."))
    throw new Error("Unsafe release file path");
  let current = path2.resolve(base);
  if (fs2.lstatSync(current).isSymbolicLink())
    throw new Error("Symlinked release directory");
  for (const part of relative.split("/")) {
    current = path2.join(current, part);
    if (fs2.lstatSync(current).isSymbolicLink())
      throw new Error("Symlinked release file");
  }
  if (!fs2.statSync(current).isFile())
    throw new Error("Release entry must be a regular file");
  return current;
}

// scripts/privacy/v2/read-contributions.ts
import { createRequire } from "node:module";
import path3 from "node:path";
import { pathToFileURL } from "node:url";
async function readContributions(file) {
  const root = path3.resolve(import.meta.dirname, "../../..");
  const requireSnark = createRequire(
    path3.join(root, "node_modules/snarkjs/package.json")
  );
  const { readBinFile } = requireSnark("@iden3/binfileutils");
  const utils = await import(pathToFileURL(path3.join(root, "node_modules/snarkjs/src/zkey_utils.js")).href);
  const { fd, sections } = await readBinFile(file, "zkey", 2);
  let header;
  try {
    header = await utils.readHeader(fd, sections, false, {
      singleThread: true
    });
    if (header.protocol !== "groth16")
      throw new Error("Expected Groth16 final key");
    const mpc = await utils.readMPCParams(fd, header.curve, sections);
    return {
      nPublic: header.nPublic,
      circuitHash: Buffer.from(mpc.csHash).toString("hex"),
      contributions: mpc.contributions.map((c) => ({
        type: c.type,
        transcript: Buffer.from(c.transcript).toString("hex"),
        ...c.name ? { name: c.name } : {},
        ...c.type === 1 ? {
          beaconHash: Buffer.from(c.beaconHash).toString("hex"),
          numIterationsExp: c.numIterationsExp
        } : {}
      }))
    };
  } finally {
    await fd.close();
    await header?.curve?.terminate();
  }
}

// scripts/privacy/v2/verified-phase1.ts
import fs3 from "node:fs";
import path4 from "node:path";
var VERIFIED_PHASE1 = Object.freeze({
  receipt: "docs/security/mainnet-phase1-verification.json",
  receiptSha256: "049f9185d56ec68a92fa59bd2cec45ecc37e2784b955c72c6292f58c5e8b6c7d",
  transcriptSha256: "1c401abb57c9ce531370f3015c3e75c0892e0f32b8b1e94ace0f6682d9695922",
  cliSha256: "6d787e37a4d1a2c6dd6032dadca09c0b3b007d4d4578bb6232a98136555d051a",
  logSha256: "e0a7deea27e2c6a7c872aec2895c0a27063fc6480062c8505bd3fd66554ce191"
});
function assertVerifiedPhase1Hashes(hashes) {
  for (const key of [
    "receiptSha256",
    "transcriptSha256",
    "cliSha256",
    "logSha256"
  ])
    if (hashes[key] !== VERIFIED_PHASE1[key])
      throw new Error("Previously verified phase-1 evidence mismatch: " + key);
}
async function verifiedPhase1Evidence(root, transcript) {
  const receiptPath = path4.join(root, VERIFIED_PHASE1.receipt);
  const receiptSha256 = await hashFile(receiptPath);
  if (receiptSha256 !== VERIFIED_PHASE1.receiptSha256)
    throw new Error("Previously verified phase-1 receipt changed");
  const receipt = JSON.parse(fs3.readFileSync(receiptPath, "utf8"));
  const logPath = path4.join(root, receipt.log.path);
  const hashes = {
    receiptSha256,
    transcriptSha256: await hashFile(transcript),
    cliSha256: await hashFile(
      path4.join(root, "node_modules/snarkjs/build/cli.cjs")
    ),
    logSha256: await hashFile(logPath)
  };
  assertVerifiedPhase1Hashes(hashes);
  assertPublicPhase1(await hashFile(transcript, "blake2b512"));
  if (receipt.exitCode !== 0 || receipt.phase1TranscriptVerified !== true || !fs3.readFileSync(logPath, "utf8").replace(/\x1b\[[0-9;]*m/g, "").includes("Powers of Tau Ok!"))
    throw new Error("Full phase-1 verification success is missing");
  return { receiptPath, logPath, hashes };
}

// scripts/privacy/v2/ceremony-participant-policy.ts
function assertOpenContributionChain(summary, nPublic) {
  if (summary.nPublic !== nPublic || summary.contributions.some((item) => item.type !== 0))
    throw new Error(
      "Expected the selected circuit's unfinished phase-2 contribution chain; finalized beacon keys are not accepted"
    );
}
function assertContributionExtension(before, after) {
  if (after.length !== before.length + 1 || after.at(-1)?.type !== 0 || before.some(
    (item, index) => JSON.stringify(item) !== JSON.stringify(after[index])
  ) || after.some((item) => !/^[0-9a-f]{128}$/.test(item.transcript)) || new Set(after.map((item) => item.transcript)).size !== after.length)
    throw new Error(
      "Response must extend the exact input chain by one ordinary phase-2 contribution"
    );
}
function parseParticipantArgs(args) {
  const values = {};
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
    "--response"
  ];
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === "--reuse-verified-phase1") {
      if (reuse) throw new Error("Repeated phase-1 flag");
      reuse = true;
    } else {
      const value = args[++i];
      if (!allowed.includes(key) || values[key] !== void 0 || !value || value.startsWith("--"))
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
    "--commitment-sha256"
  ])
    if (!/^[0-9a-f]{64}$/.test(values[key]))
      throw new Error("An authenticated SHA-256 is required: " + key);
  if (values["--action"] === "contribute") {
    const name = values["--name"] ?? "";
    if (!/^[A-Za-z0-9][A-Za-z0-9 ._@-]{0,63}$/.test(name))
      throw new Error(
        "A public contributor name of 1\u201364 ASCII characters is required"
      );
  } else if (values["--name"])
    throw new Error("A contributor name is only accepted for a contribution");
  if (values["--action"] === "verify-response" !== !!values["--response"])
    throw new Error("Only verify-response requires a response directory");
  return { values, reuse };
}

// scripts/privacy/v2/ceremony-participant.ts
var ROOT = path5.resolve(import.meta.dirname, "../../..");
async function runParticipant(args, root = ROOT) {
  const { values: options, reuse } = parseParticipantArgs(args);
  const ceremony = fs4.realpathSync(path5.resolve(root, options["--ceremony"]));
  const manifestPath = safeFile(ceremony, "manifest.json");
  if (await hashFile(manifestPath) !== options["--manifest-sha256"])
    throw new Error("Ceremony manifest differs from the authenticated digest");
  const setup = JSON.parse(fs4.readFileSync(manifestPath, "utf8"));
  if (setup.schemaVersion !== 1 || ![1, 4663].includes(setup.targetChainId) || !setup.sources || !setup.circuits || !setup.phase1 || setup.productionReady !== false || setup.broadcastAllowed !== false)
    throw new Error("Expected an unapproved ceremony snapshot");
  const files = {
    ...setup.sources,
    ...Object.assign({}, ...CIRCUITS.map((name) => setup.circuits[name].files)),
    [setup.phase1.path]: setup.phase1
  };
  for (const [file, expected] of Object.entries(files)) {
    const source = safeFile(ceremony, file);
    if (fs4.statSync(source).size !== expected.bytes || await hashFile(source) !== expected.sha256)
      throw new Error("Ceremony snapshot integrity mismatch: " + file);
  }
  const ptau = safeFile(ceremony, setup.phase1.path);
  assertPublicPhase1(await hashFile(ptau, "blake2b512"));
  if (await hashFile(path5.join(root, "node_modules/circom2/circom.wasm")) !== setup.toolchain?.circomWasmSha256 || await hashFile(path5.join(root, "node_modules/snarkjs/build/cli.cjs")) !== setup.toolchain?.snarkjsCliSha256)
    throw new Error(
      "Installed cryptographic tools differ from the pinned ceremony tools"
    );
  const inputs = Object.fromEntries(
    CIRCUITS.map((name) => {
      const file = path5.resolve(root, options[`--${name}-zkey`]);
      return [name, safeFile(path5.dirname(file), path5.basename(file))];
    })
  );
  const summaries = {};
  for (const name of CIRCUITS) {
    if (await hashFile(inputs[name]) !== options[`--${name}-sha256`])
      throw new Error(
        "Input key differs from the authenticated digest: " + name
      );
    summaries[name] = await readContributions(inputs[name]);
    assertOpenContributionChain(summaries[name], name === "withdraw" ? 6 : 4);
  }
  const out = reserveCeremonyWorkspace(root, options["--out"]);
  fs4.chmodSync(out, 448);
  const report = {
    schemaVersion: 1,
    action: options["--action"],
    status: "verifying",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    ceremonyManifestSha256: options["--manifest-sha256"],
    targetChainId: setup.targetChainId,
    independenceEstablished: false,
    independentReview: false,
    productionReady: false,
    broadcastAllowed: false,
    mainnetTransactionsSent: 0,
    entropyErasure: "Not provable; a contribution uses a short-lived worker and best-effort cleanup",
    circuits: {}
  };
  const reportFile = path5.join(out, "response.json");
  const save = () => fs4.writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
  save();
  const logDir = path5.join(out, "logs");
  fs4.mkdirSync(logDir);
  const run = (label, argv, cwd = root) => {
    console.log("Ceremony participant: " + label);
    const log = fs4.openSync(path5.join(logDir, label + ".log"), "wx");
    try {
      execFileSync(process.execPath, argv, {
        cwd,
        env: { PATH: process.env.PATH ?? "" },
        stdio: ["ignore", log, log]
      });
    } finally {
      fs4.closeSync(log);
    }
  };
  const cli = path5.join(root, "node_modules/snarkjs/build/cli.cjs");
  try {
    for (const file of Object.keys(setup.sources)) {
      const destination = path5.join(out, file);
      fs4.mkdirSync(path5.dirname(destination), { recursive: true });
      fs4.copyFileSync(
        safeFile(ceremony, file),
        destination,
        fs4.constants.COPYFILE_EXCL
      );
    }
    if (reuse) {
      const verified = await verifiedPhase1Evidence(root, ptau);
      report.phase1Verification = {
        method: "pinned-prior-local-verification",
        hashes: verified.hashes
      };
    } else {
      run("phase1-verify", [cli, "powersoftau", "verify", ptau, "-v"]);
      report.phase1Verification = {
        method: "fresh-full-verification",
        logSha256: await hashFile(path5.join(logDir, "phase1-verify.log"))
      };
    }
    let responseDir, response;
    if (options["--action"] === "verify-response") {
      responseDir = fs4.realpathSync(path5.resolve(root, options["--response"]));
      const file = safeFile(responseDir, "response.json");
      response = JSON.parse(fs4.readFileSync(file, "utf8"));
      if (response.schemaVersion !== 1 || response.status !== "contributed" || response.ceremonyManifestSha256 !== report.ceremonyManifestSha256 || response.independenceEstablished !== false || response.productionReady !== false)
        throw new Error("Response is not bound to this unapproved ceremony");
      report.responseManifestSha256 = await hashFile(file);
    }
    for (const name of CIRCUITS) {
      const build = path5.join(out, "recompiled", name);
      fs4.mkdirSync(build, { recursive: true });
      run(
        `${name}-recompile`,
        [
          path5.join(root, "node_modules/circom2/cli.js"),
          path5.join(out, `sources/circuits/v2/${name}.circom`),
          "--r1cs",
          "--O1",
          "-l",
          path5.join(out, "sources/node_modules"),
          "-o",
          build
        ],
        path5.join(out, "sources")
      );
      const r1cs = path5.join(build, name + ".r1cs");
      if (await hashFile(r1cs) !== setup.circuits[name].files[`${name}/${name}.r1cs`]?.sha256)
        throw new Error(
          "Recompiled constraints differ from the ceremony snapshot"
        );
      const input = path5.join(out, name + "_input.zkey");
      fs4.copyFileSync(inputs[name], input, fs4.constants.COPYFILE_EXCL);
      if (await hashFile(input) !== options[`--${name}-sha256`])
        throw new Error("Input key changed during copying");
      const copiedSummary = await readContributions(input);
      if (JSON.stringify(copiedSummary) !== JSON.stringify(summaries[name]))
        throw new Error("Input contribution chain changed during verification");
      run(`${name}-input-verify`, [cli, "zkey", "verify", r1cs, ptau, input]);
      const entry = {
        inputSha256: await hashFile(input),
        r1csSha256: await hashFile(r1cs),
        input: copiedSummary
      };
      report.circuits[name] = entry;
      if (options["--action"] === "contribute") {
        const output = path5.join(out, name + "_response.zkey");
        run(`${name}-contribute`, [
          "--import",
          "tsx",
          path5.join(root, "scripts/privacy/v2/contribution-worker.ts"),
          input,
          output,
          options["--name"]
        ]);
        run(`${name}-response-verify`, [
          cli,
          "zkey",
          "verify",
          r1cs,
          ptau,
          output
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
        if (await hashFile(output) !== prior.responseSha256)
          throw new Error("Response file changed");
        run(`${name}-response-verify`, [
          cli,
          "zkey",
          "verify",
          r1cs,
          ptau,
          output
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
    report.status = options["--action"] === "contribute" ? "contributed" : "verified";
    report.logs = Object.fromEntries(
      await Promise.all(
        fs4.readdirSync(logDir).sort().map(async (file) => [
          "logs/" + file,
          await hashFile(path5.join(logDir, file))
        ])
      )
    );
    report.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        response: reportFile,
        independenceEstablished: false,
        productionReady: false
      })
    );
    return report;
  } catch (error) {
    report.status = "failed";
    save();
    throw error;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL2(path5.resolve(process.argv[1])).href)
  runParticipant(process.argv.slice(2)).then(() => process.exit(0)).catch((error) => {
    console.error(
      error instanceof Error ? error.message : "Ceremony participant failed"
    );
    process.exit(1);
  });
export {
  runParticipant
};
