/** Imported only after a user starts Aztec discovery on Private Fund. */
import { WalletManager } from "@aztec-labs/wallet-sdk/manager";
import { hashToEmoji } from "@aztec-labs/wallet-sdk/crypto";
import { Fr } from "@aztec-labs/aztec.js/fields";
import type { GrantedAccountsCapability } from "@aztec-labs/aztec.js/wallet";
import type { AztecSdk } from "./walletSession";

export function createAztecSdk(): AztecSdk {
  return {
    discover(network, onProvider) {
      const manager = WalletManager.configure({
        extensions: { enabled: true },
        webWallets: { urls: [] },
      });
      return manager.getAvailableWallets({
        appId: "hylsia-private-fund",
        chainInfo: {
          chainId: new Fr(network.l1ChainId),
          version: new Fr(network.rollupVersion),
        },
        timeout: 30_000,
        onWalletDiscovered(provider) {
          onProvider({
            id: provider.id,
            name: provider.name,
            disconnect: () => provider.disconnect(),
            onDisconnect: callback => provider.onDisconnect(callback),
            async establishSecureChannel(appId) {
              const pending = await provider.establishSecureChannel(appId);
              return {
                emojis: hashToEmoji(pending.verificationHash),
                cancel: () => pending.cancel(),
                async confirm() {
                  const wallet = await pending.confirm();
                  return {
                    async getChainInfo() {
                      const info = await wallet.getChainInfo();
                      return {
                        chainId: info.chainId.toBigInt(),
                        version: info.version.toBigInt(),
                      };
                    },
                    async requestAccounts(origin) {
                      const capabilities = await wallet.requestCapabilities({
                        version: "1.0",
                        metadata: {
                          name: "Hylsia Private Fund",
                          version: "1.0.0",
                          description:
                            "Connect an Aztec account for Private Fund",
                          url: origin,
                        },
                        capabilities: [{ type: "accounts", canGet: true }],
                      });
                      const granted = capabilities.granted.find(
                        (capability): capability is GrantedAccountsCapability =>
                          capability.type === "accounts"
                      );
                      return (granted?.canGet ? granted.accounts : []).map(
                        account => ({
                          address: account.item.toString(),
                          alias: account.alias,
                        })
                      );
                    },
                  };
                },
              };
            },
          });
        },
      });
    },
  };
}
