import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { Plugin } from "vite";

export const MONERO_RUNTIME_PATH = "/monero/0.11.22";
export const MONERO_WORKER_SHA256 =
  "a118abf560ecbba372fc41a0c41cef468feb4c5e3f732598d1316c4c06a78b84";
/** Same pinned, self-hosted worker in development and production; no CDN or runtime package loading. */
export function moneroRuntimePlugin(root: string): Plugin {
  const files = () => {
    const directory = path.join(root, "node_modules/monero-ts");
    if (
      JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"))
        .version !== "0.11.22"
    )
      throw new Error("Unexpected Monero engine version");
    const worker = fs.readFileSync(
      path.join(directory, "dist/monero.worker.js")
    );
    if (
      createHash("sha256").update(worker).digest("hex") !== MONERO_WORKER_SHA256
    )
      throw new Error("Monero worker integrity mismatch");
    return new Map([
      ["monero.worker.js", worker],
      [
        "hylsia.worker.js",
        fs.readFileSync(path.join(root, "client/src/monero/runtime.worker.js")),
      ],
      ["LICENSE.txt", fs.readFileSync(path.join(directory, "LICENSE.txt"))],
      [
        "monero.worker.js.LICENSE.txt",
        fs.readFileSync(
          path.join(directory, "dist/monero.worker.js.LICENSE.txt")
        ),
      ],
    ]);
  };
  return {
    name: "hylsia-native-monero-runtime",
    configureServer(server) {
      server.middlewares.use(MONERO_RUNTIME_PATH, (req, res, next) => {
        const name = req.url?.split("?")[0].replace(/^\//, "");
        const data = name ? files().get(name) : undefined;
        if (!data) return next();
        res.setHeader(
          "Content-Type",
          name!.endsWith(".js") ? "application/javascript" : "text/plain"
        );
        res.setHeader("Cache-Control", "no-store");
        res.end(data);
      });
    },
    generateBundle() {
      for (const [name, source] of files())
        this.emitFile({
          type: "asset",
          fileName: `${MONERO_RUNTIME_PATH.slice(1)}/${name}`,
          source,
        });
    },
  };
}
