/** Recipient-triggered message signing only. Never sends a transaction or uses an application service key. */
import { type Hex, type EIP1193Provider } from "viem";
import {
  attachOriginSignature,
  originAssert,
  originTypedData,
  OriginError,
  validateOriginChallenge,
  verifyOriginAttestation,
  type OriginUnsignedCertificate,
} from "@shared/privacy/originCertificate";

export async function signOriginCertificate(
  certificate: OriginUnsignedCertificate,
  provider: EIP1193Provider,
  session?: { connectedAddress?: string; assertCurrent?: () => void }
) {
  try {
    validateOriginChallenge(certificate.attestation.challenge);
    const chain = await provider.request({ method: "eth_chainId" });
    originAssert(
      Number(chain) === 1,
      "Select Ethereum Mainnet in the recipient wallet before signing."
    );
    session?.assertCurrent?.();
    const accounts = await provider.request({
      method: session ? "eth_accounts" : "eth_requestAccounts",
    });
    session?.assertCurrent?.();
    const recipient = certificate.payload.withdrawal.recipient;
    if (session)
      originAssert(
        accounts[0]?.toLowerCase() ===
          session.connectedAddress?.toLowerCase() &&
          accounts[0]?.toLowerCase() === recipient,
        "Select the withdrawal recipient in your connected wallet before signing."
      );
    originAssert(
      accounts.some(a => a.toLowerCase() === recipient),
      "Select the withdrawal recipient account. The depositor or a Safe owner's account cannot substitute for the recipient."
    );
    const data = originTypedData(certificate);
    const typed = {
      ...data,
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "salt", type: "bytes32" },
        ],
        ...data.types,
      },
    };
    session?.assertCurrent?.();
    const signature = (await provider.request({
      method: "eth_signTypedData_v4",
      params: [
        recipient,
        JSON.stringify(typed, (_key, value) =>
          typeof value === "bigint" ? value.toString() : value
        ),
      ],
    })) as Hex;
    session?.assertCurrent?.();
    const signed = attachOriginSignature(certificate, signature);
    await verifyOriginAttestation(signed, certificate.attestation.challenge);
    return signed;
  } catch (e) {
    if (e instanceof OriginError) throw e;
    throw new OriginError(
      "failed",
      "The recipient wallet did not provide a supported signature. No transaction was requested."
    );
  }
}
