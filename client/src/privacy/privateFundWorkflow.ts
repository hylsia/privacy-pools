import { isAddress, zeroAddress } from "viem";

export type FundingAction = "deposit" | "fund";

/** A relay setting is not private if its actual signing wallet is a known source. */
export function privateFundingRelayerBlocker(
  relayer: string | null | undefined,
  sourceAddresses: ReadonlySet<string>
): string | null {
  if (!relayer || !isAddress(relayer) || relayer.toLowerCase() === zeroAddress)
    return "Private Fund requires a valid relayer signing wallet. Nothing was sent.";
  if ([...sourceAddresses].some(source => source.toLowerCase() === relayer.toLowerCase()))
    return "The quoted relayer is your connected wallet or a known deposit wallet. Choose another relayer to avoid exposing the funding source.";
  return null;
}

/** A minimal public-data check, not a guarantee against timing, amount, IP or off-chain correlation. */
export function privateFundingCoverSize(
  deposits: readonly { value: bigint; own?: boolean; exited?: boolean }[],
  members: ReadonlySet<number>,
  amount: bigint
): number {
  if (amount <= 0n) return 0;
  return deposits.reduce(
    (count, deposit, index) =>
      count +
      (members.has(index) &&
      !deposit.own &&
      !deposit.exited &&
      deposit.value >= amount
        ? 1
        : 0),
    0
  );
}

export function privateFundingPrivacyBlocker(options: {
  cover: number | null;
  destination: string;
  sourceAddresses: ReadonlySet<string>;
  eligibilityPending?: boolean;
  relayer?: string | null;
  bridgeRecipient?: string;
}): string | null {
  const destination = options.destination.toLowerCase();
  if (
    destination &&
    [...options.sourceAddresses].some(
      address => address.toLowerCase() === destination
    )
  ) {
    return "Use a Polymarket account wallet that is not your connected wallet or a known deposit wallet. Reusing it would expose the funding link.";
  }
  if (options.relayer !== undefined) {
    const problem = privateFundingRelayerBlocker(options.relayer, options.sourceAddresses);
    if (problem) return problem;
  }
  if (options.bridgeRecipient && [...options.sourceAddresses].some(
    source => source.toLowerCase() === options.bridgeRecipient!.toLowerCase()
  )) {
    return "The bridge recipient is a connected or known deposit wallet. Review a different funding route before sending.";
  }
  if (options.cover === null)
    return options.eligibilityPending
      ? "Other eligible cover can be verified after a published ASP root includes your note. Your own deposits do not count as cover."
      : "Checking other eligible deposits before private funding.";
  if (!Number.isSafeInteger(options.cover) || options.cover < 1) {
    return "Private Fund needs another eligible participant whose deposit can cover this amount. Wait for more participants or reduce the amount.";
  }
  return null;
}

/** A source-wallet transaction exposes the gas payer; Private Fund must never silently use that route. */
export function requirePrivateFundingRelayer(via: "relayer" | "self"): void {
  if (via !== "relayer")
    throw new Error(
      "Private Fund requires a relayer. Your source wallet must not submit the withdrawal."
    );
}

/** Existing notes can be spent without another deposit; a new deposit still requires a verified backup. */
export function defaultFundingAction(hasUnspentNotes: boolean): FundingAction {
  return hasUnspentNotes ? "fund" : "deposit";
}

export function fundingDepositStage(vault: {
  status: string;
  backupVerified: boolean;
}): "unlock" | "backup" | "deposit" {
  if (vault.status !== "unlocked") return "unlock";
  return vault.backupVerified ? "deposit" : "backup";
}
