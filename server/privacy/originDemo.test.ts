import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Router } from "wouter";
import {
  checkDemoReceipt,
  createDemoReceipt,
  ORIGIN_DEMO_NOTICE,
} from "../../shared/privacy/originDemo";
import {
  createOriginChallenge,
  parseOriginCertificate,
} from "../../shared/privacy/originCertificate";
import FundsOrigin from "../../client/src/pages/FundsOrigin";

describe("wallet-free Funds Origin educational walkthrough", () => {
  it("matches the independently retained challenge, rejecting mismatch, alteration and expiry", () => {
    const now = 1_800_000_000;
    const challenge = createOriginChallenge("demo-verifier", now);
    const receipt = createDemoReceipt(challenge);
    expect(() => checkDemoReceipt(receipt, challenge, now + 60)).not.toThrow();
    expect(() =>
      checkDemoReceipt(
        receipt,
        createOriginChallenge("demo-verifier", now),
        now
      )
    ).toThrow("match");
    expect(() =>
      checkDemoReceipt(receipt, { ...challenge, verifierId: "another" }, now)
    ).toThrow("match");
    expect(() => checkDemoReceipt(receipt, challenge, now + 900)).toThrow(
      "expired"
    );
    expect(() =>
      checkDemoReceipt({ ...receipt, amount: "500.00" }, challenge, now)
    ).toThrow();
  });
  it("never accepts an educational receipt as a real certificate", () => {
    const receipt = createDemoReceipt(createOriginChallenge("demo-verifier"));
    expect(() => parseOriginCertificate(receipt)).toThrow();
    expect(receipt.evidence).toBe("illustrated-only");
    expect(JSON.stringify(receipt)).not.toContain("signature");
  });
  it("labels the fictional example and explains its boundaries before interaction", () => {
    const html = renderToStaticMarkup(
      createElement(
        Router,
        { ssrPath: "/funds-origin" },
        createElement(FundsOrigin)
      )
    );
    expect(html).toContain(ORIGIN_DEMO_NOTICE);
    for (const text of [
      "1. Create a challenge",
      "2. Share with the recipient",
      "3. Check the sample",
      "not a guarantee of clean or legal funds",
      "Open real verifier",
    ])
      expect(html).toContain(text);
    const app = readFileSync("client/src/App.tsx", "utf8");
    const areas = app.slice(app.indexOf("export function WalletAreas"));
    expect(areas.indexOf("return <FundsOrigin />")).toBeLessThan(
      areas.indexOf("return <HylsiaArea />")
    );
    const source = readFileSync("client/src/pages/FundsOrigin.tsx", "utf8");
    expect(source).not.toMatch(
      /\bfetch\s*\(|useAccount|usePrivacy|trpc\.|localStorage|trackPageView/
    );
  });
  it("puts real challenge generation and sharing before certificate import in reading order", () => {
    const source = readFileSync(
      "client/src/pages/OriginCertificate.tsx",
      "utf8"
    );
    expect(source.indexOf('id="origin-challenge"')).toBeLessThan(
      source.indexOf('id="origin-share"')
    );
    expect(source.indexOf('id="origin-share"')).toBeLessThan(
      source.indexOf('id="origin-certificate"')
    );
    expect(source).toContain("Advanced: choose an archival Ethereum RPC");
    expect(source).toContain(
      "Do not use the uploaded certificate as the source"
    );
  });
});
