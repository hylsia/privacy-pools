import { describe, it, expect, vi } from "vitest";
import { assessHealth } from "./health";
import type { ASPStatusAnswer } from "../../shared/privacy/api";
import { loadRuntimeSecrets } from "../_core/runtimeSecrets";
import { securityHeaders } from "../_core/securityHeaders";
import fs from "node:fs";
const answer = (due: boolean, canPublish = true, running = true) =>
  ({
    pools: [
      {
        chainId: 46630,
        pool: "0x1111111111111111111111111111111111111111",
        canPublish,
        screening: {
          rootDue: due,
          exclusions: "ok",
          autoPublish: { running, seconds: 600 },
        },
      },
    ],
    unavailable: [],
  }) as unknown as ASPStatusAnswer;
describe("hosting readiness, no transaction path", () => {
  it("keeps canonical and legacy certificate routes unindexed, uncached and without referrers", () => {
    for (const path of [
      "/pools/funds-origin",
      "/pools/funds-origin/",
      "/pools/funds-origin/create",
      "/create-origin",
      "/verify-origin",
    ]) {
      const headers = new Map<string, string>();
      securityHeaders(true)(
        { path } as never,
        {
          setHeader: (key: string, value: string) => headers.set(key, value),
        } as never,
        vi.fn()
      );
      expect(headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(headers.get("Cache-Control")).toBe("no-store");
      expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    }
    const hosting = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
    for (const source of [
      "/pools/funds-origin/:path*",
      "/:page(create-origin|verify-origin)",
    ]) {
      const rule = hosting.headers.find(
        (entry: { source: string }) => entry.source === source
      );
      expect(rule.headers).toEqual(
        expect.arrayContaining([
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ])
      );
    }
  });
  it("keeps manual publisher traffic available while reporting the due wallet action", () => {
    const manual = answer(true, false, false);
    manual.pools[0].chainId = 1;
    Object.assign(manual.pools[0].screening!, {
      publicationMode: "wallet",
      walletPublishable: true,
    });
    expect(assessHealth(manual, 0).ok).toBe(true);
    const waiting = assessHealth(manual, 1_300_000);
    expect(waiting.ok).toBe(true);
    expect(waiting.pools[0]).toMatchObject({
      walletPublicationDue: true,
      problems: [],
    });
    manual.pools[0].screening!.walletPublishable = false;
    expect(assessHealth(manual, 1_300_001).ok).toBe(false);
  });
  it("does not flag old roots when there is nothing to publish; monitors due work and RPC failure", () => {
    expect(assessHealth(answer(false, false, false), 0).ok).toBe(true);
    expect(assessHealth(answer(true, false), 0).pools[0].problems).toContain(
      "publisher_unavailable"
    );
    expect(
      assessHealth(answer(true, true), 1_200_001).pools[0].problems
    ).toContain("eligible_root_overdue");
    expect(assessHealth(answer(false), 1_200_002).ok).toBe(true);
    expect(
      assessHealth({
        pools: [],
        unavailable: [{ chainId: 46630 }],
      } as ASPStatusAnswer).ok
    ).toBe(false);
    expect(
      assessHealth(answer(true, true, false), 1_200_003).pools[0].problems
    ).toContain("publisher_schedule_off");
  });
  it("loads only service signer files and reports names without secret contents or paths", () => {
    const env = {
      PRIVACY_RELAYER_PRIVATE_KEY_FILE: "/secret/relayer",
      PRIVACY_DEPLOYER_PRIVATE_KEY_FILE: "/secret/owner",
    };
    const read = vi.fn(() => `0x${"01".repeat(32)}\n`);
    loadRuntimeSecrets(env, read);
    expect(read).toHaveBeenCalledTimes(1);
    expect(Object.keys(env)).toContain("PRIVACY_RELAYER_PRIVATE_KEY");
    expect(() => loadRuntimeSecrets(env, read)).toThrow(
      "Configure only PRIVACY_RELAYER_PRIVATE_KEY or PRIVACY_RELAYER_PRIVATE_KEY_FILE"
    );
    expect(() =>
      loadRuntimeSecrets(
        { PRIVACY_ASP_POSTMAN_PRIVATE_KEY_FILE: "/private/location" },
        () => {
          throw new Error("secret contents");
        }
      )
    ).toThrow(
      /^Cannot load valid service secret from PRIVACY_ASP_POSTMAN_PRIVATE_KEY_FILE$/
    );
  });
  it("sets headers for WASM, workers, injected wallets and explicitly configured HTTPS RPC/relayers", () => {
    const headers = new Map<string, string>();
    const next = vi.fn();
    securityHeaders(true)(
      {} as never,
      { setHeader: (k: string, v: string) => headers.set(k, v) } as never,
      next
    );
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(headers.get("Content-Security-Policy")).toContain(
      "'wasm-unsafe-eval'"
    );
    expect(headers.get("Content-Security-Policy")).toContain(
      "worker-src 'self' blob:"
    );
    expect(headers.get("Content-Security-Policy")).toContain(
      "connect-src 'self' https:"
    );
    expect(next).toHaveBeenCalledOnce();
  });

  it("loads stablecoin service files into their exact asset and chain namespace", () => {
    const env: NodeJS.ProcessEnv = {
      PRIVACY_RELAYER_PRIVATE_KEY_1_USDC_FILE: "/secrets/usdc-relayer",
      PRIVACY_RELAYER_PRIVATE_KEY_4663_USDG_FILE: "/secrets/usdg-relayer",
      PRIVACY_POOL_OWNER_PRIVATE_KEY_FILE: "/secrets/owner",
      PRIVACY_RELAYER_PRIVATE_KEY_1_OTHER_FILE: "/secrets/unsupported",
    };
    const read = vi.fn(() => `0x${"01".repeat(32)}`);
    loadRuntimeSecrets(env, read);
    expect(read).toHaveBeenCalledTimes(2);
    expect(env.PRIVACY_RELAYER_PRIVATE_KEY_1_USDC).toBeDefined();
    expect(env.PRIVACY_RELAYER_PRIVATE_KEY_4663_USDG).toBeDefined();
    expect(env.PRIVACY_RELAYER_PRIVATE_KEY_1).toBeUndefined();
    expect(env.PRIVACY_RELAYER_PRIVATE_KEY_4663).toBeUndefined();
    expect(env.PRIVACY_POOL_OWNER_PRIVATE_KEY).toBeUndefined();
    expect(() => loadRuntimeSecrets(env, read)).toThrow(
      "Configure only PRIVACY_RELAYER_PRIVATE_KEY_1_USDC or PRIVACY_RELAYER_PRIVATE_KEY_1_USDC_FILE"
    );
  });

  it("marks funding pages as private for indexing on the Node host", () => {
    const headers = new Map<string, string>();
    securityHeaders(true)(
      { path: "/pools/private-fund" } as never,
      {
        setHeader: (key: string, value: string) => headers.set(key, value),
      } as never,
      vi.fn()
    );
    expect(headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
});
