import { describe, expect, it, vi } from "vitest";
import {
  privateFundingCoverSize,
  privateFundingPrivacyBlocker,
  defaultFundingAction,
  fundingDepositStage,
  privateFundingRelayerBlocker,
} from "../../client/src/privacy/privateFundWorkflow";
import { submitReviewedWithdrawal } from "../../client/src/privacy/submissionGuard";

describe("Private Fund minimum privacy conditions", () => {
  it("rejects a relayer that signs with a known source wallet despite valid cover", () => {
    const source = "0x" + "ab".repeat(20);
    const other = "0x" + "cd".repeat(20);
    const sources = new Set([source.toUpperCase()]);
    expect(privateFundingRelayerBlocker(source, sources)).toContain("quoted relayer");
    expect(privateFundingPrivacyBlocker({ cover: 10, destination: other, relayer: source, sourceAddresses: sources })).toContain("quoted relayer");
    expect(privateFundingPrivacyBlocker({ cover: 10, destination: other, relayer: other, bridgeRecipient: source, sourceAddresses: sources })).toContain("bridge recipient");
    expect(privateFundingRelayerBlocker(other, sources)).toBeNull();
    for (const invalid of [null, undefined, "bad", "0x" + "00".repeat(20)])
      expect(privateFundingRelayerBlocker(invalid, sources)).not.toBeNull();
  });
  it("stops before broadcast if a source wallet becomes the relayer during final checks", async () => {
    const source = "0x" + "ab".repeat(20);
    const send = vi.fn();
    await expect(submitReviewedWithdrawal({
      context: {} as any,
      assertSession: () => {
        const problem = privateFundingRelayerBlocker(source, new Set([source]));
        if (problem) throw new Error(problem);
      },
      send,
    })).rejects.toThrow("quoted relayer");
    expect(send).not.toHaveBeenCalled();
  });
  it("does not count own, exited, excluded or too-small deposits as cover", () => {
    const rows = [
      { value: 100n, own: true },
      { value: 100n, exited: true },
      { value: 100n },
      { value: 9n },
      { value: 10n },
    ];
    expect(privateFundingCoverSize(rows, new Set([0, 1, 3]), 10n)).toBe(0);
    expect(privateFundingCoverSize(rows, new Set([0, 1, 3, 4]), 10n)).toBe(1);
    expect(privateFundingCoverSize(rows, new Set([2, 4]), 10n)).toBe(2);
    expect(privateFundingCoverSize(rows, new Set([2, 4]), 11n)).toBe(1);
  });
  it.each([null, 0, -1, NaN, Infinity, 0.5])(
    "waits when verified cover is %s",
    cover => {
      expect(
        privateFundingPrivacyBlocker({
          cover,
          destination: "",
          sourceAddresses: new Set(),
        })
      ).not.toBeNull();
    }
  );
  it("rejects known source-wallet reuse independently of the cover count", () => {
    const address = "0x" + "ab".repeat(20);
    expect(
      privateFundingPrivacyBlocker({
        cover: 10,
        destination: address.toUpperCase(),
        sourceAddresses: new Set([address]),
      })
    ).toContain("Reusing it");
    expect(
      privateFundingPrivacyBlocker({
        cover: 1,
        destination: "0x" + "cd".repeat(20),
        sourceAddresses: new Set([address]),
      })
    ).toBeNull();
  });
  it("explains unverified cover during screening without treating a pending note as ready", () => {
    const waiting = {
      cover: null,
      destination: "0x" + "cd".repeat(20),
      sourceAddresses: new Set<string>(),
      eligibilityPending: true,
    };
    expect(privateFundingPrivacyBlocker(waiting)).toContain("after a published ASP root includes your note");
    expect(privateFundingPrivacyBlocker(waiting)).toContain("Your own deposits do not count");
    expect(privateFundingPrivacyBlocker({ ...waiting, cover: 0 })).toContain("another eligible participant");
    const knownSource = waiting.destination.toLowerCase();
    expect(privateFundingPrivacyBlocker({ ...waiting, sourceAddresses: new Set([knownSource]) })).toContain("Reusing it");
  });
  it("refuses before broadcast when the final check loses its cover", async () => {
    const send = vi.fn();
    let cover = 1;
    const beforeSubmit = async () => {
      await Promise.resolve();
      cover = 0;
      const problem = privateFundingPrivacyBlocker({
        cover,
        destination: "",
        sourceAddresses: new Set(),
      });
      if (problem) throw new Error(problem);
    };
    await expect(
      submitReviewedWithdrawal({
        context: {
          chainId: 1,
          pool: "0x" + "11".repeat(20),
          recipient: "0x" + "22".repeat(20),
          amountWei: 10n,
          feeWei: 1n,
          via: "relayer",
        },
        beforeSubmit,
        assertSession: () => {},
        send,
      } as any)
    ).rejects.toThrow("another eligible participant");
    expect(send).not.toHaveBeenCalled();
  });
  it("keeps the ordinary withdrawal path available without private-funding policy", async () => {
    const send = vi.fn(async () => "sent");
    expect(
      await submitReviewedWithdrawal({
        context: {} as any,
        assertSession: () => {},
        send,
      })
    ).toBe("sent");
  });
  it("spends existing notes directly and requires backup verification for a new deposit", () => {
    expect(defaultFundingAction(true)).toBe("fund");
    expect(defaultFundingAction(false)).toBe("deposit");
    expect(
      fundingDepositStage({ status: "locked", backupVerified: true })
    ).toBe("unlock");
    expect(
      fundingDepositStage({ status: "unlocked", backupVerified: false })
    ).toBe("backup");
    expect(
      fundingDepositStage({ status: "unlocked", backupVerified: true })
    ).toBe("deposit");
  });
});
