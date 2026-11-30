import { createHash } from "node:crypto";
import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createArtifactLoader } from "../../client/src/privacy/artifacts";
import { PROTOCOL_VERSION } from "../../shared/privacy/constants";
import {
  V2_PROTOCOL,
  type PrivacyProtocol,
} from "../../shared/privacy/protocols";
import { DEPLOYMENTS } from "../../shared/privacy/deployments";

const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const text = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value));
function published(protocol: PrivacyProtocol = PROTOCOL_VERSION) {
  const files = new Map<string, Uint8Array>();
  const base = protocol === V2_PROTOCOL ? "/zk-v2-dev" : "/zk";
  const circuits = Object.fromEntries(
    (["withdraw", "commitment"] as const).map(name => {
      const nPublic = name === "withdraw" ? 6 : 4;
      const blobs = {
        wasm: text([protocol, name, "wasm"]),
        zkey: text([protocol, name, "zkey"]),
        vkey: text({ protocol: "groth16", curve: "bn128", nPublic }),
      };
      const entry = Object.fromEntries(
        Object.entries(blobs).map(([kind, bytes]) => {
          const path = name + "." + (kind === "vkey" ? "vkey.json" : kind);
          files.set(base + "/" + path, bytes);
          return [kind, { path, bytes: bytes.length, sha256: sha(bytes) }];
        })
      );
      return [name, { ...entry, nPublic }];
    })
  );
  const manifest = {
    protocol,
    builtAt: "2026-11-21T00:00:00Z",
    ...(protocol === V2_PROTOCOL
      ? { status: "development", productionReady: false }
      : {}),
    circuits,
  } as any;
  const fetcher = vi.fn(async (url: string, _options?: RequestInit) => {
    if (url === base + "/manifest.json") return Response.json(manifest);
    const bytes = files.get(url);
    return bytes
      ? new Response(bytes.slice())
      : new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  const pins = {
    withdraw: manifest.circuits.withdraw.vkey.sha256,
    commitment: manifest.circuits.commitment.vkey.sha256,
  };
  return { manifest, files, fetcher, base, pins };
}
afterEach(() => vi.unstubAllGlobals());

describe("protocol-bound proving-artifact downloads", () => {
  it("loads the actual frozen v1 artifacts with the recorded testnet key pins", async () => {
    const loader = createArtifactLoader(
      { protocol: PROTOCOL_VERSION, vkeySha256: DEPLOYMENTS[46630].vkeySha256 },
      async path => {
        if (!/^\/zk\/[a-z.]+$/.test(path))
          throw new Error("Unexpected local artifact path");
        return new Response(
          new Uint8Array(fs.readFileSync("client/public" + path))
        );
      }
    );
    const artifacts = await loader.loadArtifacts("withdraw");
    const manifest = JSON.parse(
      fs.readFileSync("client/public/zk/manifest.json", "utf8")
    );
    expect(sha(artifacts.wasm)).toBe(manifest.circuits.withdraw.wasm.sha256);
    expect(sha(artifacts.zkey)).toBe(manifest.circuits.withdraw.zkey.sha256);
  });

  it("loads matching pinned bytes once and omits credentials on every request", async () => {
    const pub = published();
    const progress = vi.fn();
    const loader = createArtifactLoader({
      protocol: PROTOCOL_VERSION,
      vkeySha256: pub.pins,
    });
    const [a, b] = await Promise.all([
      loader.loadArtifacts("withdraw", progress),
      loader.loadArtifacts("withdraw"),
    ]);
    expect(a).toBe(b);
    expect(a.wasm).toEqual(pub.files.get("/zk/withdraw.wasm"));
    expect(pub.fetcher).toHaveBeenCalledTimes(4); // manifest, pinned verification key, wasm, zkey
    expect(
      pub.fetcher.mock.calls.every(
        ([, options]) => options?.credentials === "omit"
      )
    ).toBe(true);
    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ file: "withdraw.wasm", total: a.wasm.length })
    );
  });

  it("refuses a different protocol before downloading any key or proving file", async () => {
    const pub = published();
    pub.manifest.protocol = V2_PROTOCOL;
    await expect(
      createArtifactLoader({ protocol: PROTOCOL_VERSION }).loadArtifacts(
        "withdraw"
      )
    ).rejects.toThrow("protocol does not match");
    expect(pub.fetcher).toHaveBeenCalledTimes(1);
  });

  it("isolates v2 downloads to their own namespace and requires an explicit development manifest", async () => {
    const pub = published(V2_PROTOCOL);
    const loader = createArtifactLoader({
      protocol: V2_PROTOCOL,
      vkeySha256: pub.pins,
    });
    await loader.loadArtifacts("commitment");
    expect(
      pub.fetcher.mock.calls.every(([url]) => url.startsWith("/zk-v2-dev/"))
    ).toBe(true);
    pub.manifest.productionReady = true;
    const rejected = createArtifactLoader({
      protocol: V2_PROTOCOL,
      vkeySha256: pub.pins,
    });
    await expect(rejected.loadManifest()).rejects.toThrow("development-only");
  });

  it("requires explicit v2 verification-key pins before making any request", () => {
    const pub = published(V2_PROTOCOL);
    expect(() => createArtifactLoader({ protocol: V2_PROTOCOL })).toThrow(
      "explicit verification-key pins"
    );
    expect(pub.fetcher).not.toHaveBeenCalled();
  });

  it("rejects a changed deployment key pin before fetching artifact bytes", async () => {
    const pub = published();
    await expect(
      createArtifactLoader({
        protocol: PROTOCOL_VERSION,
        vkeySha256: { ...pub.pins, withdraw: "f".repeat(64) },
      }).loadArtifacts("withdraw")
    ).rejects.toThrow("pool deployment");
    expect(pub.fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    "../withdraw.wasm",
    "https://example.com/withdraw.wasm",
    "/zk/withdraw.wasm",
  ])("rejects unsafe artifact paths: %s", async path => {
    const pub = published();
    pub.manifest.circuits.withdraw.wasm.path = path;
    await expect(
      createArtifactLoader({ protocol: PROTOCOL_VERSION }).loadArtifacts(
        "withdraw"
      )
    ).rejects.toThrow("unsafe");
    expect(pub.fetcher).toHaveBeenCalledTimes(1);
  });

  it("checks the actual verification key before fetching the wasm and zkey", async () => {
    const pub = published();
    const original = pub.files.get("/zk/withdraw.vkey.json")!;
    pub.files.set(
      "/zk/withdraw.vkey.json",
      original.map(byte => byte ^ 1)
    );
    await expect(
      createArtifactLoader({
        protocol: PROTOCOL_VERSION,
        vkeySha256: pub.pins,
      }).loadArtifacts("withdraw")
    ).rejects.toThrow("Integrity check");
    expect(pub.fetcher).toHaveBeenCalledTimes(2);
  });

  it.each(["wasm", "zkey"])(
    "rejects a corrupt %s and allows a corrected download to retry",
    async kind => {
      const pub = published();
      const path = "/zk/withdraw." + kind;
      const original = pub.files.get(path)!;
      pub.files.set(
        path,
        original.map(byte => byte ^ 1)
      );
      const loader = createArtifactLoader({ protocol: PROTOCOL_VERSION });
      await expect(loader.loadArtifacts("withdraw")).rejects.toThrow(
        "Integrity check"
      );
      pub.files.set(path, original);
      await expect(loader.loadArtifacts("withdraw")).resolves.toHaveProperty(
        "wasm"
      );
    }
  );

  it("bounds streamed file sizes and rejects truncated files", async () => {
    for (const delta of [-1, 1]) {
      const pub = published();
      pub.manifest.circuits.withdraw.wasm.bytes += delta;
      await expect(
        createArtifactLoader({ protocol: PROTOCOL_VERSION }).loadArtifacts(
          "withdraw"
        )
      ).rejects.toThrow(/byte length/);
    }
  });

  it("rejects malformed manifests, oversized entries and wrong public signal counts", async () => {
    const changes = [
      (m: any) => {
        m.circuits.withdraw.nPublic = 4;
      },
      (m: any) => {
        m.circuits.withdraw.wasm.bytes = 2 ** 40;
      },
      (m: any) => {
        m.circuits.withdraw.zkey.sha256 = "bad";
      },
    ];
    for (const change of changes) {
      const pub = published();
      change(pub.manifest);
      await expect(
        createArtifactLoader({ protocol: PROTOCOL_VERSION }).loadArtifacts(
          "withdraw"
        )
      ).rejects.toThrow();
      expect(pub.fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it("rejects a wrong verification-key layout even if its manifest digest matches", async () => {
    const pub = published();
    const key = text({ protocol: "groth16", curve: "bn128", nPublic: 4 });
    pub.files.set("/zk/withdraw.vkey.json", key);
    pub.manifest.circuits.withdraw.vkey = {
      path: "withdraw.vkey.json",
      bytes: key.length,
      sha256: sha(key),
    };
    await expect(
      createArtifactLoader({ protocol: PROTOCOL_VERSION }).loadArtifacts(
        "withdraw"
      )
    ).rejects.toThrow("verification-key protocol");
    expect(pub.fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not keep a rejected manifest cached across a corrected retry", async () => {
    const pub = published();
    const loader = createArtifactLoader({ protocol: PROTOCOL_VERSION });
    pub.manifest.protocol = V2_PROTOCOL;
    await expect(loader.loadArtifacts("withdraw")).rejects.toThrow();
    pub.manifest.protocol = PROTOCOL_VERSION;
    await expect(loader.loadArtifacts("withdraw")).resolves.toHaveProperty(
      "zkey"
    );
  });

  it("copies key pins so later caller mutations cannot change the loader's binding", async () => {
    const pub = published();
    const pins = { ...pub.pins };
    const loader = createArtifactLoader({
      protocol: PROTOCOL_VERSION,
      vkeySha256: pins,
    });
    pins.withdraw = "f".repeat(64);
    await expect(loader.loadArtifacts("withdraw")).resolves.toHaveProperty(
      "wasm"
    );
  });

  it("does not allow validated manifest paths to be changed after the protocol check", async () => {
    published();
    const loader = createArtifactLoader({ protocol: PROTOCOL_VERSION });
    const manifest = await loader.loadManifest();
    expect(() => {
      manifest.circuits.withdraw.wasm.path = "../changed.wasm";
    }).toThrow();
    await expect(loader.loadArtifacts("withdraw")).resolves.toHaveProperty(
      "wasm"
    );
  });
});

class MemoryArtifactCache {
  readonly entries = new Map<string, Response>();
  get = vi.fn(async (key: string) => this.entries.get(key)?.clone());
  put = vi.fn(async (key: string, response: Response) => {
    this.entries.set(key, response.clone());
  });
  delete = vi.fn(async (key: string) => {
    this.entries.delete(key);
  });
}

describe("verified artifact cache across loader sessions", () => {
  it("reuses public files after a reload while fetching and validating the manifest again", async () => {
    const pub = published();
    const cache = new MemoryArtifactCache();
    const binding = { protocol: PROTOCOL_VERSION, vkeySha256: pub.pins };
    const original = await createArtifactLoader(
      binding,
      pub.fetcher,
      cache
    ).loadArtifacts("withdraw");
    expect(cache.entries.size).toBe(3);
    pub.fetcher.mockClear();
    const progress = vi.fn();
    const reused = await createArtifactLoader(
      binding,
      pub.fetcher,
      cache
    ).loadArtifacts("withdraw", progress);
    expect(reused).toEqual(original);
    expect(pub.fetcher.mock.calls.map(([path]) => path)).toEqual([
      "/zk/manifest.json",
    ]);
    expect(progress).toHaveBeenCalledWith({
      file: "withdraw.zkey",
      loaded: original.zkey.length,
      total: original.zkey.length,
    });
    expect(
      [...cache.entries.keys()].every(
        key =>
          key.includes(PROTOCOL_VERSION) &&
          key.includes(sha(text(pub.manifest)))
      )
    ).toBe(true);
  });

  it.each(["corrupt", "truncated", "oversized"])(
    "evicts a %s cache entry and downloads a verified replacement",
    async damage => {
      const pub = published();
      const cache = new MemoryArtifactCache();
      const binding = { protocol: PROTOCOL_VERSION, vkeySha256: pub.pins };
      await createArtifactLoader(binding, pub.fetcher, cache).loadArtifacts(
        "withdraw"
      );
      const key = [...cache.entries.keys()].find(key =>
        key.endsWith("/withdraw.zkey")
      )!;
      const original = pub.files.get("/zk/withdraw.zkey")!;
      const damaged =
        damage === "corrupt"
          ? original.map(byte => byte ^ 1)
          : damage === "truncated"
            ? original.slice(1)
            : new Uint8Array(original.length + 1);
      cache.entries.set(key, new Response(damaged));
      pub.fetcher.mockClear();
      const restored = await createArtifactLoader(
        binding,
        pub.fetcher,
        cache
      ).loadArtifacts("withdraw");
      expect(restored.zkey).toEqual(original);
      expect(cache.delete).toHaveBeenCalledWith(key);
      expect(pub.fetcher.mock.calls.map(([path]) => path)).toEqual([
        "/zk/manifest.json",
        "/zk/withdraw.zkey",
      ]);
    }
  );

  it("fails closed when both the cache and download are corrupt, keeping the failed bytes out of storage", async () => {
    const pub = published();
    const cache = new MemoryArtifactCache();
    const binding = { protocol: PROTOCOL_VERSION, vkeySha256: pub.pins };
    await createArtifactLoader(binding, pub.fetcher, cache).loadArtifacts(
      "withdraw"
    );
    const key = [...cache.entries.keys()].find(key =>
      key.endsWith("/withdraw.vkey.json")
    )!;
    const bad = pub.files.get("/zk/withdraw.vkey.json")!.map(byte => byte ^ 1);
    cache.entries.set(key, new Response(bad));
    pub.files.set("/zk/withdraw.vkey.json", bad);
    pub.fetcher.mockClear();
    await expect(
      createArtifactLoader(binding, pub.fetcher, cache).loadArtifacts(
        "withdraw"
      )
    ).rejects.toThrow("Integrity check");
    expect(cache.entries.has(key)).toBe(false);
    expect(pub.fetcher.mock.calls.map(([path]) => path)).toEqual([
      "/zk/manifest.json",
      "/zk/withdraw.vkey.json",
    ]);
  });

  it("keeps verified network loading available if cache reads or writes fail", async () => {
    const pub = published();
    const cache = new MemoryArtifactCache();
    cache.get.mockRejectedValue(new Error("storage disabled"));
    cache.put.mockRejectedValue(new Error("quota"));
    await expect(
      createArtifactLoader(
        { protocol: PROTOCOL_VERSION },
        pub.fetcher,
        cache
      ).loadArtifacts("withdraw")
    ).resolves.toHaveProperty("zkey");
    expect(pub.fetcher).toHaveBeenCalledTimes(4);
  });

  it("cannot bypass a changed manifest or deployment pin with files from a previous session", async () => {
    const pub = published();
    const cache = new MemoryArtifactCache();
    await createArtifactLoader(
      { protocol: PROTOCOL_VERSION, vkeySha256: pub.pins },
      pub.fetcher,
      cache
    ).loadArtifacts("withdraw");
    cache.get.mockClear();
    await expect(
      createArtifactLoader(
        {
          protocol: PROTOCOL_VERSION,
          vkeySha256: { ...pub.pins, withdraw: "f".repeat(64) },
        },
        pub.fetcher,
        cache
      ).loadArtifacts("withdraw")
    ).rejects.toThrow("pool deployment");
    expect(cache.get).not.toHaveBeenCalled();
    pub.manifest.builtAt = "2026-11-23T00:00:00Z";
    pub.fetcher.mockClear();
    await createArtifactLoader(
      { protocol: PROTOCOL_VERSION, vkeySha256: pub.pins },
      pub.fetcher,
      cache
    ).loadArtifacts("withdraw");
    expect(pub.fetcher).toHaveBeenCalledTimes(4);
    expect(cache.entries.size).toBe(6);
  });

  it("isolates final ETH and ERC-20 protocols and distinct release identities", async () => {
    const { V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL, protocolDefinition } =
      await import("../../shared/privacy/protocols");
    const cache = new MemoryArtifactCache();
    for (const [protocol, releaseId] of [
      [V2_ETH_PROTOCOL, "a".repeat(64)],
      [V2_ERC20_PROTOCOL, "b".repeat(64)],
      [V2_ETH_PROTOCOL, "c".repeat(64)],
    ] as const) {
      const pub = published();
      const base = protocolDefinition(protocol).artifactBase + "/" + releaseId;
      const manifest = {
        ...pub.manifest,
        protocol,
        releaseId,
        status: "ceremony-verified",
        productionReady: false,
      };
      const fetcher = vi.fn(async (path: string) => {
        if (path === base + "/manifest.json") return Response.json(manifest);
        const file = pub.files.get(path.replace(base, "/zk"));
        return file
          ? new Response(file.slice())
          : new Response(null, { status: 404 });
      });
      await createArtifactLoader(
        {
          protocol,
          releaseId,
          manifestSha256: sha(text(manifest)),
          vkeySha256: pub.pins,
        },
        fetcher,
        cache
      ).loadArtifacts("commitment");
      expect(fetcher).toHaveBeenCalledTimes(4);
      expect(
        [...cache.entries.keys()].some(key =>
          key.includes(`${protocol}/${releaseId}/`)
        )
      ).toBe(true);
    }
    expect(cache.entries.size).toBe(9);
  });
});
