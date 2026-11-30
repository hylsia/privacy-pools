/** Short-lived cryptographic worker. Entropy is generated here and never passed in argv, env, logs or files. */
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { zKey } from "snarkjs";

async function main() {
  const [input, output, name, ...extra] = process.argv.slice(2);
  if (!input || !output || !name || extra.length || fs.existsSync(output))
    throw new Error(
      "Expected an existing input and an unused contribution output"
    );
  const random = randomBytes(64);
  let entropy: string | undefined = random.toString("hex");
  random.fill(0);
  try {
    await zKey.contribute(input, output, name, entropy);
  } finally {
    // JS and the cryptographic library can retain copies until exit. Never claim provable erasure.
    entropy = undefined;
  }
}
main()
  .then(() => process.exit(0))
  .catch(() => {
    console.error(
      "Contribution worker failed; no entropy was written to its output log."
    );
    process.exit(1);
  });
