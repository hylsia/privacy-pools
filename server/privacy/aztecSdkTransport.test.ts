import { afterEach, describe, expect, it, vi } from "vitest";
import { createAztecSdk } from "../../client/src/aztec/sdk";
import { AztecWalletSession } from "../../client/src/aztec/walletSession";
import { AZTEC_NETWORKS } from "../../client/src/aztec/config";
import { WalletMessageType } from "@aztec-labs/wallet-sdk/types";
import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSessionKeys,
  decrypt,
  encrypt,
  hashToEmoji,
} from "@aztec-labs/wallet-sdk/crypto";
import { Fr } from "@aztec-labs/aztec.js/fields";

const ports: MessagePort[] = [];
afterEach(() => {
  for (const port of ports.splice(0)) port.close();
  vi.unstubAllGlobals();
});

/** The real pinned SDK, ECDH and encrypted MessageChannel with an in-process wallet fixture. No extension, RPC or funds. */
describe("Aztec SDK transport integration", () => {
  it.each([true, false])(
    "uses encrypted account-only permissions and respects canGet=%s",
    async canGet => {
      const address = "0x" + "01".repeat(32);
      const calls: Array<{
        type: string;
        args: any[];
        appId: string;
        chainInfo: any;
      }> = [];
      let discovery: any;
      let walletEmojis = "";
      let sessionKey: CryptoKey;
      const errors: unknown[] = [];
      const fakeWindow = new EventTarget() as EventTarget & {
        postMessage: (data: string) => void;
      };
      const fetch = vi.fn(() => {
        throw new Error("Wallet connection must not make an HTTP request");
      });
      vi.stubGlobal("fetch", fetch);
      vi.stubGlobal("window", fakeWindow);
      fakeWindow.postMessage = text => {
        discovery = JSON.parse(text);
        const channel = new MessageChannel();
        ports.push(channel.port1, channel.port2);
        channel.port2.onmessage = event => {
          void (async () => {
            const message = event.data;
            if (message.type === WalletMessageType.DISCONNECT) return;
            if (message.type === WalletMessageType.KEY_EXCHANGE_REQUEST) {
              const pair = await generateKeyPair();
              const keys = await deriveSessionKeys(
                pair,
                await importPublicKey(message.publicKey),
                false
              );
              sessionKey = keys.encryptionKey;
              walletEmojis = hashToEmoji(keys.verificationHash);
              channel.port2.postMessage({
                type: WalletMessageType.KEY_EXCHANGE_RESPONSE,
                requestId: message.requestId,
                publicKey: await exportPublicKey(pair.publicKey),
              });
              return;
            }
            const call = await decrypt<any>(sessionKey, message);
            calls.push(call);
            const result =
              call.type === "getChainInfo"
                ? {
                    chainId: new Fr(1).toString(),
                    version: new Fr(
                      AZTEC_NETWORKS.mainnet.rollupVersion
                    ).toString(),
                  }
                : call.type === "requestCapabilities"
                  ? {
                      version: "1.0",
                      granted: [
                        {
                          type: "accounts",
                          canGet,
                          accounts: canGet
                            ? [
                                {
                                  alias: "Fixture private account",
                                  item: address,
                                },
                              ]
                            : [],
                        },
                      ],
                      wallet: { name: "Fixture wallet", version: "6.0.0" },
                    }
                  : (() => {
                      throw new Error("Unexpected wallet method: " + call.type);
                    })();
            channel.port2.postMessage(
              await encrypt(
                sessionKey,
                JSON.stringify({
                  messageId: call.messageId,
                  walletId: "fixture",
                  result,
                })
              )
            );
          })().catch(error => errors.push(error));
        };
        channel.port2.start();
        const response = new MessageEvent("message", {
          data: JSON.stringify({
            type: WalletMessageType.DISCOVERY_RESPONSE,
            requestId: discovery.requestId,
            walletInfo: {
              id: "fixture",
              name: "Fixture wallet",
              version: "6.0.0",
            },
          }),
          ports: [channel.port1],
        });
        Object.defineProperty(response, "source", { value: fakeWindow });
        queueMicrotask(() => fakeWindow.dispatchEvent(response));
      };
      const session = new AztecWalletSession(
        async () => createAztecSdk(),
        "https://www.hylsiapools.tech"
      );
      try {
        const discovering = session.discover();
        await vi.waitFor(() =>
          expect(session.getSnapshot().providers).toHaveLength(1)
        );
        await session.connect("fixture");
        await discovering;
        expect(session.getSnapshot()).toMatchObject({
          status: "verifying",
          emojis: walletEmojis,
        });
        expect(calls).toHaveLength(0);
        await session.confirm();
        expect(errors).toEqual([]);
        expect(calls.map(call => call.type)).toEqual([
          "getChainInfo",
          "requestCapabilities",
        ]);
        expect(calls[1].args[0]).toMatchObject({
          metadata: { url: "https://www.hylsiapools.tech" },
          capabilities: [{ type: "accounts", canGet: true }],
        });
        expect(calls[1].args[0].capabilities).toHaveLength(1);
        expect(discovery).toMatchObject({
          type: WalletMessageType.DISCOVERY,
          appId: "hylsia-private-fund",
          chainInfo: {
            chainId: new Fr(1).toString(),
            version: new Fr(AZTEC_NETWORKS.mainnet.rollupVersion).toString(),
          },
        });
        expect(session.getSnapshot()).toMatchObject(
          canGet
            ? { status: "connected", account: address }
            : { status: "error", account: null }
        );
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        session.disconnect();
      }
    }
  );
});
