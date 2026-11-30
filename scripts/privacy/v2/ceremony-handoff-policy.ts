/** A manifest is an integrity binding, not permission to include arbitrary local files. */
export function assertPublicChallengePath(file: string) {
  if (
    file.includes("\\") ||
    file.startsWith("/") ||
    file
      .split("/")
      .some(
        part =>
          !part || part === "." || part === ".." || part.startsWith(".env")
      )
  )
    throw new Error("Unsafe public challenge path");
  const allowed =
    file === "phase1.ptau" ||
    [
      "sources/package.json",
      "sources/package-lock.json",
      "sources/node_modules/circomlib/circuits/README.md",
    ].includes(file) ||
    /^sources\/circuits\/(v2\/(withdraw|commitment)|lib\/merkleProof)\.circom$/.test(
      file
    ) ||
    /^sources\/node_modules\/circomlib\/circuits\/[A-Za-z0-9_./-]+\.circom$/.test(
      file
    ) ||
    ["withdraw", "commitment"].some(name =>
      [
        `${name}/${name}.r1cs`,
        `${name}/${name}_0000.zkey`,
        `${name}/${name}_0000.mpcparams`,
        `${name}/${name}.sym`,
        `${name}/${name}_js/${name}.wasm`,
        `${name}/${name}_js/generate_witness.js`,
        `${name}/${name}_js/witness_calculator.js`,
      ].includes(file)
    );
  if (!allowed)
    throw new Error("File is outside the public challenge allowlist: " + file);
}
