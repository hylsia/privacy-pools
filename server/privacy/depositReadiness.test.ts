import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DepositReadiness, {
  publicationReadiness,
} from "../../client/src/components/privacy/DepositReadiness";
import type { ASPStatusState } from "../../client/src/privacy/publicData";

function status(
  patch: Record<string, unknown> = {},
  canPublish = false
): ASPStatusState {
  return {
    status: "ready",
    entry: { canPublish },
    screening: {
      publicationMode: "wallet",
      walletPublishable: true,
      exclusions: "none",
      confirmations: 12,
      delaySeconds: 3600,
      autoPublish: { running: false, seconds: 60 },
      ...patch,
    },
  } as ASPStatusState;
}
describe("deposit decision separates deposit, screening, root publication and gas submission", () => {
  it("reports manual wallet publication even without a server signer", () => {
    expect(publicationReadiness(status())).toMatchObject({
      label: "Manual approval required",
    });
    const html = renderToStaticMarkup(
      createElement(DepositReadiness, {
        ready: true,
        closed: false,
        status: status(),
        delaySeconds: 3600,
        confirmations: 12,
        services: {
          status: "ready",
          relayerAvailable: false,
          relayerBlock: null,
          aspCanPublish: false,
          aspPublishBlock: "no_key",
        },
      })
    );
    for (const text of [
      "Pool deposits: Open",
      "waiting for root inclusion",
      "12",
      "at least 1 hour",
      "Eligible does not mean included",
      "Manual approval required",
      "Relayer: Unavailable",
      "pay your own gas with ETH",
      "does not bypass screening",
      "original depositor wallet",
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("Private withdrawal: ready");
  });
  it("does not report automation as ready from stale, failed or merely submitted worker telemetry", () => {
    const worker = {
      version: 1,
      chainId: 1,
      pool: `0x${"1".repeat(40)}`,
      publisher: `0x${"2".repeat(40)}`,
      intervalSeconds: 60,
      checkedAt: Date.now(),
      outcome: "posted",
      lastSubmittedAt: Date.now(),
      txHash: `0x${"3".repeat(64)}`,
    };
    const good = publicationReadiness(
      status({ automation: { state: "verified", worker } })
    );
    expect(good.label).toBe("Automatic publisher");
    expect(good.detail).toContain("confirmed transaction");
    for (const automation of [
      { state: "stale" },
      {
        state: "verified",
        worker: { ...worker, checkedAt: Date.now() - 600_000 },
      },
      { state: "verified", worker: { ...worker, outcome: "failed" } },
    ])
      expect(publicationReadiness(status({ automation })).label).toBe(
        "Publisher needs attention"
      );
  });
  it("policy pause overrides a schedule and unknown status does not infer manual availability", () => {
    expect(
      publicationReadiness(
        status({ exclusions: "invalid", autoPublish: { running: true } }, true)
      ).label
    ).toBe("Paused");
    expect(
      publicationReadiness({
        status: "unavailable",
        entry: null,
        screening: null,
      }).label
    ).toBe("Unknown");
    expect(
      publicationReadiness(
        status(
          { publicationMode: "server", autoPublish: { running: true } },
          true
        )
      ).label
    ).toBe("Automatic publisher");
    expect(
      publicationReadiness(status({ publicationMode: "server" }, true)).label
    ).toBe("Publication on request");
  });
});
