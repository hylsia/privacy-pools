import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { packagePrivateFundRelease } from "../../scripts/privacy/v2/package-private-fund";
import { packageFundsOriginRelease } from "../../scripts/privacy/v2/package-funds-origin";

const temporary: string[] = [];
function fixture() {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "private-fund-release-")
  );
  temporary.push(directory);
  const repository = path.join(directory, "repository");
  const destination = path.join(directory, "release");
  const write = (name: string, body: string) => {
    const file = path.join(repository, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  };
  write("dist/public/index.html", "<html>Private Fund</html>");
  write("dist/public/assets/app.js", "console.log('client');");
  write("dist/serverless/index.mjs", "export default () => {};");
  write(
    "api/index.js",
    "export { default } from '../dist/serverless/index.mjs';"
  );
  write(
    "package.json",
    JSON.stringify({
      name: "fixture",
      type: "module",
      scripts: { build: "unsafe-original-build" },
      dependencies: {},
    })
  );
  write(
    "package-lock.json",
    JSON.stringify({ lockfileVersion: 3, packages: {} })
  );
  write(
    "vercel.json",
    JSON.stringify({
      outputDirectory: "dist/public",
      functions: { "api/index.js": { includeFiles: "dist/serverless/**" } },
      rewrites: [{ source: "/api/:path*", destination: "/api/index.js" }],
    })
  );
  return { repository, destination, write };
}
afterEach(() => {
  for (const directory of temporary.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

describe("Private Fund release packaging", () => {
  it("packages Funds Origin for the fixed mainnet pool without enabling Private Fund or including secrets", () => {
    const { repository, destination, write } = fixture();
    write(
      ".env",
      "DEPLOY_PRIVATE_KEY_MAINNET=confidential-owner-value-123456789"
    );
    write(".secrets/owner.key", "private material");
    const result = packageFundsOriginRelease(repository, destination);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(destination, "release-manifest.json"), "utf8")
    );
    expect(manifest).toMatchObject({
      format: "hylsia-funds-origin-release",
      privateFundEnabled: false,
      deploymentPerformed: false,
      transactionsSigned: 0,
      fundsOriginScope: {
        chainId: 1,
        requiresNewContract: false,
        requiresOnchainTransaction: false,
      },
    });
    expect(manifest.features).toContain(
      "independent-read-only-rpc-historical-verification"
    );
    expect(manifest.requiredOperatorActions.join(" ")).not.toContain(
      "Polymarket"
    );
    expect(fs.existsSync(path.join(destination, ".env"))).toBe(false);
    expect(fs.existsSync(path.join(destination, ".secrets"))).toBe(false);
    expect(result.deployed).toBe(false);
    const checked = spawnSync(process.execPath, ["verify-build.mjs"], {
      cwd: destination,
      encoding: "utf8",
    });
    expect(checked.status, checked.stderr).toBe(0);
  });
  it("copies only build inputs, preserves routing and verifies their integrity", () => {
    const { repository, destination, write } = fixture();
    write(
      ".env",
      "PRIVACY_RELAYER_PRIVATE_KEY_1_USDC=confidential-service-value-123456789"
    );
    write(".secrets/relayer.key", "private material");
    write("contracts/ceremonies/toxic-waste", "private material");
    write("client/source.ts", "source checkout");
    const result = packagePrivateFundRelease(repository, destination);
    const bytes = fs.readFileSync(
      path.join(destination, "release-manifest.json")
    );
    expect(result.manifestSha256).toBe(
      createHash("sha256").update(bytes).digest("hex")
    );
    expect(result).toMatchObject({ deployed: false, signedTransactions: 0 });
    expect(JSON.parse(bytes.toString())).toMatchObject({
      privateFundProtocol: "hylsia-privacy-pools",
      circuitLanguage: "circom",
      proofSystem: "groth16",
      privateFundFlowImplemented: true,
      privateFundEnabled: false,
      privateFundActivation: "disabled-by-feature-config",
      independentAudit: false,
      mainnetFundingValidated: false,
    });
    for (const excluded of [".env", ".secrets", "contracts", "client"])
      expect(fs.existsSync(path.join(destination, excluded))).toBe(false);
    const hosting = JSON.parse(
      fs.readFileSync(path.join(destination, "vercel.json"), "utf8")
    );
    expect(hosting).toMatchObject({
      buildCommand: "node verify-build.mjs",
      outputDirectory: "dist/public",
      functions: { "api/index.js": { includeFiles: "dist/serverless/**" } },
    });
    const verified = spawnSync(process.execPath, ["verify-build.mjs"], {
      cwd: destination,
      encoding: "utf8",
    });
    expect(verified.status, verified.stderr).toBe(0);
    fs.appendFileSync(
      path.join(destination, "dist/public/assets/app.js"),
      "tampered"
    );
    const rejected = spawnSync(process.execPath, ["verify-build.mjs"], {
      cwd: destination,
      encoding: "utf8",
    });
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain("Release integrity check failed");
  });

  it("rejects embedded runtime secrets and removes incomplete staging", () => {
    const { repository, destination, write } = fixture();
    const secret = "confidential-service-value-123456789";
    write(".env.local", `PRIVACY_RELAYER_PRIVATE_KEY_4663_USDG=${secret}`);
    write("dist/public/assets/app.js", `window.accidentalSecret='${secret}'`);
    expect(() => packagePrivateFundRelease(repository, destination)).toThrow(
      "private environment value: PRIVACY_RELAYER_PRIVATE_KEY_4663_USDG"
    );
    expect(fs.existsSync(destination)).toBe(false);
    expect(fs.readdirSync(path.dirname(destination))).toEqual(["repository"]);
  });

  it.each(["dist/public/assets/leak.js", "dist/serverless"])(
    "refuses symbolic links at %s",
    name => {
      const { repository, destination, write } = fixture();
      write(".secrets/private.txt", "private material");
      const file = path.join(repository, name);
      fs.rmSync(file, { force: true, recursive: true });
      fs.symlinkSync(
        name.endsWith("serverless")
          ? path.join(repository, ".secrets")
          : path.join(repository, ".secrets/private.txt"),
        file
      );
      expect(() => packagePrivateFundRelease(repository, destination)).toThrow(
        /symbolic link|unsafe deployment input/
      );
      expect(fs.existsSync(destination)).toBe(false);
    }
  );

  it.each([
    "DEPLOY_PRIVATE_KEY_MAINNET",
    "DEPLOY_PRIVATE_KEY_TESTNET",
    "PRIVACY_RELAYER_PRIVATE_KEY_1_USDC",
  ])(
    "refuses an embedded secret from %s, including prefix-free signing keys",
    name => {
      const { repository, destination, write } = fixture();
      const secret = "ab".repeat(32);
      write(".env", `${name}=${secret}`);
      write(
        "dist/public/assets/app.js",
        `const leaked='0x${secret.toUpperCase()}';`
      );
      expect(() => packagePrivateFundRelease(repository, destination)).toThrow(
        `private environment value: ${name}`
      );
      expect(fs.existsSync(destination)).toBe(false);
    }
  );

  it("refuses to replace an earlier release", () => {
    const { repository, destination } = fixture();
    fs.mkdirSync(destination);
    fs.writeFileSync(path.join(destination, "keep"), "previous release");
    expect(() => packagePrivateFundRelease(repository, destination)).toThrow(
      "already exists"
    );
    expect(fs.readFileSync(path.join(destination, "keep"), "utf8")).toBe(
      "previous release"
    );
  });
});
