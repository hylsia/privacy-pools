/** Explicit public reads only. Does not load .env, a wallet, private key or signer. */
import { keccak256, erc20Abi } from "viem";
import {
  checkedStealthChain,
  stealthRpcClient,
  STEALTH_ANNOUNCER_ABI,
} from "../../client/src/privacy/stealthChain";
import { STEALTH_ANNOUNCER } from "../../shared/privacy/stealth";
import { stealthScope } from "../../shared/privacy/stealthScopes";

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "--scope")
  throw new Error(
    "Usage: npm run stealth:preflight -- --scope ethereum-usdc|robinhood-usdg"
  );
const scope = stealthScope(args[1]);
const rpc = process.env[`VITE_STEALTH_RPC_URL_${scope.chainId}`] || scope.rpc;
try {
  const client = stealthRpcClient(rpc, scope.id),
    head = await checkedStealthChain(client);
  const logs = await client.getLogs({
    address: STEALTH_ANNOUNCER,
    event: STEALTH_ANNOUNCER_ABI[0],
    args: { schemeId: 1n },
    fromBlock: head.number > 20n ? head.number - 20n : 0n,
    toBlock: head.number,
  });
  const [code, symbol] = await Promise.all([
    client.getCode({ address: STEALTH_ANNOUNCER, blockNumber: head.number }),
    client.readContract({
      address: scope.token,
      abi: erc20Abi,
      functionName: "symbol",
      blockNumber: head.number,
    }),
  ]);
  if (symbol !== scope.symbol)
    throw new Error("Token symbol does not match the selected scope");
  console.log(
    JSON.stringify(
      {
        scope: scope.id,
        chainId: scope.chainId,
        rpcOrigin: new URL(rpc).origin,
        finalizedBlock: head.number.toString(),
        finalizedHash: head.hash,
        announcer: STEALTH_ANNOUNCER,
        announcerRuntimeHash: keccak256(code!),
        token: scope.token,
        symbol,
        decimals: scope.decimals,
        publicLogCount: logs.length,
        checkedAt: new Date().toISOString(),
        scopeOfCheck:
          "Public finalized-state and unfiltered announcement reads only. No wallet, signature or transaction.",
      },
      null,
      2
    )
  );
} catch {
  throw new Error(
    `Stealth preflight failed for ${scope.label} ${scope.symbol}. Use an HTTPS RPC with archive finalized state and eth_getLogs; inspect its availability and chain configuration. No wallet or transaction was used.`
  );
}
