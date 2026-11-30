import { createECDH, hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  bytesToHex,
  getAddress,
  hexToBytes,
  keccak256,
  toHex,
  zeroAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  computeStealthPrivateKey,
  decodeStealthMetadata,
  deriveStealthKeys,
  encodeStealthMetadata,
  generateStealthDestination,
  matchesStealthDestination,
  metaAddressFromKeys,
  parseStealthMetaAddress,
  parseStealthPaymentPacket,
  stealthMetaAddressFromInput,
  stealthPaymentPacket,
  stealthReceiveLink,
  STEALTH_USDC,
} from "../../shared/privacy/stealth";

const scalar = (value: bigint) => toHex(value, { size: 32 });
const meta =
  "st:eth:0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f8179802c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5";
const keys = { spending: scalar(1n), viewing: scalar(2n), metaAddress: meta };
const packet = () =>
  stealthPaymentPacket(generateStealthDestination(meta, scalar(3n)));

describe("ERC-5564 scheme 1 cryptography and public payment format", () => {
  it("matches an independent OpenSSL/secp256k1 known-answer vector with compressed shared-point hashing", () => {
    const point = (secret: bigint, compressed = true) => {
      const ecdh = createECDH("secp256k1");
      ecdh.setPrivateKey(Buffer.from(hexToBytes(scalar(secret))));
      return ecdh.getPublicKey(
        undefined,
        compressed ? "compressed" : "uncompressed"
      );
    };
    const sharedHash = keccak256(point(6n)); // viewing=2, ephemeral=3; independent OpenSSL point multiplication.
    expect(sharedHash).toBe(
      "0xcd36b55d26196fc0b96312b01dd978fc5e380c8afeab49aae283f0ca6a814ff4"
    );
    const secret = BigInt(sharedHash) + 1n;
    const expected = getAddress(
      `0x${keccak256(point(secret, false).subarray(1)).slice(-40)}`
    );
    const destination = generateStealthDestination(meta, scalar(3n));
    expect(destination.address).toBe(expected);
    expect(destination.address.toLowerCase()).toBe(
      "0x7f7d3bae345ae700dcda65d1b1f98f43835a17c4"
    );
    expect(destination.ephemeralPublicKey).toBe(bytesToHex(point(3n)));
    expect(destination.viewTag).toBe("0xcd");
    expect(computeStealthPrivateKey(keys, destination)).toBe(scalar(secret));
    expect(metaAddressFromKeys(keys.spending, keys.viewing)).toBe(meta);
  });
  it("derives independent keys reproducibly with versioned HKDF domains", () => {
    const seed = new Uint8Array(32).fill(11),
      derived = deriveStealthKeys(seed);
    expect(derived.spending).toBe(
      bytesToHex(
        new Uint8Array(
          hkdfSync("sha256", seed, "hylsia-stealth:v1", "spending:0", 32)
        )
      )
    );
    expect(derived.viewing).toBe(
      bytesToHex(
        new Uint8Array(
          hkdfSync("sha256", seed, "hylsia-stealth:v1", "viewing:0", 32)
        )
      )
    );
    expect(derived.spending).not.toBe(derived.viewing);
    expect(() => deriveStealthKeys(new Uint8Array(31))).toThrow();
  });
  it("recovers many independently generated payments and rejects full-address or profile substitutions", () => {
    const receiver = deriveStealthKeys(new Uint8Array(32).fill(17));
    const other = deriveStealthKeys(new Uint8Array(32).fill(18));
    const addresses = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const destination = generateStealthDestination(receiver.metaAddress);
      addresses.add(destination.address);
      expect(matchesStealthDestination(receiver, destination)).toBe(true);
      expect(
        privateKeyToAccount(computeStealthPrivateKey(receiver, destination))
          .address
      ).toBe(destination.address);
      expect(matchesStealthDestination(other, destination)).toBe(false);
      expect(() =>
        computeStealthPrivateKey(receiver, {
          ...destination,
          address: privateKeyToAccount(scalar(123n)).address,
        })
      ).toThrow();
      expect(
        matchesStealthDestination(receiver, {
          ...destination,
          viewTag: destination.viewTag === "0xff" ? "0x00" : "0xff",
        })
      ).toBe(false);
    }
    expect(addresses.size).toBe(20);
  });
  it("rejects invalid points, scalars and wrong-network meta-addresses", () => {
    for (const value of [
      meta.replace("st:eth:", "st:xmr:"),
      meta.slice(0, -2),
      "st:eth:0x" + "02" + "ff".repeat(32) + meta.slice(-66),
      meta.replace("0x02", "0x04"),
    ])
      expect(() => parseStealthMetaAddress(value)).toThrow();
    for (const secret of [scalar(0n), scalar(2n ** 256n - 1n), "0x01" as Hex])
      expect(() => generateStealthDestination(meta, secret)).toThrow();
  });
  it("accepts only unambiguous public-fragment receive links", () => {
    const link = stealthReceiveLink("https://hylsia.example", meta);
    expect(new URL(link).search).toBe("");
    expect(stealthMetaAddressFromInput(link)).toBe(meta);
    expect(stealthMetaAddressFromInput(meta)).toBe(meta);
    for (const bad of [
      link + "&receive=" + encodeURIComponent(meta),
      link + "&seed=secret",
      link.replace("#", "?"),
      link.replace("https:", "javascript:"),
      link.replace("hylsia.example", "user:password@hylsia.example"),
      link.replace("/pools/stealth", "/pools/vault"),
    ])
      expect(() => stealthMetaAddressFromInput(bad)).toThrow();
  });
  it("strictly separates public recovery packets from secret backups and other chains/tokens", () => {
    const value = packet();
    expect(parseStealthPaymentPacket(JSON.stringify(value))).toEqual(value);
    for (const altered of [
      { ...value, seed: scalar(1n) },
      { ...value, chainId: 31337 },
      { ...value, token: zeroAddress },
      { ...value, schemeId: 2 },
      { ...value, address: zeroAddress },
      { ...value, ephemeralPublicKey: "0x02" + "ff".repeat(32) },
    ])
      expect(() => parseStealthPaymentPacket(altered)).toThrow();
    expect(() =>
      parseStealthPaymentPacket(
        JSON.stringify(value).replace('"version":1', '"version":1,"version":1')
      )
    ).toThrow();
    expect(() => parseStealthPaymentPacket(" ".repeat(4097))).toThrow();
  });
  it("encodes standard token metadata and the optional separate-payment hash extension", () => {
    const value = packet(),
      amount = 12_345_678n;
    const encoded = encodeStealthMetadata(value, amount);
    expect(encoded.length).toBe(2 + 57 * 2);
    expect(decodeStealthMetadata(encoded)).toEqual({
      viewTag: value.viewTag,
      amount,
    });
    const paymentTxHash = `0x${"ab".repeat(32)}` as Hex;
    const extended = encodeStealthMetadata({ ...value, paymentTxHash }, amount);
    expect(extended.length).toBe(2 + 89 * 2);
    expect(decodeStealthMetadata(extended)).toEqual({
      viewTag: value.viewTag,
      amount,
      paymentTxHash,
    });
    for (const bad of [
      encoded + "00",
      encoded.slice(0, -2),
      encoded.replace(STEALTH_USDC.slice(2), zeroAddress.slice(2)),
      "0x00",
    ])
      expect(decodeStealthMetadata(bad as Hex)).toBeNull();
    expect(() => encodeStealthMetadata(value, 0n)).toThrow();
  });
});
