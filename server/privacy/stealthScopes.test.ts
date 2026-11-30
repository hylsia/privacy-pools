import { describe, expect, it, vi } from "vitest";
import {
  decodeFunctionData,
  erc20Abi,
  hexToBytes,
  keccak256,
  parseTransaction,
  type Hex,
  type PublicClient,
} from "viem";
import { getPrivacyChain } from "../../shared/privacy/chains";
import {
  STEALTH_SCOPES,
  stealthScopeFromSearch,
  stealthScopeForPayment,
} from "../../shared/privacy/stealthScopes";
import {
  deriveStealthKeys,
  generateStealthDestination,
  stealthMetaAddressFromInput,
  stealthReceiveLink,
  stealthPaymentPacket,
  parseStealthPaymentPacket,
  encodeStealthMetadata,
  decodeStealthMetadata,
} from "../../shared/privacy/stealth";
import {
  createStealthSession,
  openStealthSession,
  sealStealthSession,
  persistStealthState,
  stealthStorageKey,
} from "../../shared/privacy/stealthVault";
import {
  checkedStealthChain,
  reviewStealthSpend,
  submitStealthSpend,
  retryStealthSpend,
  readStealthBalances,
} from "../../client/src/privacy/stealthChain";
import { applicationProfileHref } from "../../shared/privacy/applicationProfiles";
import fixture from "./fixtures/stealth-announcer.json";

const scope = STEALTH_SCOPES["robinhood-usdg"],
  password = "owned stealth scope test password";
const keys = deriveStealthKeys(new Uint8Array(32).fill(19)),
  destination = generateStealthDestination(keys.metaAddress);
const packet = stealthPaymentPacket(destination, undefined, scope.id);
function rpcFixture() {
  const rpc = {
    chain: getPrivacyChain(4663),
    getChainId: vi.fn(async () => 4663),
    getBlock: vi.fn(async () => ({
      number: 100n,
      hash: "0x" + "11".repeat(32),
    })),
    getCode: vi.fn(async () => fixture.runtime),
    readContract: vi.fn(async ({ functionName, address }: any) => {
      expect(address.toLowerCase()).toBe(scope.token.toLowerCase());
      return functionName === "decimals" ? 6 : 25_000_000n;
    }),
    getBalance: vi.fn(async () => 10n ** 18n),
    getTransactionCount: vi.fn(async () => 0),
    estimateFeesPerGas: vi.fn(async () => ({
      maxFeePerGas: 10n,
      maxPriorityFeePerGas: 0n,
    })),
    estimateContractGas: vi.fn(async () => 50_000n),
    sendRawTransaction: vi.fn(async ({ serializedTransaction }: any) =>
      keccak256(serializedTransaction)
    ),
  };
  return { rpc, client: rpc as unknown as PublicClient };
}
describe("Stealth chain and token isolation", () => {
  it("binds Robinhood receive links, recovery packets and metadata to its canonical USDG", () => {
    const link = stealthReceiveLink(
      "https://hylsia.example",
      keys.metaAddress,
      scope.id
    );
    expect(link).toContain("stealthScope=robinhood-usdg");
    expect(stealthMetaAddressFromInput(link, scope.id)).toBe(keys.metaAddress);
    expect(() => stealthMetaAddressFromInput(link, "ethereum-usdc")).toThrow(
      "another"
    );
    expect(packet).toMatchObject({
      version: 2,
      chainId: 4663,
      token: scope.token,
    });
    expect(stealthScopeForPayment(packet.chainId, packet.token).id).toBe(
      scope.id
    );
    for (const changed of [
      { chainId: 1 },
      { token: STEALTH_SCOPES["ethereum-usdc"].token },
      { version: 1 },
    ])
      expect(() =>
        parseStealthPaymentPacket({ ...packet, ...changed })
      ).toThrow();
    const metadata = encodeStealthMetadata(packet, 12_345_678n);
    expect(decodeStealthMetadata(metadata, scope.id)?.amount).toBe(12_345_678n);
    expect(decodeStealthMetadata(metadata)).toBeNull();
    expect(stealthPaymentPacket(destination).version).toBe(1);
    expect(
      stealthMetaAddressFromInput(
        stealthReceiveLink("https://hylsia.example", keys.metaAddress)
      )
    ).toBe(keys.metaAddress);
  });
  it("rejects duplicate and conflicting scope selectors and maps pool navigation to a supported pair", () => {
    expect(
      stealthScopeFromSearch("?environment=robinhood-mainnet&asset=usdg")
    ).toBe(scope.id);
    for (const value of [
      "?stealthScope=robinhood-usdg&stealthScope=ethereum-usdc",
      "?stealthScope=robinhood-usdg&asset=usdc",
      "?environment=robinhood-testnet",
      "?environment=robinhood-mainnet&asset=usdc",
    ])
      expect(() => stealthScopeFromSearch(value)).toThrow();
    expect(
      applicationProfileHref("/pools/stealth", "robinhood-mainnet", "eth")
    ).toBe("/pools/stealth?stealthScope=robinhood-usdg");
    expect(
      applicationProfileHref(
        "/pools/stealth?stealthScope=robinhood-usdg",
        "ethereum-mainnet",
        "usdc"
      )
    ).toBe("/pools/stealth?stealthScope=robinhood-usdg");
  });
  it("authenticates scoped backups and prevents cross-chain packet/journal storage while retaining legacy backups", async () => {
    const session = await createStealthSession(password, 100n, scope.id),
      legacy = await createStealthSession(password, 100n);
    const ownKeys = deriveStealthKeys(hexToBytes(session.state.seed)),
      ownPacket = stealthPaymentPacket(
        generateStealthDestination(ownKeys.metaAddress),
        undefined,
        scope.id
      );
    const envelope = await sealStealthSession(session, {
      ...session.state,
      payments: [ownPacket],
    });
    expect(envelope).toMatchObject({ version: 2, scope: scope.id });
    expect(
      (await openStealthSession(JSON.stringify(envelope), password, scope.id))
        .state.payments
    ).toEqual([ownPacket]);
    await expect(
      openStealthSession(JSON.stringify(envelope), password, "ethereum-usdc")
    ).rejects.toThrow("another");
    const changed: any = { ...envelope, version: 1 };
    delete changed.scope;
    await expect(
      openStealthSession(JSON.stringify(changed), password)
    ).rejects.toThrow();
    await expect(
      sealStealthSession(session, {
        ...session.state,
        payments: [stealthPaymentPacket(destination)],
      })
    ).rejects.toThrow("another");
    const original = await sealStealthSession(legacy);
    expect(original.version).toBe(1);
    expect(
      (
        await openStealthSession(
          JSON.stringify(original),
          password,
          "ethereum-usdc"
        )
      ).scope
    ).toBe("ethereum-usdc");
    const stored = new Map<string, string>();
    await persistStealthState({
      storage: {
        getItem: id => stored.get(id) ?? null,
        setItem: (id, value) => {
          stored.set(id, value);
        },
      },
      expected: null,
      session,
      state: session.state,
    });
    expect(stored.has(stealthStorageKey(scope.id))).toBe(true);
    expect(stored.has(stealthStorageKey())).toBe(false);
  });
  it("verifies the selected chain and uses its token for finalized balances", async () => {
    const { client, rpc } = rpcFixture();
    await checkedStealthChain(client);
    expect(
      (await readStealthBalances(client, [packet])).balances[0].tokenBalance
    ).toBe(25_000_000n);
    await expect(
      readStealthBalances(client, [stealthPaymentPacket(destination)])
    ).rejects.toThrow("another");
    rpc.getChainId.mockResolvedValue(1);
    await expect(checkedStealthChain(client)).rejects.toThrow("Robinhood");
  });
  it("signs only the reviewed Robinhood chain/token and refuses cross-chain replay", async () => {
    const { client, rpc } = rpcFixture();
    const review = await reviewStealthSpend({
      client,
      keys,
      packet,
      to: "0x" + "12".repeat(20),
      amount: 1_000_001n,
    });
    expect(review.scopeId).toBe(scope.id);
    let signed: Hex | undefined;
    await submitStealthSpend({
      client,
      keys,
      packet,
      review,
      assertCurrent() {},
      reserve: async (hash, _, bytes) => {
        expect(rpc.sendRawTransaction).not.toHaveBeenCalled();
        expect(keccak256(bytes)).toBe(hash);
        signed = bytes;
      },
    });
    const tx = parseTransaction(signed!);
    expect(tx.chainId).toBe(4663);
    expect(tx.to?.toLowerCase()).toBe(scope.token.toLowerCase());
    expect(decodeFunctionData({ abi: erc20Abi, data: tx.data! }).args).toEqual([
      review.to,
      review.amount,
    ]);
    const pending = {
      address: packet.address,
      txHash: keccak256(signed!),
      nonce: review.nonce,
      to: review.to,
      amount: review.amount.toString(),
      signedTransaction: signed!,
    };
    const foreign = {
      ...rpc,
      chain: getPrivacyChain(1),
      getChainId: vi.fn(async () => 1),
      sendRawTransaction: vi.fn(),
    } as unknown as PublicClient;
    await expect(retryStealthSpend(foreign, pending, () => {})).rejects.toThrow(
      "does not match"
    );
    expect(foreign.sendRawTransaction).not.toHaveBeenCalled();
    await expect(
      submitStealthSpend({
        client,
        keys,
        packet,
        review: { ...review, scopeId: "ethereum-usdc" },
        assertCurrent() {},
        reserve: async () => {},
      })
    ).rejects.toThrow("changed");
  });
});
