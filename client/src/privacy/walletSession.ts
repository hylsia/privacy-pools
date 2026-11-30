/** Shared EVM connection actions. Subscribing never reads an account balance or contacts an RPC. */
import type { Config } from "wagmi";
import { connect, disconnect, getAccount } from "wagmi/actions";
import type { EIP1193Provider, Hex } from "viem";
import { getPrivacyChain } from "@shared/privacy/chains";

export type EvmWalletId = "metaMask" | "rabby";
export function createWalletSession(config: Config) {
  let pending: {
    id: EvmWalletId;
    work: Promise<ReturnType<typeof getAccount>>;
  } | null = null;
  let selecting = false;
  const snapshot = () => getAccount(config);
  const identity = () => {
    const account = snapshot();
    if (
      account.status !== "connected" ||
      !account.address ||
      !account.connector
    )
      throw new Error("Connect your wallet first");
    return account;
  };
  const provider = async (): Promise<EIP1193Provider> => {
    const before = identity();
    const unchanged = () => {
      const after = identity();
      if (
        after.connector.uid !== before.connector.uid ||
        after.address.toLowerCase() !== before.address.toLowerCase()
      )
        throw new Error("Wallet account changed. Review the action again");
    };
    const source = (await before.connector.getProvider()) as
      | EIP1193Provider
      | undefined;
    unchanged();
    if (!source) throw new Error("Open your connected wallet extension");
    const accounts = await source.request({ method: "eth_accounts" });
    unchanged();
    if (accounts[0]?.toLowerCase() !== before.address.toLowerCase())
      throw new Error("Unlock or select the connected account in your wallet");
    return source;
  };
  const connectWallet = async (id: EvmWalletId) => {
    if (selecting) throw new Error("Finish the wallet account selection first");
    const connector = config.connectors.find(connector => connector.id === id);
    if (!connector) throw new Error("This wallet is not available");
    if (pending) {
      if (pending.id === id) return pending.work;
      throw new Error("A wallet connection request is already open");
    }
    const account = snapshot();
    if (
      account.status === "connected" &&
      account.connector.id === connector.id
    ) {
      await provider();
      return snapshot();
    }
    const work = (async () => {
      await connect(config, { connector });
      for (const connection of [...config.state.connections.values()]) {
        if (connection.connector.uid !== connector.uid)
          await disconnect(config, { connector: connection.connector });
      }
      return snapshot();
    })();
    pending = { id, work };
    try {
      return await work;
    } finally {
      pending = null;
    }
  };
  const disconnectWallet = async () => {
    if (pending || selecting)
      throw new Error("Finish the wallet connection request first");
    for (const connection of [...config.state.connections.values()])
      await disconnect(config, { connector: connection.connector });
    await config.storage?.removeItem("recentConnectorId");
  };
  const switchNetwork = async (chainId: number) => {
    if (selecting) throw new Error("Finish the wallet account selection first");
    const chain = getPrivacyChain(chainId),
      before = identity(),
      source = await provider();
    const unchanged = () => {
      const current = identity();
      if (
        current.address.toLowerCase() !== before.address.toLowerCase() ||
        current.connector.uid !== before.connector.uid
      )
        throw new Error("Wallet changed during the network request");
    };
    const hex = ("0x" + chainId.toString(16)) as Hex;
    if (Number(await source.request({ method: "eth_chainId" })) !== chainId) {
      unchanged();
      try {
        await source.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: hex }],
        });
      } catch (error: any) {
        unchanged();
        if (
          Number(
            error?.code ??
              error?.cause?.code ??
              error?.data?.originalError?.code
          ) !== 4902
        )
          throw error;
        await source.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: hex,
              chainName: chain.name,
              nativeCurrency: chain.nativeCurrency,
              rpcUrls: [...chain.rpcUrls.default.http],
              blockExplorerUrls: chain.blockExplorers
                ? [chain.blockExplorers.default.url]
                : [],
            },
          ],
        });
        unchanged();
        await source.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: hex }],
        });
      }
    }
    unchanged();
    if (Number(await source.request({ method: "eth_chainId" })) !== chainId)
      throw new Error("The wallet did not switch to the selected network");
    unchanged();
  };
  /** Explicit user action only. Never signs, sends a transaction or chooses an account on the user's behalf. */
  const chooseAccount = async () => {
    if (pending || selecting)
      throw new Error("A wallet request is already open");
    const before = identity();
    selecting = true;
    try {
      const source = await provider();
      await source.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }],
      });
      const current = identity();
      if (current.connector.uid !== before.connector.uid)
        throw new Error("Wallet changed during account selection");
      const accounts = await source.request({ method: "eth_accounts" });
      if (identity().connector.uid !== before.connector.uid)
        throw new Error("Wallet changed during account selection");
      // Some extensions return the new selection without an accountsChanged event.
      // Apply the actual provider response through the connector's normal event handler.
      await before.connector.onAccountsChanged(accounts);
      const selected = identity();
      if (
        selected.connector.uid !== before.connector.uid ||
        selected.address.toLowerCase() !== accounts[0]?.toLowerCase()
      )
        throw new Error("Select the account in your wallet and try again");
      return selected;
    } finally {
      selecting = false;
    }
  };
  return {
    snapshot,
    connect: connectWallet,
    disconnect: disconnectWallet,
    provider,
    switchNetwork,
    chooseAccount,
  };
}
