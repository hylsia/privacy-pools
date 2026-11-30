// server/_core/loadEnv.ts
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// server/_core/runtimeSecrets.ts
import { readFileSync } from "node:fs";
function loadRuntimeSecrets(env = process.env, read = (path5) => readFileSync(path5, "utf8")) {
  for (const [name, path5] of Object.entries(env)) {
    if (!/^PRIVACY_(RELAYER|ASP_POSTMAN)_PRIVATE_KEY(?:_\d+)?(?:_(?:USDC|USDG))?_FILE$/.test(name) || !path5)
      continue;
    const target = name.slice(0, -5);
    if (env[target]?.trim())
      throw new Error(`Configure only ${target} or ${name}`);
    try {
      const value = read(path5).trim();
      if (!/^0x[0-9a-fA-F]{64}$/.test(value))
        throw new Error("invalid service key");
      env[target] = value;
    } catch {
      throw new Error(`Cannot load valid service secret from ${name}`);
    }
  }
}

// server/_core/loadEnv.ts
try {
  net.setDefaultAutoSelectFamilyAttemptTimeout(1e3);
} catch {
}
var __dirname = path.dirname(fileURLToPath(import.meta.url));
var repoRoot = path.resolve(__dirname, "../..");
dotenv.config({ path: path.join(repoRoot, ".env"), quiet: true });
dotenv.config({
  path: path.join(repoRoot, ".env.local"),
  override: true,
  quiet: true
});
loadRuntimeSecrets();

// server/_core/index.ts
import express2 from "express";
import { createServer } from "http";
import net2 from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// server/_core/trpc.ts
import { initTRPC } from "@trpc/server";
import superjson from "superjson";
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;

// server/privacy/router.ts
import { TRPCError as TRPCError6 } from "@trpc/server";
import { isAddress as isAddress2 } from "viem";
import { z as z2 } from "zod";

// shared/privacy/constants.ts
import { keccak256, toBytes } from "viem";
var SNARK_SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
var TREE_DEPTH = 20;
var ASP_ROOT_HISTORY_SIZE = 16;
var MAX_VALUE = (1n << 128n) - 1n;
var ZERO_VALUE = BigInt(keccak256(toBytes("hylsia.privacy-pool.v1.zero"))) % SNARK_SCALAR_FIELD;
var NATIVE_ASSET = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
var PROTOCOL_VERSION = "hylsia-pp-v1";
var ROBINHOOD_MAINNET = {
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: {
    default: { name: "Robinhood Chain Explorer", url: "https://robinhoodchain.blockscout.com" }
  },
  testnet: false
};
var ROBINHOOD_TESTNET = {
  id: 46630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } },
  blockExplorers: {
    default: { name: "Robinhood Chain Testnet Explorer", url: "https://explorer.testnet.chain.robinhood.com" }
  },
  testnet: true
};
var ANVIL_CHAIN = {
  id: 31337,
  name: "Anvil",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
  testnet: true
};
var ANVIL_CHAIN_B = {
  id: 31338,
  name: "Anvil B",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8546"] } },
  testnet: true
};

// shared/privacy/networks.ts
import { getAddress, isAddress, zeroAddress } from "viem";

// shared/privacy/chains.ts
import { defineChain } from "viem";
import { mainnet } from "viem/chains";
var robinhoodTestnet = defineChain({ ...ROBINHOOD_TESTNET });
var robinhoodMainnet = defineChain({ ...ROBINHOOD_MAINNET });
var ethereumMainnet = defineChain({
  ...mainnet,
  // Pool recovery and ASP screening need historical eth_getLogs, which the previous
  // unauthenticated PublicNode endpoint rejects. Keep this default public and keyless.
  rpcUrls: { default: { http: ["https://rpc.mevblocker.io"] } }
});
var anvil = defineChain({ ...ANVIL_CHAIN });
var anvilB = defineChain({ ...ANVIL_CHAIN_B });
var ORDERED = [
  robinhoodTestnet,
  robinhoodMainnet,
  ethereumMainnet,
  anvil,
  anvilB
];
var PRIVACY_CHAINS = Object.fromEntries(ORDERED.map((c) => [c.id, c]));
var SUPPORTED_CHAIN_IDS = ORDERED.map((c) => c.id);

// shared/privacy/context.ts
import { encodeAbiParameters, encodePacked, keccak256 as keccak2562 } from "viem";
function computeScope(pool, chainId2, asset = NATIVE_ASSET) {
  const h = keccak2562(encodePacked(["address", "uint256", "address"], [pool, BigInt(chainId2), asset]));
  return BigInt(h) % SNARK_SCALAR_FIELD;
}
function computeContext(scope, w) {
  const h = keccak2562(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint256" }
      ],
      [scope, w.recipient, w.relayer, w.fee, w.deadline]
    )
  );
  return BigInt(h) % SNARK_SCALAR_FIELD;
}

// shared/privacy/protocols.ts
var V2_PROTOCOL = "hylsia-pp-v2-candidate";
var V2_ETH_PROTOCOL = "hylsia-pp-v2-eth";
var V2_ERC20_PROTOCOL = "hylsia-pp-v2-erc20";
var isV2Protocol = (value) => value === V2_PROTOCOL || value === V2_ETH_PROTOCOL || value === V2_ERC20_PROTOCOL;
var isFinalV2Protocol = (value) => value === V2_ETH_PROTOCOL || value === V2_ERC20_PROTOCOL;
var PRIVACY_PROTOCOLS = Object.freeze({
  [PROTOCOL_VERSION]: Object.freeze({
    id: PROTOCOL_VERSION,
    artifactBase: "/zk",
    candidate: false
  }),
  [V2_PROTOCOL]: Object.freeze({
    id: V2_PROTOCOL,
    artifactBase: "/zk-v2-dev",
    candidate: true
  }),
  [V2_ETH_PROTOCOL]: Object.freeze({
    id: V2_ETH_PROTOCOL,
    artifactBase: "/zk-v2-eth",
    candidate: false
  }),
  [V2_ERC20_PROTOCOL]: Object.freeze({
    id: V2_ERC20_PROTOCOL,
    artifactBase: "/zk-v2-erc20",
    candidate: false
  })
});
function protocolDefinition(protocol) {
  if (!Object.hasOwn(PRIVACY_PROTOCOLS, protocol))
    throw new Error(`Unsupported privacy protocol: ${String(protocol)}`);
  return PRIVACY_PROTOCOLS[protocol];
}
function readPrivacyProtocol(value, variable = "PRIVACY_PROTOCOL") {
  const id = value?.trim() || PROTOCOL_VERSION;
  if (!Object.hasOwn(PRIVACY_PROTOCOLS, id))
    throw new Error(`${variable}: unsupported privacy protocol`);
  return id;
}

// shared/privacy/mainnetTargets.ts
var MAINNET_TARGETS = Object.freeze({
  "ethereum-mainnet": Object.freeze({
    slug: "ethereum-mainnet",
    chainId: 1,
    chain: ethereumMainnet,
    verifierApi: "https://eth.blockscout.com/api/"
  }),
  "robinhood-mainnet": Object.freeze({
    slug: "robinhood-mainnet",
    chainId: 4663,
    chain: robinhoodMainnet,
    verifierApi: "https://robinhoodchain.blockscout.com/api/"
  })
});
var isMainnetChainId = (value) => value === 1 || value === 4663;

// shared/privacy/mainnetRelease.ts
var REVIEWED_MAINNET_RELEASES = Object.freeze([]);
var MAINNET_RELEASE_BLOCKERS = [
  "H-01: cross-profile/device note reuse can strand deposited funds",
  "Active Groth16 proving keys use a local development trusted setup",
  "Mainnet security review and production wallet/service validation are incomplete"
];
function mainnetReleaseRefusal(chain, binding) {
  if (chain.testnet === true) return null;
  if (isMainnetChainId(chain.id) && binding?.protocol === V2_ETH_PROTOCOL && REVIEWED_MAINNET_RELEASES.some(
    (r) => r.chainId === chain.id && r.protocol === binding.protocol && r.releaseId === binding.releaseId && r.artifactManifestSha256 === binding.artifactManifestSha256 && !!r.reviewEvidence
  ))
    return null;
  return `Mainnet release blocked: ${MAINNET_RELEASE_BLOCKERS.join("; ")}. Native ETH v2 requires an exact independently reviewed release binding. See docs/privacy-pools/mainnet-migration.md.`;
}

// shared/privacy/networks.ts
var network = (n) => Object.freeze(n);
var NETWORKS = Object.freeze([
  network({
    chainId: 46630,
    slug: "robinhood-testnet",
    name: "Robinhood Chain Testnet",
    shortName: "Robinhood Chain Testnet",
    kind: "l2",
    chain: robinhoodTestnet,
    defaultRpcUrl: "https://rpc.testnet.chain.robinhood.com",
    explorer: { url: "https://explorer.testnet.chain.robinhood.com", name: "Robinhood Chain Testnet Explorer" },
    faucet: { url: "https://faucet.testnet.chain.robinhood.com", display: "faucet.testnet.chain.robinhood.com", hint: null },
    walletDocsUrl: "https://docs.robinhood.com/chain/add-network-to-wallet",
    walletHint: null,
    mark: "robinhood",
    aspConfirmations: 1,
    // one hour, so that a deposit can be checked against the exclusion list before it can leave privately
    aspInclusionDelaySeconds: 3600,
    reorgWindow: 20,
    // about 420,000 blocks a day; the public RPC answers eth_getLogs for 100,000 blocks at most ("only 100000 are
    // allowed for this request", measured 2026-11-17), so a cold scan of a month-old pool is ~130 calls, not ~630
    logChunk: 100000n,
    minLogChunk: 500n
  }),
  network({
    chainId: 4663,
    slug: "robinhood-mainnet",
    name: "Robinhood Chain",
    shortName: "Robinhood Chain",
    kind: "l2",
    chain: robinhoodMainnet,
    defaultRpcUrl: robinhoodMainnet.rpcUrls.default.http[0],
    explorer: { url: "https://robinhoodchain.blockscout.com", name: "Robinhood Chain Explorer" },
    faucet: null,
    walletDocsUrl: "https://docs.robinhood.com/chain/add-network-to-wallet/",
    walletHint: "Use ETH on Robinhood Chain for deposits and gas. Testnet ETH cannot be used here.",
    mark: "robinhood",
    aspConfirmations: 1,
    aspInclusionDelaySeconds: 3600,
    reorgWindow: 20,
    // A week here is millions of blocks: 10,000-block chunks exceeded the API's 8 s cold-start deadline.
    // fetchPoolEvents uses address-only queries on this chain (measured 2026-11-29), strictly decodes the pool ABI
    // locally and halves this span on range/response-size limits for stricter configured providers.
    logChunk: 10000000n,
    minLogChunk: 500n
  }),
  network({
    chainId: 1,
    slug: "ethereum-mainnet",
    name: "Ethereum",
    shortName: "Ethereum",
    kind: "l1",
    chain: ethereumMainnet,
    defaultRpcUrl: ethereumMainnet.rpcUrls.default.http[0],
    explorer: { url: "https://etherscan.io", name: "Etherscan" },
    faucet: null,
    walletDocsUrl: "https://ethereum.org/wallets/",
    walletHint: "Use ETH on Ethereum for deposits and gas. Testnet ETH cannot be used here.",
    mark: "ethereum",
    aspConfirmations: 12,
    aspInclusionDelaySeconds: 3600,
    reorgWindow: 64,
    logChunk: 1000n,
    minLogChunk: 100n
  }),
  network({
    chainId: 31337,
    slug: "local-a",
    name: "Local chain A",
    shortName: "Local A",
    kind: "local",
    chain: anvil,
    defaultRpcUrl: "http://127.0.0.1:8545",
    explorer: null,
    faucet: null,
    walletDocsUrl: null,
    walletHint: null,
    mark: "monogram",
    aspConfirmations: 1,
    aspInclusionDelaySeconds: 0,
    reorgWindow: 0,
    logChunk: 20000n,
    minLogChunk: 500n
  }),
  network({
    chainId: 31338,
    slug: "local-b",
    name: "Local chain B",
    shortName: "Local B",
    kind: "local",
    chain: anvilB,
    defaultRpcUrl: "http://127.0.0.1:8546",
    explorer: null,
    faucet: null,
    walletDocsUrl: null,
    walletHint: null,
    mark: "monogram",
    aspConfirmations: 1,
    aspInclusionDelaySeconds: 0,
    reorgWindow: 0,
    logChunk: 20000n,
    minLogChunk: 500n
  })
]);
var PUBLIC_NETWORKS = Object.freeze(NETWORKS.filter((n) => n.kind !== "local"));
var DEFAULT_CHAIN_IDS = Object.freeze([46630]);
function networkById(chainId2) {
  return NETWORKS.find((n) => n.chainId === chainId2) ?? null;
}
var ANVIL_DEFAULT_ACCOUNTS = Object.freeze([
  "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
  "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc",
  "0x976EA74026E726554dB657fA54763abd0C3a0aa9",
  "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955",
  "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f",
  "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720"
]);
var ANVIL_ACCOUNT_SET = new Set(ANVIL_DEFAULT_ACCOUNTS.map((a) => a.toLowerCase()));
function isAnvilDefaultAccount(address2) {
  return typeof address2 === "string" && ANVIL_ACCOUNT_SET.has(address2.toLowerCase());
}
function poolKey(chainId2, pool) {
  return `${chainId2}:${pool.toLowerCase()}`;
}
var NETWORK_ENV_VARS = ["PRIVACY_RPC_URL", "PRIVACY_POOL_ADDRESS", "PRIVACY_POOL_DEPLOY_BLOCK", "PRIVACY_EXPLORER_URL"];
function reader(read) {
  return (name) => {
    const v = read(name);
    if (typeof v !== "string") return void 0;
    const t2 = v.trim();
    return t2 === "" ? void 0 : t2;
  };
}
function networkEnv(read, name, chainId2, o) {
  const get = reader(read);
  return get(`${name}_${chainId2}`) ?? (o.fallback === "always" || o.mode === "legacy" ? get(name) : void 0);
}
function parseChainId(text2, variable) {
  if (!/^\d+$/.test(text2)) throw new Error(`${variable}: "${text2}" is not a chain id`);
  const id = Number(text2);
  if (!networkById(id)) throw new Error(`${variable}: Hylsia is not built for network ${id} (supported: ${SUPPORTED_CHAIN_IDS.join(", ")})`);
  return id;
}
function parseChainIdList(text2) {
  const parts = text2.split(",").map((p) => p.trim()).filter((p) => p !== "");
  if (parts.length === 0) throw new Error("PRIVACY_CHAIN_IDS lists no network");
  return [...new Set(parts.map((p) => parseChainId(p, "PRIVACY_CHAIN_IDS")))];
}
function urlHost(url) {
  try {
    return new URL(url).host || "(no host)";
  } catch {
    return "(not a URL)";
  }
}
var isHttpUrl = (v) => {
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "";
  } catch {
    return false;
  }
};
var isLoopback = (url) => {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === "localhost" || h === "::1" || h === "[::1]" || /^127(\.\d{1,3}){3}$/.test(h);
  } catch {
    return false;
  }
};
function asPoolAddress(v) {
  if (typeof v !== "string" || !isAddress(v) || v.toLowerCase() === zeroAddress) return null;
  return getAddress(v);
}
function asBlockNumber(v) {
  if (typeof v !== "string" || !/^(\d+|0x[0-9a-fA-F]+)$/.test(v.trim())) return null;
  return BigInt(v.trim());
}
function scopeMatches(record, pool, chainId2) {
  try {
    return BigInt(record.scope) === computeScope(pool, chainId2, record.asset);
  } catch {
    return false;
  }
}
function resolveOne(network2, get, mode, record, protocol) {
  const id = network2.chainId;
  const own = (name) => get(`${name}_${id}`) ?? (mode === "legacy" ? get(name) : void 0);
  const source = (name) => get(`${name}_${id}`) !== void 0 ? `${name}_${id}` : name;
  const problems = [];
  const warnings = [];
  const rpcEnv = own("PRIVACY_RPC_URL");
  const rpcUrl = rpcEnv ?? network2.defaultRpcUrl;
  if (rpcEnv !== void 0 && !isHttpUrl(rpcEnv)) warnings.push(`${source("PRIVACY_RPC_URL")} is not an http(s) URL`);
  if (network2.kind === "local" && !isLoopback(rpcUrl)) {
    warnings.push(`${network2.name}: RPC host ${urlHost(rpcUrl)} is not a loopback address (local networks are anvil chains on this machine)`);
  }
  let explorer = network2.explorer;
  const explorerEnv = own("PRIVACY_EXPLORER_URL");
  if (explorerEnv !== void 0) {
    if (explorerEnv.toLowerCase() === "none") explorer = null;
    else if (isHttpUrl(explorerEnv)) {
      const url = explorerEnv.replace(/\/+$/, "");
      explorer = network2.explorer?.url === url ? network2.explorer : { url, name: urlHost(url) };
    } else warnings.push(`${source("PRIVACY_EXPLORER_URL")} is neither "none" nor an http(s) URL; the default explorer is used`);
  }
  let pool = null;
  let poolSource = "none";
  const poolEnv = own("PRIVACY_POOL_ADDRESS");
  if (poolEnv !== void 0) {
    poolSource = "env";
    pool = asPoolAddress(poolEnv);
    if (!pool) problems.push("invalid_address");
  } else if (record) {
    poolSource = "deployment";
    pool = asPoolAddress(record.pool);
    if (!pool) problems.push("invalid_address");
  }
  const recordInUse = !!record && !!pool && typeof record.pool === "string" && record.pool.toLowerCase() === pool.toLowerCase();
  if (record && pool && !recordInUse) {
    warnings.push(`${source("PRIVACY_POOL_ADDRESS")} names another pool than the deployment record for ${network2.name}; the record is not used`);
  }
  let deployBlock = null;
  let deployBlockSource = "none";
  const blockEnv = own("PRIVACY_POOL_DEPLOY_BLOCK");
  let envBlock = blockEnv !== void 0 ? asBlockNumber(blockEnv) : null;
  if (blockEnv !== void 0 && envBlock === null) warnings.push(`${source("PRIVACY_POOL_DEPLOY_BLOCK")} is not a block number; it is ignored`);
  if (envBlock === 0n && network2.kind !== "local" && !isLoopback(rpcUrl)) {
    warnings.push(`${source("PRIVACY_POOL_DEPLOY_BLOCK")} is 0 on ${network2.name}; a public pool is never scanned from genesis, so it is ignored`);
    envBlock = null;
  }
  let recordBlock = recordInUse ? asBlockNumber(record.deployBlock) : null;
  if (recordBlock === 0n && network2.kind !== "local") {
    warnings.push(`the deployment record for ${network2.name} gives deploy block 0; it is ignored`);
    recordBlock = null;
  }
  if (pool) {
    if (envBlock !== null) {
      deployBlock = envBlock;
      deployBlockSource = "env";
    } else if (recordBlock !== null) {
      deployBlock = recordBlock;
      deployBlockSource = "deployment";
    } else if (network2.kind === "local") {
      deployBlock = 0n;
      deployBlockSource = "local";
    } else {
      problems.push("missing_deploy_block");
    }
  } else if (blockEnv !== void 0 && poolSource === "none") {
    warnings.push(`${source("PRIVACY_POOL_DEPLOY_BLOCK")} is set, but ${network2.name} has no pool`);
  }
  if (recordInUse) {
    if (network2.kind !== "local" && [record.deployer, record.owner, record.aspPostman].some(isAnvilDefaultAccount)) {
      problems.push("anvil_account_record");
    }
    if (!scopeMatches(record, pool, id)) problems.push("scope_mismatch_record");
    if ((record.protocol ?? PROTOCOL_VERSION) !== protocol) {
      problems.push("protocol_mismatch_record");
      warnings.push(`${network2.name}: deployment protocol ${record.protocol} does not match this runtime's ${protocol}`);
    }
  }
  if (pool && protocol === V2_PROTOCOL && (network2.kind !== "local" || !isLoopback(rpcUrl))) {
    problems.push("candidate_protocol_public");
    warnings.push("The v2 development protocol is available on local loopback chains only");
  }
  if (pool && isFinalV2Protocol(protocol) && (!recordInUse || !/^[0-9a-f]{64}$/.test(record?.releaseId ?? "") || !/^[0-9a-f]{64}$/.test(record?.artifactManifestSha256 ?? "") || !/^[0-9a-f]{64}$/.test(record?.vkeySha256?.withdraw ?? "") || !/^[0-9a-f]{64}$/.test(record?.vkeySha256?.commitment ?? ""))) {
    problems.push("missing_release_binding");
    warnings.push("Native ETH v2 requires a recorded release, manifest digest and both verification-key pins");
  }
  if (pool && mainnetReleaseRefusal(network2.chain, { protocol, ...recordInUse ? { releaseId: record?.releaseId, artifactManifestSha256: record?.artifactManifestSha256 } : {} })) {
    problems.push("mainnet_release_blocked");
    warnings.push(mainnetReleaseRefusal(network2.chain, { protocol, ...recordInUse ? { releaseId: record?.releaseId, artifactManifestSha256: record?.artifactManifestSha256 } : {} }));
  }
  return {
    protocol,
    network: network2,
    rpcUrl,
    rpcSource: rpcEnv !== void 0 ? "env" : "default",
    explorer,
    pool,
    poolSource,
    deployBlock,
    deployBlockSource,
    problems,
    warnings
  };
}
function resolveNetworks(read, deployments) {
  const get = reader(read);
  const protocol = readPrivacyProtocol(get("PRIVACY_PROTOCOL"));
  const warnings = [];
  const list = get("PRIVACY_CHAIN_IDS");
  const single = get("PRIVACY_CHAIN_ID");
  let mode;
  let ids;
  if (list !== void 0) {
    mode = "multi";
    ids = parseChainIdList(list);
    if (single !== void 0) warnings.push("PRIVACY_CHAIN_ID is ignored because PRIVACY_CHAIN_IDS is set");
  } else if (single !== void 0) {
    mode = "legacy";
    ids = [parseChainId(single, "PRIVACY_CHAIN_ID")];
  } else {
    mode = "multi";
    ids = DEFAULT_CHAIN_IDS;
  }
  const served = NETWORKS.filter((n) => ids.includes(n.chainId));
  if (mode === "multi") {
    for (const name of NETWORK_ENV_VARS) {
      if (get(name) !== void 0) {
        warnings.push(`${name} has no network suffix and is ignored; set ${served.map((n) => `${name}_${n.chainId}`).join(" or ")}`);
      }
    }
  }
  for (const n of NETWORKS) {
    if (served.includes(n)) continue;
    const set = NETWORK_ENV_VARS.map((name) => `${name}_${n.chainId}`).filter((name) => get(name) !== void 0);
    if (set.length > 0) warnings.push(`${set.join(", ")} ${set.length === 1 ? "is" : "are"} ignored: ${n.name} (${n.chainId}) is not served`);
  }
  const networks = served.map((n) => resolveOne(n, get, mode, deployments[n.chainId], protocol));
  return { protocol, mode, networks, warnings };
}

// server/privacy/aspSignerPolicy.ts
import { privateKeyToAccount } from "viem/accounts";

// shared/privacy/abi.ts
import { parseAbi } from "viem";
var PRIVACY_POOL_ABI = parseAbi([
  // ── views ──
  "function SCOPE() view returns (uint256)",
  "function ASSET() view returns (address)",
  "function TREE_DEPTH() view returns (uint32)",
  "function owner() view returns (address)",
  "function aspPostman() view returns (address)",
  "function dead() view returns (bool)",
  "function minDeposit() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function nextIndex() view returns (uint32)",
  "function getLastRoot() view returns (uint256)",
  "function isKnownRoot(uint256 root) view returns (bool)",
  "function currentASPRoot() view returns (uint256)",
  "function isKnownASPRoot(uint256 root) view returns (bool)",
  // the association-set root ring: slot i of 16, the slot of the newest post, and the ring's size (public getters)
  "function aspRoots(uint256) view returns (uint256)",
  "function currentASPRootIndex() view returns (uint32)",
  "function ASP_ROOT_HISTORY_SIZE() view returns (uint32)",
  "function nullifierHashes(uint256) view returns (bool)",
  "function commitments(uint256) view returns (bool)",
  "function depositors(uint256 label) view returns (address)",
  "function computeContext((address recipient,address relayer,uint256 fee,uint256 deadline) w) view returns (uint256)",
  // ── user actions ──
  "function deposit(uint256 precommitment) payable returns (uint256 commitment)",
  "function withdraw((address recipient,address relayer,uint256 fee,uint256 deadline) w, (uint256[2] pA,uint256[2][2] pB,uint256[2] pC) proof, uint256[6] pubSignals)",
  "function ragequit((uint256[2] pA,uint256[2][2] pB,uint256[2] pC) proof, uint256[4] pubSignals)",
  // ── admin ──
  "function updateASPRoot(uint256 root, string cid)",
  "function windDown()",
  "function setASPPostman(address postman)",
  "function setMinDeposit(uint256 value)",
  "function transferOwnership(address newOwner)",
  // ── events ──
  "event Deposited(address indexed depositor, uint256 commitment, uint256 label, uint256 value, uint256 precommitment, uint32 leafIndex)",
  "event Withdrawn(address indexed recipient, address indexed relayer, uint256 value, uint256 fee, uint256 spentNullifier, uint256 newCommitment, uint32 leafIndex)",
  "event Ragequit(address indexed ragequitter, uint256 commitment, uint256 label, uint256 value)",
  "event LeafInserted(uint32 indexed leafIndex, uint256 leaf, uint256 root)",
  "event ASPRootUpdated(uint256 indexed root, string cid)",
  "event PoolDied()",
  "event ASPPostmanUpdated(address indexed postman)",
  "event MinDepositUpdated(uint256 value)",
  "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
  // ── errors ──
  "error PoolIsDead()",
  "error InvalidDepositValue()",
  "error InvalidFieldElement()",
  "error UnknownStateRoot()",
  "error UnknownASPRoot()",
  "error NullifierAlreadySpent()",
  "error InvalidProof()",
  "error ContextMismatch()",
  "error InvalidWithdrawal()",
  "error Expired()",
  "error UnknownCommitment()",
  "error NotDepositor()",
  "error TransferFailed()",
  "error Unauthorized()",
  "error Reentrancy()"
]);

// shared/privacy/deployments.ts
var DEPLOYMENTS = {
  46630: {
    chainId: 46630,
    pool: "0xbBc4362133e4d50157206Cc907909d0C0211913f",
    withdrawVerifier: "0x7594c1923973Ee026040e935DF93244A41de7977",
    commitmentVerifier: "0xfB1BFc18294a884B040f3e4B633A08f1D577ffE2",
    owner: "0x2629cCae35E1e6F5958ed618a75DE28d08763bC4",
    aspPostman: "0x4D62c8c148a847788C385b436ed760BDe5b1b80C",
    scope: "6737352968100009709496304954471303060616745443515941364061740903211996795929",
    minDepositWei: "0",
    deployBlock: "154136323",
    protocol: "hylsia-pp-v1",
    deployer: "0x2629cCae35E1e6F5958ed618a75DE28d08763bC4",
    libraries: [
      { name: "PoseidonT3", address: "0xfF4044510b61A631aB192cd4F60D45731c0C12f3" },
      { name: "PoseidonT4", address: "0xa553216D49F01C26E2a8Ed86860D4c789C194b33" }
    ],
    txHashes: {
      PoseidonT3: "0x801a0a5fefc23701216df5bfd80768d9c74e13be72dfc2fdb9861f092a3a5c0f",
      PoseidonT4: "0x4bcc5ca8aaf5696aae0a06919fccabca29d2ffc96a33c7fb0566151b3eb41c32",
      WithdrawVerifier: "0x0ced1b4fe3c1369356b91b5b5b096d61c52cbc83d53bcc393d415a66d23cccd4",
      CommitmentVerifier: "0xc138fc01a667c1de4952dab283f90a0711e6462072086cd10b2a97e05b2608a8",
      PrivacyPool: "0x3ee049e43af2f4e13f6cbff628a81a8dc623a88badda1497febc47677cea92f0"
    },
    poolReceiptBlock: "154136462",
    vkeySha256: {
      withdraw: "1dc4aa6699fd8c403c9322bda1b63c01ed87c28c73dd993f3f188d497936d2a1",
      commitment: "139d663703e1607edee64c2331550b890396e9f7afb809bde18ef9826dbb2db1"
    },
    verifierCodeHash: {
      withdraw: "0x3bdf7a4e9b6a8bd47e8cc30763620df25c55403c9a02a933ba63cdef5a25a798",
      commitment: "0x09c640bbc3f61d947a4458483371c5e0a9df29ed80fc0824c27e43970fbe122b"
    }
  }
};

// contracts/deployments/1.json
var __default = {
  chainId: 1,
  protocol: "hylsia-pp-v2-eth",
  pool: "0xAC84cFAC0a7C55760197b0681576CD27837cCfea",
  withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
  commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
  owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  scope: "19862275661092037214311706317823814540136185778625368978903287973627071173463",
  minDepositWei: "0",
  deployBlock: "26465235",
  releaseId: "23f30ccaa7c30be08724c67b226d37d51b6d4a0310866807f4c73637e54031ef",
  artifactManifestSha256: "546ae336183d51bf580d7118b5a945581d6d2bdbb988b12d305e338350e55c32",
  vkeySha256: {
    withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
    commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
  },
  verifierCodeHash: {
    withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
    commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
  },
  trustModel: "single-operator",
  independentReview: false,
  operatorAuthorizationSha256: "ecd6d65007865ec76ece0137cf01c804745e067a13b0f33ef7ad07b015a3d96c",
  operatorAuthorizationEvidence: "docs/security/ethereum-mainnet-single-operator-release.json",
  libraries: [
    {
      name: "PoseidonT3",
      address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
    },
    {
      name: "PoseidonT4",
      address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
    }
  ],
  txHashes: {
    PoseidonT3: "0x5d9d5660cfb5044a54d307bc223c2c7c2c2477a887b154c0c55c93f7a319a008",
    PoseidonT4: "0x3aae98edcdfeabbd6b1394555f725dae225739e355ea040d6f5942d859290543",
    WithdrawVerifierV2ETH: "0x80455e20ca3c0eba153344f28e9f30628be56ab1cd21ac4ef52ee1f1ceaf9c4a",
    CommitmentVerifierV2ETH: "0xf4783439d13944e802dc7ea09d6c631fd69ba005c44fa5b407e58294e4bf906c",
    PrivacyPoolV2ETH: "0xd22547f4a1c6c89eb3bfd938bcbedf76117e2b94a7f791eae4e91b5202eabc32"
  },
  poolReceiptBlock: "26465235"
};

// contracts/deployments/4663.json
var __default2 = {
  chainId: 4663,
  protocol: "hylsia-pp-v2-eth",
  pool: "0xAC84cFAC0a7C55760197b0681576CD27837cCfea",
  withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
  commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
  owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  scope: "10331948814408676251683703389373820073260293226276727322470677389033395648065",
  minDepositWei: "0",
  deployBlock: "120668703",
  releaseId: "dfae896b8433c612d8da5dcde8dfcc2c402a3dd63dab8134d1304409b947be4a",
  artifactManifestSha256: "835e3fef5f0c114830e2f39b6120806db02691588bab9a75f34a1a5a55568b71",
  vkeySha256: {
    withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
    commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
  },
  verifierCodeHash: {
    withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
    commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
  },
  trustModel: "single-operator",
  independentReview: false,
  operatorAuthorizationSha256: "35d4a174bd92c35a50c69134d988b8a344a9730a10a110a71d168cee52185cb6",
  operatorAuthorizationEvidence: "docs/security/robinhood-mainnet-single-operator-release.json",
  libraries: [
    {
      name: "PoseidonT3",
      address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
    },
    {
      name: "PoseidonT4",
      address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
    }
  ],
  txHashes: {
    PoseidonT3: "0x626e460229bb2b171058176202761f50d7f00440e618ebdad1cb098125dfeebc",
    PoseidonT4: "0xe04c31d15e3b3d5e8802c2104d744649f2df5609b17958c217d834d7d2e17c57",
    WithdrawVerifierV2ETH: "0xab012d9a397033b09079adf335b100b63dd0237eae3023aa9c57b2791531946c",
    CommitmentVerifierV2ETH: "0xbb79d663597706e89294aa3188ab43bdff82f950451524ac69b1cfc28f4dddc0",
    PrivacyPoolV2ETH: "0x6fca5826b1d7a28db8143026cbddf9a76e3ef14594df1b21197bf2c5805bb407"
  },
  poolReceiptBlock: "120668703"
};

// shared/privacy/assets.ts
import { formatUnits, parseUnits } from "viem";
var POOL_ASSETS = Object.freeze({
  eth: Object.freeze({
    id: "eth",
    symbol: "ETH",
    name: "Ether",
    decimals: 18,
    kind: "native",
    logo: "/crypto-icons/eth.svg",
    tokens: {},
    source: "https://docs.robinhood.com/chain/connecting/"
  }),
  usdg: Object.freeze({
    id: "usdg",
    symbol: "USDG",
    name: "Global Dollar",
    decimals: 6,
    kind: "erc20",
    logo: "/crypto-icons/usdg.png",
    tokens: {
      1: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
      4663: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"
    },
    source: "https://docs.paxos.com/guides/stablecoin/usdg/mainnet"
  }),
  usdc: Object.freeze({
    id: "usdc",
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    kind: "erc20",
    logo: "/crypto-icons/usdc.svg",
    tokens: { 1: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
    source: "https://developers.circle.com/stablecoins/usdc-contract-addresses"
  }),
  usdt: Object.freeze({
    id: "usdt",
    symbol: "USDT",
    name: "Tether USD",
    decimals: 6,
    kind: "erc20",
    logo: "/crypto-icons/usdt.svg",
    tokens: { 1: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
    source: "https://tether.to/en/supported-protocols/"
  })
});
var POOL_ASSET_IDS = Object.freeze(Object.keys(POOL_ASSETS));
var isPoolAssetId = (value) => typeof value === "string" && Object.hasOwn(POOL_ASSETS, value);
function readPoolAsset(value) {
  const asset = value?.trim() || "eth";
  if (!isPoolAssetId(asset)) throw new Error("Unsupported privacy pool asset");
  return asset;
}
function assetAddress(asset, chainId2) {
  const definition = POOL_ASSETS[asset];
  if (definition.kind === "native") return NATIVE_ASSET;
  return definition.tokens[chainId2] ?? null;
}
function standardAmountsForAsset(asset) {
  const unit = 10n ** BigInt(POOL_ASSETS[asset].decimals);
  return asset === "eth" ? [unit / 100n, unit / 20n, unit / 10n, unit / 2n, unit, 5n * unit] : [10n, 50n, 100n, 500n, 1000n].map((value) => value * unit);
}
function parseAssetAmount(text2, asset) {
  const value = text2.trim();
  if (!/^\d*(\.\d*)?$/.test(value) || value === "" || value === ".") return null;
  if ((value.split(".")[1]?.length ?? 0) > POOL_ASSETS[asset].decimals) return null;
  try {
    return parseUnits(value, POOL_ASSETS[asset].decimals);
  } catch {
    return null;
  }
}

// shared/privacy/depositLimits.ts
import { erc20Abi } from "viem";

// config/flagship-beta.json
var flagship_beta_default = {
  chainId: 1,
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  assetId: "usdc",
  maxDeposit: "100",
  maxPoolBalance: "1000",
  depositAmounts: ["50", "100"],
  allowCustomAmounts: true,
  refreshIntervalMs: 15e3,
  comparisonMaxAgeMs: 3e4
};

// contracts/deployments/erc20/1-usdc.json
var usdc_default = {
  chainId: 1,
  protocol: "hylsia-pp-v2-erc20",
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  asset: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  assetId: "usdc",
  assetDecimals: 6,
  withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
  commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
  owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  scope: "15410763118716183564974661413811774951027259157288217608540897655048128261401",
  minDepositWei: "0",
  deployBlock: "26472102",
  poolReceiptBlock: "26472102",
  releaseId: "8827961ebd149f3bab8e00aaf23d0d33382bf21ca6a07755151ccb69c322c487",
  artifactManifestSha256: "8cbf222c80d745e50da7d63ce127ba333fc19551d40240b149274351997a78d1",
  vkeySha256: {
    withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
    commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
  },
  verifierCodeHash: {
    withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
    commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
  },
  libraries: [
    {
      name: "PoseidonT3",
      address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
    },
    {
      name: "PoseidonT4",
      address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
    }
  ],
  txHashes: {
    PrivacyPoolV2ERC20: "0x4785aabfe24ebd264445e26e36fa5327c9968e8b82144131429d2a1839ccd214"
  },
  trustModel: "single-operator",
  independentReview: false,
  operatorAuthorizationEvidence: "docs/security/ethereum-mainnet-usdc-v2-2026-11-23-authorization.json",
  operatorAuthorizationSha256: "ba29fb624afa9ad591f31466420a5024dcbc4443d9072a7640e9e145b87bd8e0",
  runtimeCodeHash: "0xc28393aa5dd0d4c6b1ff42abecca7048d80839358a5fc7c24b31c0cbdbad0443",
  tokenCodeHash: "0xd80d4b7c890cb9d6a4893e6b52bc34b56b25335cb13716e0d1d31383e6b41505",
  deploymentGasUsed: "3444112",
  deploymentCostWei: "418625789848112"
};

// config/robinhood-usdg-beta.json
var robinhood_usdg_beta_default = {
  chainId: 4663,
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  assetId: "usdg",
  maxDeposit: "100",
  maxPoolBalance: "1000",
  depositAmounts: ["50", "100"],
  allowCustomAmounts: true,
  refreshIntervalMs: 15e3,
  comparisonMaxAgeMs: 3e4
};

// contracts/deployments/erc20/4663-usdg.json
var usdg_default = {
  chainId: 4663,
  protocol: "hylsia-pp-v2-erc20",
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  assetId: "usdg",
  assetDecimals: 6,
  withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
  commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
  owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
  scope: "12436577349207685172323914371779198958796131460586175116917917137429741002578",
  minDepositWei: "0",
  deployBlock: "120779675",
  poolReceiptBlock: "120779675",
  releaseId: "27677d77f35429546db53c49bae318d9e38724c213eb4330ef82bb57c72d9d77",
  artifactManifestSha256: "f6d031d9f32860228dcc1f35459fdea06fb71bb0ecd9ab41a163d9523e20dcdb",
  vkeySha256: {
    withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
    commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
  },
  verifierCodeHash: {
    withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
    commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
  },
  libraries: [
    {
      name: "PoseidonT3",
      address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
    },
    {
      name: "PoseidonT4",
      address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
    }
  ],
  txHashes: {
    PrivacyPoolV2ERC20: "0xb43a0ad53f62cac7da680c64703bf36f8f9e0de3a5bc656af5296ca194df2309"
  },
  trustModel: "single-operator",
  independentReview: false,
  operatorAuthorizationEvidence: "docs/security/robinhood-mainnet-usdg-v2-2026-11-23-authorization.json",
  operatorAuthorizationSha256: "6c981ba5d482ff683baad3db13f8d3c11af8ecc1b94e8a54c709ad16a2b3b527",
  runtimeCodeHash: "0x0008292487588bbcdc2ac20720194560253b12942aa0e178f1d905b3c24f64fa",
  tokenCodeHash: "0x864cc9ad53b338b82da1f7cab85ab0b3d5c8861acb422b6fec63cf36234f36a6",
  deploymentGasUsed: "3444100",
  deploymentCostWei: "68930217400000"
};

// shared/privacy/depositLimits.ts
function createBetaPolicy(config, record) {
  const assetId = config.assetId;
  if (assetId !== "usdc" && assetId !== "usdg")
    throw new Error("Invalid beta token configuration");
  const asset = assetAddress(assetId, config.chainId);
  const units = (value) => {
    const parsed = parseAssetAmount(value, assetId);
    if (parsed === null || parsed <= 0n)
      throw new Error("Invalid beta amount configuration");
    return parsed;
  };
  const policy = Object.freeze({
    chainId: config.chainId,
    pool: config.pool,
    assetId,
    asset,
    maxDeposit: units(config.maxDeposit),
    maxPoolBalance: units(config.maxPoolBalance),
    depositAmounts: Object.freeze(config.depositAmounts.map(units)),
    allowCustomAmounts: config.allowCustomAmounts,
    refreshIntervalMs: config.refreshIntervalMs,
    comparisonMaxAgeMs: config.comparisonMaxAgeMs
  });
  if (config.chainId !== record.chainId || config.pool.toLowerCase() !== record.pool.toLowerCase() || assetId !== record.assetId || !asset || asset.toLowerCase() !== record.asset.toLowerCase() || typeof config.allowCustomAmounts !== "boolean" || !policy.depositAmounts.length || new Set(policy.depositAmounts).size !== policy.depositAmounts.length || policy.depositAmounts.some((amount) => amount > policy.maxDeposit) || policy.maxDeposit > policy.maxPoolBalance || !Number.isSafeInteger(config.refreshIntervalMs) || config.refreshIntervalMs <= 0 || !Number.isSafeInteger(config.comparisonMaxAgeMs) || config.comparisonMaxAgeMs < config.refreshIntervalMs) {
    throw new Error("Invalid beta deposit policy");
  }
  return policy;
}
var BETA_DEPOSIT_POLICY = createBetaPolicy(flagship_beta_default, usdc_default);
var ROBINHOOD_BETA_DEPOSIT_POLICY = createBetaPolicy(
  robinhood_usdg_beta_default,
  usdg_default
);
var BETA_DEPOSIT_POLICIES = Object.freeze([
  BETA_DEPOSIT_POLICY,
  ROBINHOOD_BETA_DEPOSIT_POLICY
]);
function betaDepositPolicyFor(ref) {
  if (!ref?.pool || ref.protocol !== void 0 && ref.protocol !== V2_ERC20_PROTOCOL)
    return null;
  const pool = ref.pool;
  return BETA_DEPOSIT_POLICIES.find(
    (policy) => ref.chainId === policy.chainId && pool.toLowerCase() === policy.pool.toLowerCase() && (ref.assetId === void 0 || ref.assetId === policy.assetId) && (ref.asset === void 0 || ref.asset.toLowerCase() === policy.asset.toLowerCase())
  ) ?? null;
}
function betaDepositCapacity(balance, blockNumber, policy = BETA_DEPOSIT_POLICY) {
  if (balance < 0n || blockNumber < 0n)
    throw new Error("Invalid beta capacity snapshot");
  const remaining = balance >= policy.maxPoolBalance ? 0n : policy.maxPoolBalance - balance;
  const maximum = remaining < policy.maxDeposit ? remaining : policy.maxDeposit;
  const available = policy.depositAmounts.filter((amount) => amount <= maximum);
  return {
    chainId: policy.chainId,
    pool: policy.pool,
    asset: policy.asset,
    blockNumber: blockNumber.toString(),
    balanceBaseUnits: balance.toString(),
    remainingBaseUnits: remaining.toString(),
    maxAllowedDepositBaseUnits: (policy.allowCustomAmounts ? maximum : available.reduce((max, amount) => amount > max ? amount : max, 0n)).toString(),
    maxDepositBaseUnits: policy.maxDeposit.toString(),
    maxPoolBalanceBaseUnits: policy.maxPoolBalance.toString(),
    depositAmountsBaseUnits: policy.depositAmounts.map(String),
    availableAmountsBaseUnits: available.map(String),
    full: remaining === 0n,
    soft: true
  };
}
async function readBetaDepositCapacity(client, policy = BETA_DEPOSIT_POLICY) {
  const [chainId2, blockNumber] = await Promise.all([
    client.getChainId(),
    client.getBlockNumber({ cacheTime: 0 })
  ]);
  if (chainId2 !== policy.chainId)
    throw new Error("Beta capacity RPC is on the wrong network");
  const balance = await client.readContract({
    address: policy.asset,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [policy.pool],
    blockNumber
  });
  return betaDepositCapacity(balance, blockNumber, policy);
}

// shared/privacy/applicationPolicy.ts
var LEGACY_DEPOSIT_DISABLED = "Legacy v1 deposits are disabled in this app because of the duplicate-note H-01 issue. Restore your original v1 backup to access existing notes. Withdrawals and public exit remain subject to their normal conditions.";
var MAINTENANCE_DEPOSIT_DISABLED = "This pool is in maintenance. New deposits are disabled in this app while beta deposits are limited to Ethereum USDC and Robinhood Chain USDG. Existing notes, withdrawals and public exit remain accessible under their normal conditions.";
function applicationDepositPolicy(ref) {
  if (!ref?.pool) return { state: "unavailable", allowed: false, reason: "No pool is selected." };
  if (ref.protocol === PROTOCOL_VERSION)
    return { state: "maintenance", allowed: false, reason: LEGACY_DEPOSIT_DISABLED };
  const beta = betaDepositPolicyFor(ref);
  if (beta && ref.assetId === beta.assetId && ref.protocol === V2_ERC20_PROTOCOL)
    return { state: "beta", allowed: true, reason: null };
  if (networkById(ref.chainId)?.kind === "local" && [V2_PROTOCOL, V2_ETH_PROTOCOL, V2_ERC20_PROTOCOL].some((protocol) => protocol === ref.protocol))
    return { state: "development", allowed: true, reason: null };
  return { state: "maintenance", allowed: false, reason: MAINTENANCE_DEPOSIT_DISABLED };
}

// config/erc20-deployments.json
var erc20_deployments_default = [
  {
    chainId: 1,
    protocol: "hylsia-pp-v2-erc20",
    pool: "0x02845158aef237047B741af64178494fe2757fFA",
    asset: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    assetId: "usdc",
    assetDecimals: 6,
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
    owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    scope: "15410763118716183564974661413811774951027259157288217608540897655048128261401",
    minDepositWei: "0",
    deployBlock: "26472102",
    poolReceiptBlock: "26472102",
    releaseId: "8827961ebd149f3bab8e00aaf23d0d33382bf21ca6a07755151ccb69c322c487",
    artifactManifestSha256: "8cbf222c80d745e50da7d63ce127ba333fc19551d40240b149274351997a78d1",
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    verifierCodeHash: {
      withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
      commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
    },
    libraries: [
      {
        name: "PoseidonT3",
        address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
      },
      {
        name: "PoseidonT4",
        address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
      }
    ],
    txHashes: {
      PrivacyPoolV2ERC20: "0x4785aabfe24ebd264445e26e36fa5327c9968e8b82144131429d2a1839ccd214"
    },
    trustModel: "single-operator",
    independentReview: false,
    operatorAuthorizationEvidence: "docs/security/ethereum-mainnet-usdc-v2-2026-11-23-authorization.json",
    operatorAuthorizationSha256: "ba29fb624afa9ad591f31466420a5024dcbc4443d9072a7640e9e145b87bd8e0",
    runtimeCodeHash: "0xc28393aa5dd0d4c6b1ff42abecca7048d80839358a5fc7c24b31c0cbdbad0443",
    tokenCodeHash: "0xd80d4b7c890cb9d6a4893e6b52bc34b56b25335cb13716e0d1d31383e6b41505",
    deploymentGasUsed: "3444112",
    deploymentCostWei: "418625789848112"
  },
  {
    chainId: 1,
    protocol: "hylsia-pp-v2-erc20",
    pool: "0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83",
    asset: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
    assetId: "usdg",
    assetDecimals: 6,
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
    owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    scope: "14511345047725452668180008099525534793715207368539358591040667384552819654546",
    minDepositWei: "0",
    deployBlock: "26472108",
    poolReceiptBlock: "26472108",
    releaseId: "00c81f82768229a1ed28daf675deb77e94eea487ed89554b6dc49f7d3e335857",
    artifactManifestSha256: "d231a81346b91491d336eaff87716e38e5f528c6b6d20c61977f68a65367cc56",
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    verifierCodeHash: {
      withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
      commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
    },
    libraries: [
      {
        name: "PoseidonT3",
        address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
      },
      {
        name: "PoseidonT4",
        address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
      }
    ],
    txHashes: {
      PrivacyPoolV2ERC20: "0x4a0c783566816a4d92774d401a1d0f5aeb530e58b2d8f5c011a829863b5af16f"
    },
    trustModel: "single-operator",
    independentReview: false,
    operatorAuthorizationEvidence: "docs/security/ethereum-mainnet-usdg-v2-2026-11-23-authorization.json",
    operatorAuthorizationSha256: "10c77b90a5e559d80714384a7f59d15a311641cda1ec034d1b595a84d2d0f13b",
    runtimeCodeHash: "0x03f13f7f8ed3970471d1391d792951dec95a6c6ce828906ebe40d0e465625ad5",
    tokenCodeHash: "0x5e4dcb0bb1910f6429e5fe91678990088a51c6d1cfe1b31d05fb9d948cc7867c",
    deploymentGasUsed: "3444112",
    deploymentCostWei: "424751711318592"
  },
  {
    chainId: 4663,
    protocol: "hylsia-pp-v2-erc20",
    pool: "0x02845158aef237047B741af64178494fe2757fFA",
    asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    assetId: "usdg",
    assetDecimals: 6,
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea",
    owner: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    aspPostman: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    deployer: "0x5636835544d9D49f43dfDA695a51dcB398dDE6cF",
    scope: "12436577349207685172323914371779198958796131460586175116917917137429741002578",
    minDepositWei: "0",
    deployBlock: "120779675",
    poolReceiptBlock: "120779675",
    releaseId: "27677d77f35429546db53c49bae318d9e38724c213eb4330ef82bb57c72d9d77",
    artifactManifestSha256: "f6d031d9f32860228dcc1f35459fdea06fb71bb0ecd9ab41a163d9523e20dcdb",
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    verifierCodeHash: {
      withdraw: "0x0026527e326a6236644221ee8af852b9c5ac4c19ef4aa911dff67e9afa2d449c",
      commitment: "0x4d33e76df5bcab30f66c5b7250b7c29a6776bfa44c9a2b9d4c6baf2a260984a7"
    },
    libraries: [
      {
        name: "PoseidonT3",
        address: "0xCd9C4359AEc7C1C778Dea7E95C22B2C509Eea085"
      },
      {
        name: "PoseidonT4",
        address: "0x250E9cb1ddbcca6c2ADB24f34a351daBA7E0DCeB"
      }
    ],
    txHashes: {
      PrivacyPoolV2ERC20: "0xb43a0ad53f62cac7da680c64703bf36f8f9e0de3a5bc656af5296ca194df2309"
    },
    trustModel: "single-operator",
    independentReview: false,
    operatorAuthorizationEvidence: "docs/security/robinhood-mainnet-usdg-v2-2026-11-23-authorization.json",
    operatorAuthorizationSha256: "6c981ba5d482ff683baad3db13f8d3c11af8ecc1b94e8a54c709ad16a2b3b527",
    runtimeCodeHash: "0x0008292487588bbcdc2ac20720194560253b12942aa0e178f1d905b3c24f64fa",
    tokenCodeHash: "0x864cc9ad53b338b82da1f7cab85ab0b3d5c8861acb422b6fec63cf36234f36a6",
    deploymentGasUsed: "3444100",
    deploymentCostWei: "68930217400000"
  }
];

// config/erc20-application-releases.json
var erc20_application_releases_default = [
  {
    chainId: 1,
    pool: "0x02845158aef237047B741af64178494fe2757fFA",
    deployBlock: "26472102",
    releaseId: "8827961ebd149f3bab8e00aaf23d0d33382bf21ca6a07755151ccb69c322c487",
    artifactManifestSha256: "8cbf222c80d745e50da7d63ce127ba333fc19551d40240b149274351997a78d1",
    asset: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    assetId: "usdc",
    assetDecimals: 6,
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea"
  },
  {
    chainId: 1,
    pool: "0x5F6979743D0e7B69D4Ae11Ae039f780Fbbd4Ca83",
    deployBlock: "26472108",
    releaseId: "00c81f82768229a1ed28daf675deb77e94eea487ed89554b6dc49f7d3e335857",
    artifactManifestSha256: "d231a81346b91491d336eaff87716e38e5f528c6b6d20c61977f68a65367cc56",
    asset: "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
    assetId: "usdg",
    assetDecimals: 6,
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea"
  },
  {
    chainId: 4663,
    pool: "0x02845158aef237047B741af64178494fe2757fFA",
    deployBlock: "120779675",
    releaseId: "27677d77f35429546db53c49bae318d9e38724c213eb4330ef82bb57c72d9d77",
    artifactManifestSha256: "f6d031d9f32860228dcc1f35459fdea06fb71bb0ecd9ab41a163d9523e20dcdb",
    asset: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    assetId: "usdg",
    assetDecimals: 6,
    vkeySha256: {
      withdraw: "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501",
      commitment: "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c"
    },
    withdrawVerifier: "0x3482C211042894457b48F1870Fc83731cd085B13",
    commitmentVerifier: "0x0170A74750475BF45DEd1b1873d63Ca583EE42Ea"
  }
];

// shared/privacy/erc20Deployments.ts
var ERC20_DEPLOYMENTS = Object.freeze(erc20_deployments_default);
var APPLICATION_PINS = erc20_application_releases_default;
function isAuthorizedERC20Deployment(record) {
  if (record.protocol !== V2_ERC20_PROTOCOL || !isPoolAssetId(record.assetId) || record.assetId === "eth" || !record.asset) return false;
  if (!/^[0-9a-f]{64}$/.test(record.releaseId ?? "") || !/^[0-9a-f]{64}$/.test(record.artifactManifestSha256 ?? "") || !/^[0-9a-f]{64}$/.test(record.vkeySha256?.withdraw ?? "") || !/^[0-9a-f]{64}$/.test(record.vkeySha256?.commitment ?? "")) return false;
  const token = assetAddress(record.assetId, record.chainId);
  if (!token || token.toLowerCase() !== record.asset.toLowerCase() || record.assetDecimals !== POOL_ASSETS[record.assetId].decimals) return false;
  try {
    if (BigInt(record.scope) !== computeScope(record.pool, record.chainId, token)) return false;
  } catch {
    return false;
  }
  return APPLICATION_PINS.some((pin) => pin.chainId === record.chainId && pin.assetId === record.assetId && pin.asset?.toLowerCase() === record.asset?.toLowerCase() && pin.assetDecimals === record.assetDecimals && pin.pool.toLowerCase() === record.pool.toLowerCase() && pin.deployBlock === record.deployBlock && pin.releaseId === record.releaseId && pin.artifactManifestSha256 === record.artifactManifestSha256 && pin.vkeySha256?.withdraw === record.vkeySha256?.withdraw && pin.vkeySha256?.commitment === record.vkeySha256?.commitment && pin.withdrawVerifier.toLowerCase() === record.withdrawVerifier.toLowerCase() && pin.commitmentVerifier.toLowerCase() === record.commitmentVerifier.toLowerCase());
}
function erc20DeploymentsForAsset(asset) {
  return Object.fromEntries(ERC20_DEPLOYMENTS.filter((record) => record.assetId === asset).map((record) => [record.chainId, record]));
}

// shared/privacy/applicationProfiles.ts
var APPLICATION_PROFILES = Object.freeze({
  "robinhood-testnet": Object.freeze({
    chainId: 46630,
    label: "Robinhood Chain Testnet",
    short: "Testnet",
    detail: "Testnet ETH \xB7 Chain 46630",
    protocol: "hylsia-pp-v1"
  }),
  "robinhood-mainnet": Object.freeze({
    chainId: 4663,
    label: "Robinhood Chain Mainnet",
    short: "Robinhood",
    detail: "Native ETH \xB7 Chain 4663",
    protocol: V2_ETH_PROTOCOL
  }),
  "ethereum-mainnet": Object.freeze({
    chainId: 1,
    label: "Ethereum Mainnet",
    short: "Ethereum",
    detail: "Native ETH \xB7 Chain 1",
    protocol: V2_ETH_PROTOCOL
  })
});
var APPLICATION_PROFILE_NAMES = Object.freeze(
  Object.keys(APPLICATION_PROFILES)
);
function mainnetApplicationEnabled(value, production) {
  const setting = value?.trim();
  return setting === "true" || !setting && production;
}
var ETHEREUM_APPLICATION_RELEASE = Object.freeze(
  __default
);
var ROBINHOOD_APPLICATION_RELEASE = Object.freeze(
  __default2
);
var APPLICATION_RELEASE_PINS = Object.freeze({
  1: Object.freeze({
    pool: "0xac84cfac0a7c55760197b0681576cd27837ccfea",
    deployBlock: "26465235",
    releaseId: "23f30ccaa7c30be08724c67b226d37d51b6d4a0310866807f4c73637e54031ef",
    artifactManifestSha256: "546ae336183d51bf580d7118b5a945581d6d2bdbb988b12d305e338350e55c32"
  }),
  4663: Object.freeze({
    pool: "0xac84cfac0a7c55760197b0681576cd27837ccfea",
    deployBlock: "120668703",
    releaseId: "dfae896b8433c612d8da5dcde8dfcc2c402a3dd63dab8134d1304409b947be4a",
    artifactManifestSha256: "835e3fef5f0c114830e2f39b6120806db02691588bab9a75f34a1a5a55568b71"
  })
});
function isAuthorizedApplicationRelease(record) {
  if (record.protocol === V2_ERC20_PROTOCOL) return isAuthorizedERC20Deployment(record);
  if (record.chainId !== 1 && record.chainId !== 4663) return false;
  const pin = APPLICATION_RELEASE_PINS[record.chainId];
  return record.protocol === V2_ETH_PROTOCOL && record.pool.toLowerCase() === pin.pool && record.deployBlock === pin.deployBlock && record.releaseId === pin.releaseId && record.artifactManifestSha256 === pin.artifactManifestSha256 && record.vkeySha256?.withdraw === "62ae70c88b314b5080db766eb827fabdfa55851d9c705dbaea46073b643a7501" && record.vkeySha256?.commitment === "215abe623499ff1c7a3cafaa6dd3799d383449bd55f1b88ddd665fce6c8b7e7c";
}
var APPLICATION_DEPLOYMENTS = Object.freeze({
  ...DEPLOYMENTS,
  1: ETHEREUM_APPLICATION_RELEASE,
  4663: ROBINHOOD_APPLICATION_RELEASE
});
function applicationDeploymentsForAsset(asset) {
  return asset === "eth" ? APPLICATION_DEPLOYMENTS : erc20DeploymentsForAsset(asset);
}
function applicationProfileAvailable(profile, asset = "eth") {
  if (profile === "robinhood-testnet") return asset === "eth";
  const record = applicationDeploymentsForAsset(asset)[APPLICATION_PROFILES[profile].chainId];
  return !!record && isAuthorizedApplicationRelease(record);
}
function applicationProfileForChain(chainId2) {
  return APPLICATION_PROFILE_NAMES.find((profile) => APPLICATION_PROFILES[profile].chainId === chainId2) ?? null;
}
function applicationProfileReader(read, profile, asset = readPoolAsset(read("PRIVACY_ASSET"))) {
  const selected = APPLICATION_PROFILES[profile];
  const record = applicationDeploymentsForAsset(asset)[selected.chainId];
  return (name) => {
    if (name === "PRIVACY_ASSET") return asset;
    if (name === "PRIVACY_CHAIN_IDS")
      return String(selected.chainId);
    if (name === "PRIVACY_CHAIN_ID") return void 0;
    if (name === "PRIVACY_PROTOCOL")
      return asset === "eth" ? selected.protocol : V2_ERC20_PROTOCOL;
    if (asset !== "eth") {
      if (name === `PRIVACY_POOL_ADDRESS_${selected.chainId}`) return record?.pool;
      if (name === `PRIVACY_POOL_DEPLOY_BLOCK_${selected.chainId}`) return record?.deployBlock;
      if (/^PRIVACY_RELAYER_MIN_FEE_WEI(?:_\d+)?$/.test(name)) return read(`${name}_${asset.toUpperCase()}`);
      if (/^PRIVACY_(?:ASP_POSTMAN|RELAYER)_PRIVATE_KEY(?:_\d+)?(?:_FILE)?$/.test(name)) {
        const file = name.endsWith("_FILE");
        const base = file ? name.slice(0, -5) : name;
        return read(`${base}_${asset.toUpperCase()}${file ? "_FILE" : ""}`);
      }
    }
    if (profile !== "robinhood-testnet" && /^PRIVACY_(?:ASP_POSTMAN|RELAYER)_PRIVATE_KEY(?:_FILE)?$/.test(name))
      return void 0;
    return read(name);
  };
}
function resolveApplicationNetworks(read) {
  const asset = readPoolAsset(read("PRIVACY_ASSET"));
  const enabled = mainnetApplicationEnabled(
    read("PRIVACY_ENABLE_MAINNET_APP"),
    read("NODE_ENV") === "production"
  );
  const deployments = enabled ? applicationDeploymentsForAsset(asset) : asset === "eth" ? DEPLOYMENTS : {};
  const resolved = resolveNetworks(read, deployments);
  if (!enabled) return resolved;
  for (const item of resolved.networks) {
    const release = deployments[item.network.chainId];
    if (!release || !isAuthorizedApplicationRelease(release) || item.network.chainId !== release.chainId || item.protocol !== release.protocol || item.pool?.toLowerCase() !== release.pool.toLowerCase() || item.deployBlock !== BigInt(release.deployBlock))
      continue;
    item.problems = item.problems.filter(
      (problem) => problem !== "mainnet_release_blocked"
    );
    item.warnings = item.warnings.filter(
      (message) => !message.startsWith("Mainnet release blocked:")
    );
    item.warnings.push(
      `Owner-authorized single-operator ${item.network.name} release; not independently audited. Publisher signatures are approved in its wallet.`
    );
  }
  return resolved;
}

// server/privacy/aspSignerPolicy.ts
async function requireDedicatedASPSigner(cfg, client, signer) {
  if (!isMainnetChainId(cfg.chainId)) return;
  const [chainId2, owner, postman] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: cfg.pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "owner"
    }),
    client.readContract({
      address: cfg.pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "aspPostman"
    })
  ]);
  const record = applicationDeploymentsForAsset(cfg.assetId ?? "eth")[cfg.chainId];
  const same = (a) => a?.toLowerCase() === signer.toLowerCase();
  const relayer = cfg.relayerPrivateKey ? privateKeyToAccount(cfg.relayerPrivateKey).address : null;
  if (chainId2 !== cfg.chainId || !same(postman) || same(owner) || same(record?.owner) || same(record?.deployer) || same(relayer))
    throw new Error(
      "Mainnet ASP automation requires the authorized dedicated publisher, separate from owner, deployer and relayer."
    );
}

// shared/privacy/aspAutomation.ts
import { z } from "zod";
var aspWorkerStatusSchema = z.object({
  version: z.literal(1),
  chainId: z.literal(1),
  pool: z.string().regex(/^0x[\da-fA-F]{40}$/),
  publisher: z.string().regex(/^0x[\da-fA-F]{40}$/),
  intervalSeconds: z.number().int().min(10).max(3600),
  checkedAt: z.number().int().nonnegative(),
  outcome: z.enum([
    "starting",
    "idle",
    "posted",
    "waiting",
    "unfunded",
    "policy_error",
    "failed",
    "stopped"
  ]),
  lastSubmittedAt: z.number().int().nonnegative().nullable(),
  txHash: z.string().regex(/^0x[\da-fA-F]{64}$/).nullable()
}).strict();
function workerIsFresh(worker, now = Date.now()) {
  if (!worker || !aspWorkerStatusSchema.safeParse(worker).success) return false;
  const age = now - worker.checkedAt;
  return worker.checkedAt > 0 && age >= 0 && age <= Math.max(12e4, worker.intervalSeconds * 3e3);
}
function workerIsHealthy(worker, now = Date.now()) {
  return !!worker && workerIsFresh(worker, now) && ["idle", "posted", "waiting"].includes(worker.outcome);
}

// server/privacy/chain.ts
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount as privateKeyToAccount3 } from "viem/accounts";

// server/privacy/config.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { TRPCError } from "@trpc/server";
import { privateKeyToAccount as privateKeyToAccount2 } from "viem/accounts";

// server/privacy/assetContext.ts
import { AsyncLocalStorage } from "node:async_hooks";
var context = new AsyncLocalStorage();
var requestPoolAsset = () => context.getStore() ?? "eth";
function withPoolAsset(asset, operation) {
  return context.run(asset, operation);
}
var poolAssetMiddleware = (req, res, next) => {
  const value = req.headers["x-hylsia-asset"];
  if (value !== void 0 && (typeof value !== "string" || !isPoolAssetId(value))) {
    res.status(400).json({ error: "Unsupported pool asset" });
    return;
  }
  res.vary("x-hylsia-asset");
  withPoolAsset(value ?? "eth", next);
};
var poolAssetResponseMeta = () => ({
  headers: new Headers({ Vary: "x-hylsia-asset", "Cache-Control": "no-store" })
});

// shared/privacy/poseidon.ts
import { poseidon1 } from "poseidon-lite/poseidon1";
import { poseidon2 } from "poseidon-lite/poseidon2";
import { poseidon3 } from "poseidon-lite/poseidon3";
import { poseidon4 } from "poseidon-lite/poseidon4";
var hash2 = (a, b) => poseidon2([a, b]);

// shared/privacy/merkleTree.ts
function computeZeros(depth = TREE_DEPTH, zero = ZERO_VALUE) {
  const zeros = [zero];
  for (let i = 0; i < depth; i++) zeros.push(hash2(zeros[i], zeros[i]));
  return zeros;
}
var MerkleTree = class _MerkleTree {
  depth;
  zeros;
  /** layers[0] = leaves, layers[depth] = [root] */
  layers;
  constructor(depth = TREE_DEPTH, leaves = [], zero = ZERO_VALUE) {
    if (depth < 1 || depth > 32) throw new Error("unsupported depth");
    this.depth = depth;
    this.zeros = computeZeros(depth, zero);
    this.layers = Array.from({ length: depth + 1 }, () => []);
    for (const leaf of leaves) this.insert(leaf);
  }
  get size() {
    return this.layers[0].length;
  }
  get capacity() {
    return 2 ** this.depth;
  }
  get leaves() {
    return this.layers[0];
  }
  get root() {
    return this.layers[this.depth][0] ?? this.zeros[this.depth];
  }
  node(level, index) {
    return this.layers[level][index] ?? this.zeros[level];
  }
  insert(leaf) {
    if (leaf < 0n || leaf >= SNARK_SCALAR_FIELD) throw new Error("leaf out of field");
    if (this.size >= this.capacity) throw new Error("tree is full");
    let index = this.size;
    this.layers[0].push(leaf);
    for (let level = 0; level < this.depth; level++) {
      const parentIndex = index >> 1;
      const left = this.node(level, parentIndex * 2);
      const right = this.node(level, parentIndex * 2 + 1);
      this.layers[level + 1][parentIndex] = hash2(left, right);
      index = parentIndex;
    }
    return this.size - 1;
  }
  indexOf(leaf) {
    return this.layers[0].indexOf(leaf);
  }
  has(leaf) {
    return this.indexOf(leaf) !== -1;
  }
  /**
   * Node (level, index) of the tree made of only the first `size` leaves. Nodes whose leaves all lie
   * below `size` are the same as in this tree, nodes past it are zeros; only the O(depth) nodes that
   * straddle `size` are hashed again.
   */
  nodeAt(level, index, size) {
    const span = 2 ** level;
    const first = index * span;
    if (first >= size) return this.zeros[level];
    if (first + span <= size) return this.node(level, index);
    return hash2(this.nodeAt(level - 1, index * 2, size), this.nodeAt(level - 1, index * 2 + 1, size));
  }
  /** Root this tree had when it held only its first `size` leaves (an earlier snapshot, e.g. an older association-set root). */
  rootAt(size) {
    if (!Number.isInteger(size) || size < 0 || size > this.size) throw new Error("size out of range");
    return size === this.size ? this.root : this.nodeAt(this.depth, 0, size);
  }
  /** Membership proof for leaf `index`, against the root of the first `size` leaves (default: all of them). */
  proof(index, size = this.size) {
    if (!Number.isInteger(size) || size < 0 || size > this.size) throw new Error("size out of range");
    if (index < 0 || index >= size) throw new Error("leaf index out of range");
    const full = size === this.size;
    const siblings = [];
    let idx = index;
    for (let level = 0; level < this.depth; level++) {
      siblings.push(full ? this.node(level, idx ^ 1) : this.nodeAt(level, idx ^ 1, size));
      idx >>= 1;
    }
    return { leaf: this.layers[0][index], index, siblings, root: this.rootAt(size) };
  }
  static verify(proof, depth = TREE_DEPTH) {
    if (proof.siblings.length !== depth) return false;
    let hash = proof.leaf;
    let idx = proof.index;
    for (let level = 0; level < depth; level++) {
      const sibling = proof.siblings[level];
      hash = idx & 1 ? hash2(sibling, hash) : hash2(hash, sibling);
      idx >>= 1;
    }
    return hash === proof.root;
  }
  /** Root the tree had after exactly `count` leaves were inserted (for ASP snapshots). */
  static rootOf(leaves, depth = TREE_DEPTH) {
    return new _MerkleTree(depth, [...leaves]).root;
  }
};

// shared/privacy/screening.ts
var ASP_POLICY_VERSION = 1;
var MAX_RECIPE_EXCLUSIONS = 500;
var MAX_EXCLUSION_ENTRIES = 1e4;
var MAX_EXCLUSION_NOTE_CHARS = 500;
var MAX_INCLUSION_DELAY_SECONDS = 604800;
var EXCLUSION_REASON_CODES = Object.freeze(["sanctions", "stolen-funds", "fraud", "legal-order", "test"]);
var EXCLUSION_REASONS = Object.freeze({
  sanctions: Object.freeze({ title: "Sanctions", text: "the depositing address is on a public sanctions list." }),
  "stolen-funds": Object.freeze({ title: "Stolen funds", text: "the deposit was reported as coming from stolen funds." }),
  fraud: Object.freeze({ title: "Fraud", text: "the deposit was reported as coming from a scam or fraud." }),
  "legal-order": Object.freeze({ title: "Legal order", text: "a court or regulator ordered the operator to exclude it." }),
  test: Object.freeze({ title: "Test", text: "an exclusion made on the testnet to test screening." })
});
function isExclusionReason(v) {
  return typeof v === "string" && EXCLUSION_REASON_CODES.includes(v);
}
var isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isUint = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
var byPosition = (a, b) => a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1;
var isBefore = (e, at) => byPosition(e, at) < 0;
var infos = /* @__PURE__ */ new WeakMap();
function infoOf(events) {
  const hit = infos.get(events);
  if (hit && hit.length === events.length) return hit.info;
  const deposits = events.filter((e) => e.kind === "deposit").sort((a, b) => a.leafIndex - b.leafIndex);
  const ordinal = /* @__PURE__ */ new Map();
  deposits.forEach((d, i) => {
    if (!ordinal.has(d.label)) ordinal.set(d.label, i);
  });
  const leaves = /* @__PURE__ */ new Set();
  for (const e of events) if (e.kind === "deposit" || e.kind === "withdraw") leaves.add(e.leafIndex);
  let contiguous = 0;
  while (leaves.has(contiguous)) contiguous++;
  const roots = events.filter((e) => e.kind === "asproot" && e.root !== 0n).sort(byPosition);
  const info = { deposits, ordinal, contiguous, gapFree: leaves.size === contiguous, roots, memo: /* @__PURE__ */ new Map(), minus: /* @__PURE__ */ new Map() };
  infos.set(events, { length: events.length, info });
  return info;
}
function memo(info, key, make) {
  if (info.memo.has(key)) return info.memo.get(key);
  const value = make();
  info.memo.set(key, value);
  return value;
}
function depositsInLeafOrder(events) {
  return infoOf(events).deposits;
}
function depositOf(events, label) {
  const info = infoOf(events);
  const ordinal = info.ordinal.get(label);
  return ordinal === void 0 ? null : { ordinal, deposit: info.deposits[ordinal] };
}
var completeThrough = (info, n) => n <= info.deposits.length && (n === 0 || info.deposits[n - 1].leafIndex < info.contiguous);
var zerosByDepth = /* @__PURE__ */ new Map();
function zerosOf(depth) {
  let z4 = zerosByDepth.get(depth);
  if (!z4) {
    z4 = Object.freeze(computeZeros(depth));
    zerosByDepth.set(depth, z4);
  }
  return z4;
}
function checkMembers(labels, depth) {
  if (!Number.isInteger(depth) || depth < 1 || depth > 32) throw new RangeError("unsupported depth");
  if (labels.length > 2 ** depth) throw new RangeError("too many members for the tree");
  for (const l of labels) if (typeof l !== "bigint" || l < 0n || l >= SNARK_SCALAR_FIELD) throw new RangeError("a member is out of the field");
}
function setRoot(labels, depth = TREE_DEPTH) {
  checkMembers(labels, depth);
  const zeros = zerosOf(depth);
  let level = labels;
  for (let d = 0; d < depth; d++) {
    if (level.length === 0) return zeros[depth];
    const next = new Array(Math.ceil(level.length / 2));
    for (let i = 0; i < level.length; i += 2) next[i >> 1] = hash2(level[i], i + 1 < level.length ? level[i + 1] : zeros[d]);
    level = next;
  }
  return level.length === 0 ? zeros[depth] : level[0];
}
function setLayers(labels, depth) {
  checkMembers(labels, depth);
  const zeros = zerosOf(depth);
  const layers = [[...labels]];
  for (let d = 0; d < depth; d++) {
    const level = layers[d];
    const next = new Array(Math.ceil(level.length / 2));
    for (let i = 0; i < level.length; i += 2) next[i >> 1] = hash2(level[i], i + 1 < level.length ? level[i + 1] : zeros[d]);
    layers.push(next);
  }
  return layers;
}
function prefixRootOf(layers, m, depth) {
  const zeros = zerosOf(depth);
  if (m === 0) return zeros[depth];
  let idx = m - 1;
  let node = layers[0][idx];
  for (let d = 0; d < depth; d++) {
    node = idx & 1 ? hash2(layers[d][idx - 1], node) : hash2(node, zeros[d]);
    idx >>= 1;
  }
  return node;
}
var MINUS_CACHE = 8;
function minusLayers(info, x, depth) {
  const key = `${depth}|${[...x].sort((a, b) => a - b).join(",")}`;
  const hit = info.minus.get(key);
  if (hit) {
    info.minus.delete(key);
    info.minus.set(key, hit);
    return hit;
  }
  const labels = info.deposits.filter((d) => !x.has(d.leafIndex)).map((d) => d.label);
  const value = { labels, layers: setLayers(labels, depth) };
  info.minus.set(key, value);
  if (info.minus.size > MINUS_CACHE) info.minus.delete(info.minus.keys().next().value);
  return value;
}
var SCREENED_PREFIX = "hylsia-asp:";
var NUM = "(?:0|[1-9][0-9]*)";
var RECIPE_V1 = new RegExp(`^hylsia-asp:v1;n=(${NUM});x=(${NUM}(?:,${NUM})*)?;asOf=(${NUM});t=(${NUM});delay=(${NUM});conf=(${NUM})$`);
var RECIPE_V0 = new RegExp(`^open-testnet-policy:count=(${NUM}):head=(${NUM})$`);
var SCREENED_VERSION = /^hylsia-asp:v([1-9][0-9]{0,8})(?:;|$)/;
var MAX_CID_CHARS = 16384;
var safeInt = (s) => {
  const v = Number(s);
  return Number.isSafeInteger(v) ? v : null;
};
var isScreenedCid = (cid) => typeof cid === "string" && cid.startsWith(SCREENED_PREFIX);
function cidPolicyVersion(cid) {
  if (typeof cid !== "string") return null;
  const m = SCREENED_VERSION.exec(cid);
  if (m) return Number(m[1]);
  return RECIPE_V0.test(cid) ? 0 : null;
}
function highestPolicyVersion(events) {
  return infoOf(events).roots.reduce((max, e) => Math.max(max, cidPolicyVersion(e.cid) ?? 0), 0);
}
function formatRecipe(r) {
  const bad = (what) => new RangeError(`formatRecipe: ${what}`);
  if (r.version !== 1) throw bad("version must be 1");
  if (!isUint(r.considered)) throw bad("n must be a whole number");
  if (!Array.isArray(r.excludedLeaves)) throw bad("x must be a list of leaves");
  if (r.excludedLeaves.length > MAX_RECIPE_EXCLUSIONS) throw bad(`x holds more than ${MAX_RECIPE_EXCLUSIONS} leaves`);
  if (r.excludedLeaves.length > r.considered) throw bad("x holds more leaves than n considers");
  r.excludedLeaves.forEach((leaf, k) => {
    if (!isUint(leaf)) throw bad("every leaf in x must be a whole number");
    if (k > 0 && leaf <= r.excludedLeaves[k - 1]) throw bad("x must be strictly ascending");
  });
  if (typeof r.asOfBlock !== "bigint" || r.asOfBlock < 0n) throw bad("asOf must be a block number");
  if (!isUint(r.asOfTime)) throw bad("t must be a whole number of seconds");
  if (!isUint(r.delaySeconds)) throw bad("delay must be a whole number of seconds");
  if (!isUint(r.confirmations)) throw bad("conf must be a whole number");
  return `hylsia-asp:v1;n=${r.considered};x=${r.excludedLeaves.join(",")};asOf=${r.asOfBlock};t=${r.asOfTime};delay=${r.delaySeconds};conf=${r.confirmations}`;
}
function parseRecipe(cid) {
  if (typeof cid !== "string" || cid.length > MAX_CID_CHARS) return null;
  const v1 = RECIPE_V1.exec(cid);
  if (v1) {
    const considered = safeInt(v1[1]);
    const t2 = safeInt(v1[4]);
    const delay = safeInt(v1[5]);
    const conf = safeInt(v1[6]);
    if (considered === null || t2 === null || delay === null || conf === null) return null;
    const x = [];
    if (v1[2] !== void 0) {
      for (const part of v1[2].split(",")) {
        const leaf = safeInt(part);
        if (leaf === null || x.length > 0 && leaf <= x[x.length - 1]) return null;
        x.push(leaf);
      }
    }
    if (x.length > MAX_RECIPE_EXCLUSIONS || x.length > considered) return null;
    return { version: 1, considered, excludedLeaves: x, asOfBlock: BigInt(v1[3]), asOfTime: t2, delaySeconds: delay, confirmations: conf };
  }
  const v0 = RECIPE_V0.exec(cid);
  if (v0) {
    const count = safeInt(v0[1]);
    if (count === null) return null;
    return { version: 0, considered: count, excludedLeaves: [], asOfBlock: BigInt(v0[2]), asOfTime: null, delaySeconds: null, confirmations: null };
  }
  return null;
}
var recipeMemberCount = (r) => r.considered - r.excludedLeaves.length;
function considerationFloor(events, at, depth = TREE_DEPTH) {
  const info = infoOf(events);
  return floorOf(info, at ? info.roots.filter((e) => isBefore(e, at)) : info.roots, depth);
}
function floorOf(info, history, depth) {
  const claims = [];
  for (const e of history) {
    const r = isScreenedCid(e.cid) ? parseRecipe(e.cid) : null;
    if (r && r.version === 1 && r.considered > 0) claims.push({ e, r });
  }
  claims.sort((a, b) => b.r.considered - a.r.considered);
  for (const { e, r } of claims) if (recipeList(info, e.root, e.cid, r, depth).status === "verified") return r.considered;
  return 0;
}
function recipeList(info, root, cid, r, depth) {
  return memo(info, `list|${root}|${depth}|${cid}`, () => {
    if (!completeThrough(info, r.considered)) return { status: "unknown", problem: "missing_deposits" };
    const members = recipeMembers(info, r, depth);
    if (members === null) return { status: "mismatch", problem: "exclusions" };
    return members.root === root ? { status: "verified", labels: members.labels } : { status: "mismatch", problem: "root" };
  });
}
function recipeMembers(info, r, depth) {
  if (!isUint(r.considered) || r.considered > info.deposits.length) return null;
  const x = new Set(r.excludedLeaves);
  let hit = 0;
  for (let i = 0; i < r.considered; i++) if (x.has(info.deposits[i].leafIndex)) hit++;
  if (hit !== x.size) return null;
  const all = minusLayers(info, x, depth);
  const m = r.considered - x.size;
  return { labels: all.labels.slice(0, m), root: prefixRootOf(all.layers, m, depth) };
}
function readmittedLeaves(current, snapshot) {
  if (!current) return [];
  const still = new Set(snapshot.excludedLeaves);
  return current.excludedLeaves.filter((leaf) => !still.has(leaf));
}
var EXCLUSIONS_FORMAT = "hylsia-asp-exclusions";
var FILE_FIELDS = ["format", "version", "comment", "entries"];
var ENTRY_FIELDS = ["label", "depositor", "reason", "chainId", "note", "added"];
function jsonWhere(err, text2) {
  const message = err instanceof Error ? err.message : "";
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return ` (line ${lc[1]}, column ${lc[2]})`;
  const pos = /position (\d+)/.exec(message);
  if (!pos) return "";
  const p = Math.min(Number(pos[1]), text2.length);
  const before = text2.slice(0, p);
  return ` (line ${before.split("\n").length}, column ${p - before.lastIndexOf("\n")})`;
}
function fieldElement(v) {
  if (typeof v !== "string" || v.length > 80 || !/^(?:[0-9]+|0x[0-9a-fA-F]+)$/.test(v)) return null;
  const n = BigInt(v);
  return n > 0n && n < SNARK_SCALAR_FIELD ? n : null;
}
function isDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t2 = new Date(Date.UTC(y, m - 1, d));
  return t2.getUTCFullYear() === y && t2.getUTCMonth() === m - 1 && t2.getUTCDate() === d;
}
function parseExclusionFile(text2, o = {}) {
  const fail = (error) => ({ ok: false, error });
  if (typeof text2 !== "string") return fail("the exclusion list is not text");
  let doc;
  try {
    doc = JSON.parse(text2);
  } catch (err) {
    return fail(`the exclusion list is not valid JSON${jsonWhere(err, text2)}`);
  }
  if (!isRecord(doc)) return fail("the exclusion list must be a JSON object");
  if (Object.keys(doc).some((k) => !FILE_FIELDS.includes(k))) {
    return fail(`the exclusion list has a top-level field that is not allowed (allowed: ${FILE_FIELDS.join(", ")})`);
  }
  if (doc.format !== EXCLUSIONS_FORMAT) return fail(`field "format" must be "${EXCLUSIONS_FORMAT}"`);
  if (doc.version !== 1) return fail('field "version" must be 1');
  if (doc.comment !== void 0 && typeof doc.comment !== "string") return fail('field "comment" must be text');
  if (!Array.isArray(doc.entries)) return fail('field "entries" must be a list');
  if (doc.entries.length > MAX_EXCLUSION_ENTRIES) return fail(`field "entries" holds more than ${MAX_EXCLUSION_ENTRIES.toLocaleString("en-US")} entries`);
  const entries = [];
  const warnings = [];
  const seen = /* @__PURE__ */ new Map();
  for (let i = 0; i < doc.entries.length; i++) {
    const n = i + 1;
    const raw = doc.entries[i];
    const field2 = (name, rule) => fail(`entry #${n}: field "${name}" ${rule}`);
    if (!isRecord(raw)) return fail(`entry #${n} must be an object`);
    if (Object.keys(raw).some((k) => !ENTRY_FIELDS.includes(k))) {
      return fail(`entry #${n} has a field that is not allowed (allowed: ${ENTRY_FIELDS.join(", ")})`);
    }
    const hasLabel = raw.label !== void 0;
    if (hasLabel === (raw.depositor !== void 0)) return fail(`entry #${n} must name exactly one of "label" or "depositor"`);
    let label = null;
    let depositor = null;
    if (hasLabel) {
      label = fieldElement(raw.label);
      if (label === null) return field2("label", "must be text holding a decimal or 0x number above 0 and below the field size");
    } else {
      if (typeof raw.depositor !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(raw.depositor)) return field2("depositor", "must be an address: 0x and 40 hex digits");
      depositor = raw.depositor.toLowerCase();
    }
    if (!isExclusionReason(raw.reason)) return field2("reason", `must be one of ${EXCLUSION_REASON_CODES.join(", ")}`);
    let chainId2 = null;
    if (raw.chainId !== void 0) {
      if (typeof raw.chainId !== "number" || !Number.isSafeInteger(raw.chainId) || raw.chainId <= 0) return field2("chainId", "must be a whole number above 0");
      chainId2 = raw.chainId;
    }
    if (raw.note !== void 0) {
      if (o.notes === "reject") return field2("note", "is not allowed in an inline list (keep notes in the file only)");
      if (typeof raw.note !== "string" || raw.note.length > MAX_EXCLUSION_NOTE_CHARS) return field2("note", `must be text of at most ${MAX_EXCLUSION_NOTE_CHARS} characters`);
    }
    if (raw.added !== void 0 && !isDate(raw.added)) return field2("added", "must be a date written YYYY-MM-DD");
    const key = `${chainId2 ?? "*"}|${label !== null ? `l${label}` : `d${depositor}`}`;
    const first = seen.get(key);
    if (first !== void 0) warnings.push(`entry #${n} repeats entry #${first}; the first one's reason counts`);
    else seen.set(key, n);
    entries.push({ chainId: chainId2, label, depositor, reason: raw.reason });
  }
  return { ok: true, entries, warnings };
}
function exclusionMatcher(entries, chainId2) {
  const byLabel = /* @__PURE__ */ new Map();
  const byDepositor = /* @__PURE__ */ new Map();
  entries.forEach((e, at) => {
    if (e.chainId !== null && e.chainId !== chainId2) return;
    if (e.label !== null && !byLabel.has(e.label)) byLabel.set(e.label, { at, reason: e.reason });
    if (e.depositor !== null) {
      const key = e.depositor.toLowerCase();
      if (!byDepositor.has(key)) byDepositor.set(key, { at, reason: e.reason });
    }
  });
  return (d) => {
    const a = byLabel.get(d.label);
    const b = typeof d.depositor === "string" ? byDepositor.get(d.depositor.toLowerCase()) : void 0;
    const hit = a && b ? a.at < b.at ? a : b : a ?? b;
    return hit ? hit.reason : null;
  };
}
function screeningArgs(input) {
  if (!isUint(input.confirmations)) throw new RangeError("screening: confirmations must be a whole number");
  if (!isUint(input.delaySeconds)) throw new RangeError("screening: the delay must be a whole number of seconds");
  if (!isUint(input.previousConsidered)) throw new RangeError("screening: previousConsidered must be a whole number");
  if (!input.head || typeof input.head.block !== "bigint" || input.head.block < 0n || !isUint(input.head.time)) {
    throw new RangeError("screening: the head needs a block number and a block time");
  }
}
function blocksNeedingTime(input) {
  screeningArgs(input);
  if (input.delaySeconds === 0) return [];
  const { deposits } = infoOf(input.deposits);
  const cutoff = input.head.block - BigInt(input.confirmations) + 1n;
  const out = [];
  for (let i = Math.min(input.previousConsidered, deposits.length); i < deposits.length; i++) {
    const block = deposits[i].blockNumber;
    if (block > cutoff) break;
    if (out[out.length - 1] !== block) out.push(block);
  }
  return out;
}
function screenDeposits(input) {
  screeningArgs(input);
  const { deposits } = infoOf(input.deposits);
  const count = deposits.length;
  const cutoff = input.head.block - BigInt(input.confirmations) + 1n;
  let n = Math.min(input.previousConsidered, count);
  while (n < count) {
    const d = deposits[n];
    if (d.blockNumber > cutoff) break;
    if (input.delaySeconds > 0) {
      const t2 = input.blockTime(d.blockNumber);
      if (typeof t2 !== "number" || !Number.isFinite(t2)) throw new Error(`screenDeposits: no block time for block ${d.blockNumber}`);
      if (t2 + input.delaySeconds > input.head.time) break;
    }
    n++;
  }
  const excluded = [];
  const x = [];
  const keep = input.keepExcluded ?? null;
  for (let i = 0; i < count; i++) {
    const d = deposits[i];
    const reason = input.exclude(d);
    if (reason === null) {
      if (i < n && keep?.has(d.leafIndex)) x.push(d.leafIndex);
      continue;
    }
    if (!isExclusionReason(reason)) throw new RangeError("screenDeposits: the exclusion rule gave an unknown reason");
    excluded.push({ leafIndex: d.leafIndex, label: d.label, reason, considered: i < n });
    if (i < n) x.push(d.leafIndex);
  }
  const xs = new Set(x);
  const labels = deposits.slice(0, n).filter((d) => !xs.has(d.leafIndex)).map((d) => d.label);
  const recipe = {
    version: 1,
    considered: n,
    excludedLeaves: x,
    asOfBlock: input.head.block,
    asOfTime: input.head.time,
    delaySeconds: input.delaySeconds,
    confirmations: input.confirmations
  };
  return {
    recipe,
    cid: x.length <= MAX_RECIPE_EXCLUSIONS ? formatRecipe(recipe) : null,
    labels,
    root: setRoot(labels),
    memberCount: labels.length,
    excluded,
    waiting: count - n - excluded.filter((e) => !e.considered).length,
    deposits: count
  };
}
var Verified = class {
  root;
  cid;
  recipe;
  labels;
  memberCount;
  depth;
  index = null;
  layers = null;
  merkle = null;
  constructor(root, cid, recipe, labels, depth) {
    this.root = root;
    this.cid = cid;
    this.recipe = recipe;
    this.labels = labels;
    this.memberCount = labels.length;
    this.depth = depth;
  }
  indexOf(label) {
    if (!this.index) {
      this.index = /* @__PURE__ */ new Map();
      this.labels.forEach((l, i) => {
        if (!this.index.has(l)) this.index.set(l, i);
      });
    }
    return this.index.get(label) ?? -1;
  }
  has(label) {
    return this.indexOf(label) !== -1;
  }
  proof(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.labels.length) throw new RangeError("leaf index out of range");
    this.layers ??= setLayers(this.labels, this.depth);
    const zeros = zerosOf(this.depth);
    const siblings = [];
    let idx = index;
    for (let level = 0; level < this.depth; level++) {
      siblings.push(this.layers[level][idx ^ 1] ?? zeros[level]);
      idx >>= 1;
    }
    return { leaf: this.labels[index], index, siblings, root: this.layers[this.depth][0] ?? zeros[this.depth] };
  }
  get tree() {
    this.merkle ??= new MerkleTree(this.depth, [...this.labels]);
    return this.merkle;
  }
};
function prefixSize(info, root, depth) {
  const sizes = memo(info, `prefix|${depth}`, () => {
    const map = /* @__PURE__ */ new Map();
    const tree = new MerkleTree(depth);
    for (const d of info.deposits) {
      tree.insert(d.label);
      if (!map.has(tree.root)) map.set(tree.root, tree.size);
    }
    return map;
  });
  return sizes.get(root);
}
function checkUncached(root, cid, info, at, depth) {
  const history = at ? info.roots.filter((e) => isBefore(e, at)) : info.roots;
  const verified = (recipe, labels) => ({ status: "verified", set: new Verified(root, cid, recipe, labels, depth) });
  if (root === 0n) return { status: "unknown", problem: "no_record", recipe: null };
  if (isScreenedCid(cid)) {
    const m = SCREENED_VERSION.exec(cid);
    if (!m) return { status: "mismatch", problem: "malformed", recipe: null };
    const version = Number(m[1]);
    if (version > ASP_POLICY_VERSION) return { status: "outdated", problem: "outdated", version };
    const r = parseRecipe(cid);
    if (!r || r.version !== 1) return { status: "mismatch", problem: "malformed", recipe: null };
    const list = recipeList(info, root, cid, r, depth);
    if (list.status !== "verified") return { ...list, recipe: r };
    if (r.considered < Math.min(floorOf(info, history, depth), info.deposits.length)) return { status: "mismatch", problem: "lowered", recipe: r };
    return verified(r, list.labels);
  }
  if (history.some((e) => isScreenedCid(e.cid))) {
    return cid === null ? { status: "unknown", problem: "no_record", recipe: null } : { status: "mismatch", problem: "version_backwards", recipe: null };
  }
  const r0 = cid !== null ? parseRecipe(cid) : null;
  if (r0 && r0.considered > 0 && completeThrough(info, r0.considered)) {
    const labels = info.deposits.slice(0, r0.considered).map((d) => d.label);
    if (setRoot(labels, depth) === root) return verified(r0, labels);
  }
  const k = prefixSize(info, root, depth);
  if (k !== void 0) {
    const recipe = { version: 0, considered: k, excludedLeaves: [], asOfBlock: r0?.asOfBlock ?? null, asOfTime: null, delaySeconds: null, confirmations: null };
    return verified(recipe, info.deposits.slice(0, k).map((d) => d.label));
  }
  if (cid === null) return { status: "unknown", problem: "no_record", recipe: null };
  return at && info.gapFree ? { status: "mismatch", problem: "root", recipe: r0 } : { status: "unknown", problem: "missing_deposits", recipe: r0 };
}
function checkRoot(i) {
  const depth = i.depth ?? TREE_DEPTH;
  const at = i.at ?? null;
  const info = infoOf(i.events);
  const cid = typeof i.cid === "string" ? i.cid : null;
  return memo(
    info,
    `check|${i.root}|${at ? `${at.blockNumber}:${at.logIndex}` : "-"}|${depth}|${cid === null ? "\0" : cid}`,
    () => checkUncached(i.root, cid, info, at, depth)
  );
}
function verifySet(root, cid, events, depth) {
  const c = checkRoot({ root, cid, events, depth });
  return c.status === "verified" ? c.set : null;
}
function rootRecordOf(events, root) {
  const { roots } = infoOf(events);
  for (let k = roots.length - 1; k >= 0; k--) {
    const e = roots[k];
    if (e.root === root) return { root, cid: e.cid, at: { blockNumber: e.blockNumber, logIndex: e.logIndex } };
  }
  return null;
}
function checkCurrentRoot(i) {
  if (i.currentRoot === 0n) return null;
  const own = rootRecordOf(i.events, i.currentRoot);
  if (own) return { check: checkRoot({ root: i.currentRoot, cid: own.cid, events: i.events, at: own.at, depth: i.depth }), source: "event", at: own.at };
  const rec = i.record && i.record.root === i.currentRoot ? i.record : null;
  const cid = rec && typeof rec.cid === "string" ? rec.cid : null;
  return { check: checkRoot({ root: i.currentRoot, cid, events: i.events, at: null, depth: i.depth }), source: rec ? "record" : "none", at: null };
}
function newlyListedLeaves(current, snapshot) {
  if (!snapshot || !current || current.status !== "verified") return [];
  const listed = new Set(current.set.recipe.excludedLeaves);
  return snapshot.excludedLeaves.filter((leaf) => !listed.has(leaf));
}
function rootDueFor(i) {
  if (i.currentRoot === 0n) return i.snapshot.memberCount > 0 || (i.snapshot.recipe?.excludedLeaves.length ?? 0) > 0;
  if (i.snapshot.root !== i.currentRoot || i.current?.status === "mismatch") return true;
  return newlyListedLeaves(i.current, i.snapshot.recipe).length > 0;
}
var SHRINK_ALARM_ROOTS = ASP_ROOT_HISTORY_SIZE;
var SHRINK_ALARM_SCAN = 4 * SHRINK_ALARM_ROOTS;
var UNITS = [
  [86400, "day"],
  [3600, "hour"],
  [60, "minute"],
  [1, "second"]
];
function formatDelay(seconds) {
  if (!Number.isFinite(seconds) || seconds < 1) return "right away";
  const s = Math.floor(seconds);
  const k = UNITS.findIndex(([size2]) => s >= size2);
  const [size, name] = UNITS[k];
  const whole = Math.floor(s / size);
  const parts = [`${whole} ${name}${whole === 1 ? "" : "s"}`];
  const next = UNITS[k + 1];
  if (next) {
    const more = Math.floor((s - whole * size) / next[0]);
    if (more > 0) parts.push(`${more} ${next[1]}${more === 1 ? "" : "s"}`);
  }
  return parts.join(" ");
}

// server/privacy/exclusions.ts
import { createHash } from "node:crypto";
import fs from "node:fs";
var READ_EVERY_MS = 1e3;
var EXCLUSIONS_SETTLE_SECONDS = 30;
var REPEAT_INVALID_MS = 10 * 6e4;
var cache = null;
var versions = 0;
function sourceKey(source) {
  switch (source.kind) {
    case "none":
      return "none";
    case "file":
      return `file:${source.path}`;
    case "inline":
      return `inline:${sha256(source.text)}`;
    case "error":
      return `error:${source.error}`;
  }
}
var sha256 = (text2) => createHash("sha256").update(text2).digest("hex");
function where(source) {
  return source.kind === "file" ? source.display : source.kind === "inline" ? "PRIVACY_ASP_EXCLUSIONS_JSON" : null;
}
function readFailure(err) {
  const code = err?.code;
  if (code === "ENOENT") return "the file does not exist";
  if (code === "EISDIR") return "the path is a folder, not a file";
  if (code === "EACCES" || code === "EPERM") return "the file cannot be read (permission denied)";
  return `the file cannot be read${typeof code === "string" ? ` (${code})` : ""}`;
}
function readSource(source) {
  switch (source.kind) {
    case "none":
      return null;
    case "error":
      return { ok: false, error: source.error };
    case "inline":
      return { ok: true, text: source.text, mtimeMs: null };
    case "file":
      try {
        const { mtimeMs } = fs.statSync(source.path);
        return { ok: true, text: fs.readFileSync(source.path, "utf8"), mtimeMs };
      } catch (err) {
        return { ok: false, error: readFailure(err) };
      }
  }
}
function describe(state, lastGoodCount) {
  if (state.status === "none") return { line: "[privacy] exclusion list: none configured (PRIVACY_ASP_EXCLUSIONS_FILE is unset): no deposit is excluded", warn: false };
  if (state.status === "ok") {
    const n = state.entries.length;
    const w = state.warnings.length > 0 ? `; ${state.warnings.join("; ")}` : "";
    return { line: `[privacy] exclusion list (${state.where}): ${n} ${n === 1 ? "entry" : "entries"}${w}`, warn: false };
  }
  const kept = lastGoodCount > 0 ? ` The last good list (${lastGoodCount} ${lastGoodCount === 1 ? "entry" : "entries"}) is still shown.` : "";
  return {
    line: `[privacy] exclusion list${state.where ? ` (${state.where})` : ""} is invalid: ${state.error}. Publishing association-set roots is paused on every network until it is fixed.${kept}`,
    warn: true
  };
}
function readExclusions(source, o = {}) {
  const now = o.now ?? Date.now();
  const key = sourceKey(source);
  if (cache && cache.key === key && !o.force && now - cache.readAt < READ_EVERY_MS) {
    if (o.log) o.log(describe(cache.state, cache.lastGood.length).line);
    return cache.state;
  }
  const prev = cache && cache.key === key ? cache : null;
  const read = readSource(source);
  const contentKey = read === null ? "none" : read.ok ? `text:${sha256(read.text)}` : `fail:${read.error}`;
  let state;
  let lastGood = prev?.lastGood ?? [];
  if (prev && prev.contentKey === contentKey) {
    state = prev.state;
  } else {
    const changedAt = read === null || source.kind === "inline" ? 0 : read.ok && read.mtimeMs !== null ? Math.min(now, read.mtimeMs) : now;
    const before = prev?.state ?? null;
    const previousSettled = before === null ? null : before.status !== "invalid" && changedAt - before.changedAt >= EXCLUSIONS_SETTLE_SECONDS * 1e3 ? before.entries : before.previousSettled;
    const base = { version: ++versions, where: where(source), changedAt, previousSettled };
    if (read === null) {
      state = { ...base, status: "none", entries: [], hash: null, error: null, warnings: [] };
      lastGood = [];
    } else if (!read.ok) {
      state = { ...base, status: "invalid", entries: lastGood, hash: null, error: read.error, warnings: [] };
    } else {
      const parsed = parseExclusionFile(read.text, { notes: source.kind === "inline" ? "reject" : "allow" });
      const hash = sha256(read.text);
      if (parsed.ok) {
        state = { ...base, status: "ok", entries: Object.freeze(parsed.entries), hash, error: null, warnings: Object.freeze(parsed.warnings) };
        lastGood = state.entries;
      } else {
        state = { ...base, status: "invalid", entries: lastGood, hash, error: parsed.error, warnings: [] };
      }
    }
  }
  const next = { key, state, readAt: now, contentKey, lastGood, loggedAt: prev?.loggedAt ?? 0 };
  const changed = prev ? prev.contentKey !== contentKey : state.status !== "none";
  const repeat = state.status === "invalid" && now - next.loggedAt >= REPEAT_INVALID_MS;
  if (o.log || changed || repeat) {
    const { line, warn } = describe(state, lastGood.length);
    if (o.log) o.log(line);
    else if (warn) console.warn(line);
    else console.log(line);
    next.loggedAt = now;
  }
  cache = next;
  return state;
}

// server/privacy/config.ts
var DEFAULT_AUTO_PUBLISH_SECONDS = 600;
var MIN_AUTO_PUBLISH_SECONDS = 10;
var MAX_AUTO_PUBLISH_SECONDS = 86400;
var DEFAULT_RELAYER_FEE_BPS = 50;
var DEFAULT_QUOTE_TTL_SECONDS = 900;
var DEFAULT_RECEIPT_WAIT_MS = 2e4;
var PRIVATE_KEY = /^0x[0-9a-fA-F]{64}$/;
function chainEnv(read, chainId2, mode, warnings) {
  const isSet = (name) => {
    const v = read(name);
    return typeof v === "string" && v.trim() !== "";
  };
  return {
    get: (name, fallback) => networkEnv(read, name, chainId2, { mode, fallback }),
    /** the variable that supplied the value, for messages */
    source: (name) => isSet(`${name}_${chainId2}`) ? `${name}_${chainId2}` : name,
    warn: (message) => warnings.push(message)
  };
}
function privateKey(env, name) {
  const v = env.get(name, "always");
  if (v === void 0) return null;
  if (!PRIVATE_KEY.test(v)) {
    env.warn(`${env.source(name)} is not a 32-byte hex private key; it is ignored`);
    return null;
  }
  try {
    privateKeyToAccount2(v);
  } catch {
    env.warn(`${env.source(name)} is not a valid private key; it is ignored`);
    return null;
  }
  return v;
}
function wholeNumber(env, name, fallback, def, min, max) {
  const v = env.get(name, fallback);
  if (v === void 0) return def;
  const n = /^\d+$/.test(v) ? Number(v) : Number.NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    env.warn(`${env.source(name)} is not a whole number from ${min} to ${max}; the default ${def} is used`);
    return def;
  }
  return n;
}
function bigNumber(env, name, fallback, def, min) {
  const v = env.get(name, fallback);
  if (v === void 0) return def;
  const n = /^\d+$/.test(v) ? BigInt(v) : null;
  if (n === null || n < min) {
    env.warn(`${env.source(name)} is not a whole number of at least ${min}; the default ${def} is used`);
    return def;
  }
  return n;
}
function recordScopeOf(chainId2, pool, asset = "eth") {
  const record = applicationDeploymentsForAsset(asset)[chainId2];
  if (!record || !pool || typeof record.pool !== "string" || record.pool.toLowerCase() !== pool.toLowerCase()) return null;
  try {
    return BigInt(record.scope);
  } catch {
    return null;
  }
}
function chainFrom(r, read, mode) {
  const network2 = r.network;
  const chainId2 = network2.chainId;
  const assetId = readPoolAsset(read("PRIVACY_ASSET"));
  const token = assetAddress(assetId, chainId2) ?? void 0;
  const warnings = [...r.warnings];
  const env = chainEnv(read, chainId2, mode, warnings);
  const logChunk = bigNumber(env, "PRIVACY_LOG_CHUNK", "legacy", network2.logChunk, 1n);
  return {
    assetId,
    asset: token,
    chainId: chainId2,
    protocol: r.protocol,
    network: network2,
    rpcUrl: r.rpcUrl,
    rpcSource: r.rpcSource,
    pool: r.pool,
    poolSource: r.poolSource,
    deployBlock: r.deployBlock,
    deployBlockSource: r.deployBlockSource,
    scope: r.pool ? computeScope(r.pool, chainId2, token) : null,
    recordScope: recordScopeOf(chainId2, r.pool, assetId),
    problems: [...r.problems],
    warnings,
    relayerPrivateKey: privateKey(env, "PRIVACY_RELAYER_PRIVATE_KEY"),
    relayerFeeBps: wholeNumber(env, "PRIVACY_RELAYER_FEE_BPS", "always", DEFAULT_RELAYER_FEE_BPS, 0, 1e4),
    relayerMinFeeWei: bigNumber(env, "PRIVACY_RELAYER_MIN_FEE_WEI", "always", 0n, 0n),
    quoteTtlSeconds: wholeNumber(env, "PRIVACY_QUOTE_TTL_SECONDS", "always", DEFAULT_QUOTE_TTL_SECONDS, 1, 86400),
    aspPostmanPrivateKey: privateKey(env, "PRIVACY_ASP_POSTMAN_PRIVATE_KEY"),
    aspConfirmations: wholeNumber(env, "PRIVACY_ASP_CONFIRMATIONS", "legacy", network2.aspConfirmations, 1, 1e5),
    aspInclusionDelaySeconds: wholeNumber(env, "PRIVACY_ASP_INCLUSION_DELAY_SECONDS", "legacy", network2.aspInclusionDelaySeconds, 0, MAX_INCLUSION_DELAY_SECONDS),
    reorgWindow: wholeNumber(env, "PRIVACY_REORG_WINDOW", "legacy", network2.reorgWindow, 0, 1e5),
    logChunk,
    minLogChunk: network2.minLogChunk < logChunk ? network2.minLogChunk : logChunk,
    receiptWaitMs: wholeNumber(env, "PRIVACY_ASP_RECEIPT_WAIT_MS", "legacy", DEFAULT_RECEIPT_WAIT_MS, 0, 6e5)
  };
}
var NETWORK_ONLY_SETTINGS = [
  "PRIVACY_ASP_CONFIRMATIONS",
  "PRIVACY_ASP_INCLUSION_DELAY_SECONDS",
  "PRIVACY_REORG_WINDOW",
  "PRIVACY_LOG_CHUNK",
  "PRIVACY_ASP_RECEIPT_WAIT_MS"
];
function autoPublishSeconds(read, warnings) {
  const raw = read("PRIVACY_ASP_AUTO_PUBLISH_SECONDS");
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v === "") return DEFAULT_AUTO_PUBLISH_SECONDS;
  const n = /^\d+$/.test(v) ? Number(v) : Number.NaN;
  if (n === 0) return 0;
  if (!Number.isSafeInteger(n) || n < MIN_AUTO_PUBLISH_SECONDS || n > MAX_AUTO_PUBLISH_SECONDS) {
    warnings.push(
      `PRIVACY_ASP_AUTO_PUBLISH_SECONDS is neither 0 (off) nor a whole number from ${MIN_AUTO_PUBLISH_SECONDS} to ${MAX_AUTO_PUBLISH_SECONDS}; the default ${DEFAULT_AUTO_PUBLISH_SECONDS} is used`
    );
    return DEFAULT_AUTO_PUBLISH_SECONDS;
  }
  return n;
}
var rootDir = null;
function repoRoot2() {
  if (rootDir !== null) return rootDir;
  let dir;
  try {
    dir = path2.dirname(fileURLToPath2(import.meta.url));
  } catch {
    return rootDir = process.cwd();
  }
  for (let i = 0; i < 10; i++) {
    if (fs2.existsSync(path2.join(dir, "package.json"))) return rootDir = dir;
    const up = path2.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return rootDir = process.cwd();
}
function exclusionSource(read) {
  const value = (name) => {
    const v = read(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const file = value("PRIVACY_ASP_EXCLUSIONS_FILE");
  const json = value("PRIVACY_ASP_EXCLUSIONS_JSON");
  if (file && json) {
    return { kind: "error", error: "both PRIVACY_ASP_EXCLUSIONS_FILE and PRIVACY_ASP_EXCLUSIONS_JSON are set; set only one" };
  }
  if (json) return { kind: "inline", text: json };
  if (file) return { kind: "file", path: path2.isAbsolute(file) ? path2.normalize(file) : path2.resolve(repoRoot2(), file), display: file };
  return { kind: "none" };
}
function loadPrivacyConfig(read = (name) => process.env[name]) {
  const asset = readPoolAsset(read("PRIVACY_ASSET"));
  if (asset !== "eth") {
    const source = read;
    read = (name) => name === "PRIVACY_PROTOCOL" ? V2_ERC20_PROTOCOL : source(name);
  }
  const enabled = mainnetApplicationEnabled(read("PRIVACY_ENABLE_MAINNET_APP"), read("NODE_ENV") === "production");
  const resolved = enabled ? resolveApplicationNetworks(read) : resolveNetworks(read, DEPLOYMENTS);
  const publicProfiles = enabled && !resolved.networks.some((r) => r.network.kind === "local");
  const chains = resolved.networks.filter((r) => !publicProfiles || !applicationProfileForChain(r.network.chainId)).map((r) => chainFrom(r, read, resolved.mode));
  if (publicProfiles) {
    for (const profile of APPLICATION_PROFILE_NAMES.filter((profile2) => applicationProfileAvailable(profile2, asset))) {
      const profileRead = applicationProfileReader(read, profile, asset);
      const selected = resolveApplicationNetworks(profileRead);
      chains.push(...selected.networks.map((r) => chainFrom(r, profileRead, selected.mode)));
    }
  }
  const warnings = [...resolved.warnings];
  if (resolved.mode === "multi") {
    for (const name of NETWORK_ONLY_SETTINGS) {
      const v = read(name);
      if (typeof v === "string" && v.trim() !== "") {
        warnings.push(`${name} has no network suffix and is ignored; set ${chains.map((c) => `${name}_${c.chainId}`).join(" or ")}`);
      }
    }
  }
  return {
    mode: resolved.mode,
    protocol: resolved.protocol,
    chains,
    byChainId: new Map(chains.map((c) => [c.chainId, c])),
    autoPublishSeconds: autoPublishSeconds(read, warnings),
    aspExclusions: exclusionSource(read),
    warnings
  };
}
var cached = /* @__PURE__ */ new Map();
function privacyConfig() {
  const asset = requestPoolAsset();
  let config = cached.get(asset);
  if (!config) {
    config = loadPrivacyConfig((name) => name === "PRIVACY_ASSET" ? asset : process.env[name]);
    cached.set(asset, config);
  }
  return config;
}
function chainConfig(chainId2) {
  const cfg = privacyConfig();
  if (chainId2 === void 0) {
    if (cfg.chains.length === 1) return cfg.chains[0];
    throw new TRPCError({ code: "BAD_REQUEST", message: `chainId is required: this server serves ${cfg.chains.length} networks` });
  }
  const chain = cfg.byChainId.get(chainId2);
  if (!chain) throw new TRPCError({ code: "BAD_REQUEST", message: `Hylsia is not built for network ${chainId2}` });
  return chain;
}
function keyAddress(key) {
  if (!key) return null;
  try {
    return privateKeyToAccount2(key).address;
  } catch {
    return null;
  }
}
function summaryLine(c) {
  const parts = [];
  if (c.pool) {
    parts.push(`pool ${c.pool} (${c.poolSource})`);
    parts.push(c.deployBlock !== null ? `deploy block ${c.deployBlock} (${c.deployBlockSource})` : "no deploy block");
  } else {
    parts.push(c.problems.length > 0 ? `pool unusable (${c.poolSource})` : "no pool yet (not deployed)");
  }
  parts.push(`RPC ${c.rpcSource} ${urlHost(c.rpcUrl)}`);
  parts.push(`relayer ${keyAddress(c.relayerPrivateKey) ?? "none"} (fee ${c.relayerFeeBps} bps, min ${c.relayerMinFeeWei} wei)`);
  parts.push(`postman ${keyAddress(c.aspPostmanPrivateKey) ?? "none"}`);
  parts.push(`confirmations ${c.aspConfirmations}`);
  parts.push(`inclusion delay ${c.aspInclusionDelaySeconds} s (${formatDelay(c.aspInclusionDelaySeconds)})`);
  if (c.problems.length > 0) parts.push(`problems: ${c.problems.join(", ")} (shown as unavailable, no RPC call)`);
  return `[privacy] ${c.network.name} (${c.chainId}): ${parts.join("; ")}`;
}
function logPrivacyConfigSummary(log = (line) => console.log(line)) {
  try {
    const cfg = privacyConfig();
    const names = cfg.chains.map((c) => c.network.name).join(", ");
    const assetNotice = cfg.chains.some((c) => c.network.chain.testnet === false) ? "native ETH; not independently audited" : "testnet ETH only, not audited";
    log(`[privacy] ${cfg.mode === "legacy" ? "legacy mode (PRIVACY_CHAIN_ID): " : ""}serving ${names} (${assetNotice})`);
    for (const c of cfg.chains) {
      log(summaryLine(c));
      for (const w of c.warnings) log(`[privacy] ${c.network.name} (${c.chainId}) warning: ${w}`);
    }
    for (const w of cfg.warnings) log(`[privacy] warning: ${w}`);
    const source = cfg.aspExclusions;
    if (source.kind === "file" && source.display !== source.path) log(`[privacy] PRIVACY_ASP_EXCLUSIONS_FILE resolves to ${source.path}`);
    readExclusions(source, { log });
  } catch (err) {
    log(`[privacy] configuration error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// server/privacy/chain.ts
var RPC_TIMEOUT_MS = 5e3;
var RPC_RETRIES = 1;
var publicClients = /* @__PURE__ */ new Map();
var walletClients = /* @__PURE__ */ new Map();
function getPublicClient(chainId2) {
  const cfg = chainConfig(chainId2);
  const key = `${cfg.chainId}|${cfg.rpcUrl}`;
  let client = publicClients.get(key);
  if (!client) {
    client = createPublicClient({
      chain: cfg.network.chain,
      transport: http(cfg.rpcUrl, { batch: true, retryCount: RPC_RETRIES, timeout: RPC_TIMEOUT_MS })
    });
    publicClients.set(key, client);
  }
  return client;
}
function makeWalletClient(privateKey2, chainId2) {
  const cfg = chainConfig(chainId2);
  const account = privateKeyToAccount3(privateKey2);
  const key = `${cfg.chainId}|${cfg.rpcUrl}|${account.address}`;
  let wallet = walletClients.get(key);
  if (!wallet) {
    wallet = createWalletClient({ account, chain: cfg.network.chain, transport: http(cfg.rpcUrl) });
    walletClients.set(key, wallet);
  }
  return wallet;
}

// server/privacy/errors.ts
import { BaseError, InsufficientFundsError } from "viem";
function describeError(err) {
  const text2 = err instanceof BaseError ? err.shortMessage : err instanceof Error ? err.message : String(err);
  return text2.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]]+/gi, (url) => urlHost(url)).slice(0, 500);
}
function isInsufficientFunds(err) {
  if (err instanceof BaseError && err.walk((e) => e instanceof InsufficientFundsError)) return true;
  const text2 = err instanceof BaseError ? `${err.shortMessage} ${err.details ?? ""}` : err instanceof Error ? err.message : String(err);
  return /insufficient funds/i.test(text2);
}

// server/privacy/funding.ts
var WITHDRAW_GAS = 1200000n;
var PUBLISH_GAS = 100000n;
var GAS_PRICE_MARGIN = 2n;
var FUNDING_TTL_MS = 3e4;
var FUNDING_DEADLINE_MS = 4e3;
var LAST_GOOD_MS = 10 * 6e4;
var LOG_EVERY_MS = 5 * 6e4;
var cache2 = /* @__PURE__ */ new Map();
var reading = /* @__PURE__ */ new Map();
var loggedAt = /* @__PURE__ */ new Map();
function oneTransactionCost(gasPrice, gas) {
  return gasPrice * gas * GAS_PRICE_MARGIN;
}
function keyFunding(address2, balance, gasPrice, gas) {
  const required = oneTransactionCost(gasPrice, gas);
  return { address: address2, balance, required, funded: balance >= required };
}
function cacheKey(cfg, relayer, postman) {
  return `${poolKey(cfg.chainId, cfg.pool)}|${cfg.rpcUrl}|${relayer ?? "-"}|${postman ?? "-"}`;
}
function withDeadline(work, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${Math.round(ms / 1e3)} s`)), ms);
    timer.unref?.();
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}
async function readOnce(cfg, relayer, postman) {
  const client = getPublicClient(cfg.chainId);
  const [gasPrice, relayerBalance, postmanBalance] = await Promise.all([
    client.getGasPrice(),
    relayer ? client.getBalance({ address: relayer }) : null,
    postman ? client.getBalance({ address: postman }) : null
  ]);
  return {
    chainId: cfg.chainId,
    gasPrice,
    relayer: relayer && relayerBalance !== null ? keyFunding(relayer, relayerBalance, gasPrice, WITHDRAW_GAS) : null,
    postman: postman && postmanBalance !== null ? keyFunding(postman, postmanBalance, gasPrice, PUBLISH_GAS) : null,
    at: Date.now()
  };
}
async function readFunding(chainId2, o = {}) {
  const cfg = chainConfig(chainId2);
  if (!cfg.pool || cfg.problems.length > 0) return null;
  const relayer = keyAddress(cfg.relayerPrivateKey);
  const postman = keyAddress(cfg.aspPostmanPrivateKey);
  if (!relayer && !postman) return null;
  const key = cacheKey(cfg, relayer, postman);
  const hit = cache2.get(key);
  if (!o.fresh && hit && Date.now() - hit.at < FUNDING_TTL_MS) return hit;
  const running = reading.get(key);
  if (running) return running;
  const tracked = withDeadline(readOnce(cfg, relayer, postman), FUNDING_DEADLINE_MS).then(
    (funding) => {
      cache2.set(key, funding);
      return funding;
    },
    (err) => {
      const now = Date.now();
      if (now - (loggedAt.get(cfg.chainId) ?? -Infinity) >= LOG_EVERY_MS) {
        loggedAt.set(cfg.chainId, now);
        console.warn(`[privacy] ${cfg.network.name} (${cfg.chainId}): could not read the relayer's and publisher's balances: ${describeError(err)}`);
      }
      const last = cache2.get(key);
      return last && now - last.at < LAST_GOOD_MS ? last : null;
    }
  ).finally(() => {
    if (reading.get(key) === tracked) reading.delete(key);
  });
  reading.set(key, tracked);
  return tracked;
}
function forgetFunding(chainId2) {
  for (const key of cache2.keys()) if (key.startsWith(`${chainId2}:`)) cache2.delete(key);
}
function relayerServices(cfg, funding) {
  const block = !cfg.relayerPrivateKey ? "no_relayer_key" : funding?.relayer && !funding.relayer.funded ? "relayer_unfunded" : null;
  return { relayerAvailable: block === null, relayerBlock: block };
}
function publisherServices(cfg, onChainPostman, funding) {
  const me = keyAddress(cfg.aspPostmanPrivateKey);
  const block = !me ? "no_key" : onChainPostman.toLowerCase() !== me.toLowerCase() ? "not_postman" : funding?.postman && !funding.postman.funded ? "publisher_unfunded" : null;
  return { aspCanPublish: block === null, aspPublishBlock: block };
}

// config/asp-worker.json
var asp_worker_default = {
  chainId: 1,
  assetId: "usdc",
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  publisher: "0xbfda403d07e5B68d5b0fC0e3518D5BA8ACEA7221",
  intervalSeconds: 60
};

// server/privacy/aspWorkerMonitor.ts
async function fetchASPWorkerMonitor(cfg, postman, options = {}) {
  const env = options.env ?? process.env;
  const urlText = env.PRIVACY_ASP_WORKER_STATUS_URL;
  if (!urlText || cfg.chainId !== asp_worker_default.chainId || cfg.assetId !== asp_worker_default.assetId || cfg.pool?.toLowerCase() !== asp_worker_default.pool.toLowerCase())
    return void 0;
  try {
    const url = new URL(urlText);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.protocol !== "https:" && !(url.protocol === "http:" && loopback && env.NODE_ENV !== "production"))
      throw new Error();
    const response = await (options.fetch ?? fetch)(url, {
      signal: AbortSignal.timeout(2500),
      redirect: "error",
      credentials: "omit",
      cache: "no-store"
    });
    if (!response.ok || !response.body) throw new Error();
    const reader2 = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      for (; ; ) {
        const { done, value } = await reader2.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) throw new Error();
        chunks.push(value);
      }
    } finally {
      await reader2.cancel().catch(() => {
      });
    }
    const worker = aspWorkerStatusSchema.parse(
      JSON.parse(Buffer.concat(chunks).toString("utf8"))
    );
    if (worker.pool.toLowerCase() !== cfg.pool.toLowerCase() || worker.publisher.toLowerCase() !== postman.toLowerCase() || worker.publisher.toLowerCase() !== asp_worker_default.publisher.toLowerCase())
      throw new Error();
    return workerIsFresh(worker, options.now) ? { state: "verified", worker } : { state: "stale" };
  } catch {
    return { state: "unavailable" };
  }
}
var memo2 = /* @__PURE__ */ new Map();
function readASPWorkerMonitor(cfg, postman, options = {}) {
  if (Object.keys(options).length)
    return fetchASPWorkerMonitor(cfg, postman, options);
  const key = `${process.env.PRIVACY_ASP_WORKER_STATUS_URL ?? ""}|${cfg.chainId}|${cfg.assetId}|${cfg.pool}|${postman}`;
  const prior = memo2.get(key);
  if (prior && Date.now() < prior.until)
    return prior.promise.then(
      (result) => result?.state === "verified" && !workerIsFresh(result.worker) ? { state: "stale" } : result
    );
  const promise = fetchASPWorkerMonitor(cfg, postman);
  memo2.set(key, { until: Date.now() + 15e3, promise });
  if (memo2.size > 16) memo2.delete(memo2.keys().next().value);
  return promise;
}
async function effectivePublisherServices(cfg, postman, funding) {
  const automation = await readASPWorkerMonitor(cfg, postman);
  if (automation?.state === "verified" && workerIsHealthy(automation.worker))
    return { aspCanPublish: true, aspPublishBlock: null };
  const services = publisherServices(cfg, postman, funding);
  const signer = keyAddress(cfg.aspPostmanPrivateKey);
  if (services.aspCanPublish && signer && isMainnetChainId(cfg.chainId)) {
    try {
      await requireDedicatedASPSigner(
        cfg,
        getPublicClient(cfg.chainId),
        signer
      );
    } catch {
      return { aspCanPublish: false, aspPublishBlock: "not_postman" };
    }
  }
  return services;
}

// server/privacy/asp.ts
import { TRPCError as TRPCError2 } from "@trpc/server";
import {
  AbiDecodingDataSizeTooSmallError,
  AbiDecodingZeroDataError,
  BaseError as BaseError2,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError
} from "viem";

// shared/privacy/v2/abi.ts
import { parseAbi as parseAbi2 } from "viem";
var PRIVACY_POOL_V2_ABI = [
  ...PRIVACY_POOL_ABI.filter(
    (item) => !(item.type === "function" && item.name === "deposit") && !(item.type === "event" && item.name === "Deposited")
  ),
  ...parseAbi2([
    "function PROTOCOL_VERSION() view returns (string)",
    "function deposit(uint256 precommitment, uint256 recoveryNonce) payable returns (uint256 commitment)",
    "event Deposited(address indexed depositor, uint256 commitment, uint256 label, uint256 value, uint256 precommitment, uint256 recoveryNonce, uint32 leafIndex)"
  ])
];
var PRIVACY_POOL_V2_ERC20_ABI = [
  ...PRIVACY_POOL_V2_ABI.filter((item) => !(item.type === "function" && item.name === "deposit")),
  ...parseAbi2([
    "function ASSET() view returns (address)",
    "function deposit(uint256 value, uint256 precommitment, uint256 recoveryNonce) returns (uint256 commitment)"
  ])
];

// shared/privacy/indexer.ts
import { parseEventLogs } from "viem";

// shared/privacy/notes.ts
import { keccak256 as keccak2563, concat, toBytes as toBytes2 } from "viem";

// shared/privacy/indexer.ts
var POOL_EVENTS = PRIVACY_POOL_ABI.filter((item) => item.type === "event");
var byBlockAndLog = (a, b) => a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1;
function isRangeError(err) {
  const msg = String(err?.message ?? err).toLowerCase();
  return /range|limit|too many|exceed|10000|block span|response size/.test(msg);
}
async function getChunkLogs(client, pool, fromBlock, toBlock, protocol) {
  const events = isV2Protocol(protocol) ? PRIVACY_POOL_V2_ABI.filter((item) => item.type === "event") : POOL_EVENTS;
  if (client.chain?.id === 4663) {
    const logs = await client.getLogs({ address: pool, fromBlock, toBlock });
    return parseEventLogs({ abi: events, logs, strict: true });
  }
  return client.getLogs({ address: pool, events, fromBlock, toBlock, strict: true });
}
function decodeLog(log, protocol) {
  const base = { blockNumber: log.blockNumber, txHash: log.transactionHash, logIndex: log.logIndex };
  switch (log.eventName) {
    case "Deposited": {
      const nonce = "recoveryNonce" in log.args ? log.args.recoveryNonce : void 0;
      if (isV2Protocol(protocol) && (typeof nonce !== "bigint" || nonce <= 0n || nonce >= SNARK_SCALAR_FIELD)) {
        throw new Error("V2 deposit has an invalid recovery nonce");
      }
      return {
        kind: "deposit",
        depositor: log.args.depositor,
        commitment: log.args.commitment,
        label: log.args.label,
        value: log.args.value,
        precommitment: log.args.precommitment,
        ...isV2Protocol(protocol) ? { recoveryNonce: nonce } : {},
        leafIndex: log.args.leafIndex,
        ...base
      };
    }
    case "Withdrawn":
      return {
        kind: "withdraw",
        recipient: log.args.recipient,
        relayer: log.args.relayer,
        value: log.args.value,
        fee: log.args.fee,
        spentNullifier: log.args.spentNullifier,
        newCommitment: log.args.newCommitment,
        leafIndex: log.args.leafIndex,
        ...base
      };
    case "Ragequit":
      return {
        kind: "ragequit",
        ragequitter: log.args.ragequitter,
        commitment: log.args.commitment,
        label: log.args.label,
        value: log.args.value,
        ...base
      };
    case "ASPRootUpdated":
      return { kind: "asproot", root: log.args.root, cid: log.args.cid, ...base };
    default:
      return null;
  }
}
async function fetchPoolEvents(client, pool, fromBlock, toBlock, opts = {}) {
  if (opts.protocol !== void 0) protocolDefinition(opts.protocol);
  const minChunk = opts.minChunkSize ?? 500n;
  let chunk = opts.chunkSize ?? 20000n;
  const parallel = Math.max(1, Math.floor(Number.isFinite(opts.concurrency) ? opts.concurrency : 1));
  const out = [];
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const spans = [];
    for (let from = cursor; spans.length < parallel && from <= toBlock; ) {
      const to = from + chunk - 1n > toBlock ? toBlock : from + chunk - 1n;
      spans.push({ from, to });
      from = to + 1n;
    }
    const results = await Promise.allSettled(spans.map((s) => getChunkLogs(client, pool, s.from, s.to, opts.protocol)));
    for (let i = 0; i < spans.length; i++) {
      const r = results[i];
      if (r.status === "rejected") {
        if (chunk > minChunk && isRangeError(r.reason)) {
          chunk = chunk / 2n < minChunk ? minChunk : chunk / 2n;
          break;
        }
        throw r.reason;
      }
      const events = [];
      for (const log of r.value) {
        const e = decodeLog(log, opts.protocol);
        if (e) events.push(e);
      }
      out.push(...events);
      opts.onProgress?.(spans[i].from, spans[i].to, events);
      cursor = spans[i].to + 1n;
    }
  }
  out.sort(byBlockAndLog);
  return out;
}
var SCAN_CONCURRENCY = 4;
function mergePoolEvents(cached3, fresh, fromBlock) {
  const out = cached3.filter((e) => e.blockNumber < fromBlock);
  out.push(...fresh);
  return out.sort(byBlockAndLog);
}
function nextScanRange(o) {
  if (o.lastBlock !== null && o.head < o.lastBlock) return null;
  const window = windowBlocks(o.reorgWindow);
  const resume = o.lastBlock === null ? o.deployBlock : o.lastBlock + 1n - window;
  return { from: resume > o.deployBlock ? resume : o.deployBlock, to: o.head };
}
var windowBlocks = (reorgWindow) => BigInt(Math.max(0, Math.floor(Number.isFinite(reorgWindow) ? reorgWindow : 0)));
function headRegression(o) {
  if (o.head >= o.lastBlock) return "keep";
  const window = windowBlocks(o.reorgWindow);
  return window > 0n && o.head + window >= o.lastBlock ? "keep" : "rescan";
}

// server/privacy/blockTimes.ts
var times = /* @__PURE__ */ new Map();
var timeKey = (chainId2, block) => `${chainId2}:${block}`;
var CONCURRENCY = 8;
async function blockTimestamp(chainId2, block) {
  const key = timeKey(chainId2, block);
  const hit = times.get(key);
  if (hit !== void 0) return hit;
  const b = await getPublicClient(chainId2).getBlock({ blockNumber: block });
  const ts = Number(b.timestamp);
  times.set(key, ts);
  return ts;
}
async function blockTimestamps(chainId2, blocks) {
  const queue = [...new Set(blocks.map(String))].filter((b) => !times.has(timeKey(chainId2, BigInt(b))));
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let b = queue.shift(); b !== void 0; b = queue.shift()) await blockTimestamp(chainId2, BigInt(b));
  });
  await Promise.all(workers);
  return (block) => times.get(timeKey(chainId2, block));
}
var heads = /* @__PURE__ */ new Map();
async function headTimestamp(chainId2, block) {
  const cached3 = times.get(timeKey(chainId2, block));
  if (cached3 !== void 0) return cached3;
  const last = heads.get(chainId2);
  if (last && last.block === block) return last.time;
  const b = await getPublicClient(chainId2).getBlock({ blockNumber: block });
  const time = Number(b.timestamp);
  heads.set(chainId2, { block, time });
  return time;
}
function forgetBlockTimes(chainId2) {
  const prefix = `${chainId2}:`;
  for (const key of times.keys()) if (key.startsWith(prefix)) times.delete(key);
  heads.delete(chainId2);
}

// server/privacy/asp.ts
var UNAVAILABLE_TEXT = {
  rpc_error: "its RPC node did not answer",
  config_error: "this server's configuration for it has a problem",
  contract_check_failed: "the contract at its address is not this pool",
  wrong_chain: "its RPC node serves another chain"
};
var PoolUnavailableError = class extends TRPCError2 {
  chainId;
  pool;
  reason;
  constructor(cfg, reason) {
    super({
      code: reason === "rpc_error" ? "INTERNAL_SERVER_ERROR" : "PRECONDITION_FAILED",
      message: `The privacy pool on ${cfg.network.name} (${cfg.chainId}) is unavailable right now: ${UNAVAILABLE_TEXT[reason]}`
    });
    this.name = "PoolUnavailableError";
    this.chainId = cfg.chainId;
    this.pool = cfg.pool;
    this.reason = reason;
  }
};
var PoolDeadlineError = class extends PoolUnavailableError {
  constructor(cfg, ms) {
    super(cfg, "rpc_error");
    this.name = "PoolDeadlineError";
    this.message = `The privacy pool on ${cfg.network.name} (${cfg.chainId}) is unavailable right now: its RPC node did not answer within ${Math.round(ms / 1e3)} s`;
  }
};
var POOL_DEADLINE_MS = 8e3;
var poolDeadlineMs = POOL_DEADLINE_MS;
function withPoolDeadline(cfg, work) {
  const ms = poolDeadlineMs;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new PoolDeadlineError(cfg, ms)), ms);
    timer.unref?.();
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}
function unavailableReason(err) {
  return err instanceof PoolUnavailableError ? err.reason : "rpc_error";
}
var loggedAt2 = /* @__PURE__ */ new Map();
function logPoolFailure(cfg, what, err) {
  const reason = unavailableReason(err);
  const key = `${cfg.chainId}|${what}|${reason}`;
  const now = Date.now();
  if (now - (loggedAt2.get(key) ?? -Infinity) < 6e4) return;
  loggedAt2.set(key, now);
  console.warn(`[privacy] ${cfg.network.name} (${cfg.chainId}) ${what}: unavailable (${reason}): ${describeError(err)}`);
}
async function settlePools(what, fn) {
  const chains = privacyConfig().chains.filter((c) => c.pool !== null || c.problems.length > 0);
  const settled = await Promise.allSettled(
    chains.map(
      (cfg) => cfg.problems.length > 0 ? Promise.reject(new PoolUnavailableError(cfg, "config_error")) : withPoolDeadline(
        cfg,
        Promise.resolve().then(() => fn(cfg))
      )
    )
  );
  const ok = [];
  const unavailable = [];
  settled.forEach((s, i) => {
    const cfg = chains[i];
    if (s.status === "fulfilled") {
      ok.push(s.value);
      return;
    }
    if (cfg.problems.length === 0) logPoolFailure(cfg, what, s.reason);
    unavailable.push({ chainId: cfg.chainId, pool: cfg.pool, reason: unavailableReason(s.reason) });
  });
  return { ok, unavailable };
}
function usablePool(chainId2) {
  const cfg = chainConfig(chainId2);
  if (cfg.problems.length > 0) throw new PoolUnavailableError(cfg, "config_error");
  if (!cfg.pool || cfg.deployBlock === null || cfg.scope === null) {
    throw new TRPCError2({ code: "PRECONDITION_FAILED", message: `${cfg.network.name} (${cfg.chainId}) has no privacy pool yet` });
  }
  return { cfg, pool: cfg.pool, deployBlock: cfg.deployBlock, scope: cfg.scope };
}
var checks = /* @__PURE__ */ new Map();
var checking = /* @__PURE__ */ new Map();
var CHECK_RETRY_MS = 6e4;
function singleFlight(map, key, run) {
  const running = map.get(key);
  if (running) return running;
  const tracked = run().finally(() => {
    if (map.get(key) === tracked) map.delete(key);
  });
  map.set(key, tracked);
  return tracked;
}
function isContractLevelError(err) {
  return err instanceof BaseError2 && !!err.walk(
    (e) => e instanceof ContractFunctionRevertedError || e instanceof ContractFunctionZeroDataError || e instanceof AbiDecodingZeroDataError || e instanceof AbiDecodingDataSizeTooSmallError
  );
}
async function checkContract({ cfg, pool, scope }, key) {
  const client = getPublicClient(cfg.chainId);
  const contractRead = (work) => work.catch((err) => {
    if (isContractLevelError(err)) return null;
    throw err;
  });
  const [rpcChainId, code, onChainScope, observedProtocol, observedAsset] = await Promise.all([
    client.getChainId(),
    client.getCode({ address: pool }),
    contractRead(client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName: "SCOPE" })),
    isV2Protocol(cfg.protocol) ? contractRead(client.readContract({ address: pool, abi: PRIVACY_POOL_V2_ABI, functionName: "PROTOCOL_VERSION" })) : cfg.protocol,
    cfg.protocol === V2_ERC20_PROTOCOL ? contractRead(client.readContract({ address: pool, abi: PRIVACY_POOL_V2_ERC20_ABI, functionName: "ASSET" })) : null
  ]);
  let failure = null;
  if (rpcChainId !== cfg.chainId) failure = { reason: "wrong_chain", detail: `its RPC node answers chain id ${rpcChainId}` };
  else if (!code || code === "0x") failure = { reason: "contract_check_failed", detail: "there is no contract at the pool address" };
  else if (onChainScope === null || onChainScope !== scope) {
    failure = { reason: "contract_check_failed", detail: "SCOPE() is not this pool's scope on this chain" };
  } else if (cfg.recordScope !== null && onChainScope !== cfg.recordScope) {
    failure = { reason: "contract_check_failed", detail: "SCOPE() does not match the deployment record" };
  } else if (cfg.protocol === V2_ERC20_PROTOCOL && observedAsset?.toLowerCase() !== cfg.asset?.toLowerCase()) {
    failure = { reason: "contract_check_failed", detail: "ASSET() does not match the selected issuer token" };
  } else if (observedProtocol !== cfg.protocol) {
    failure = { reason: "contract_check_failed", detail: "the contract does not match the selected protocol" };
  }
  if (failure) {
    checks.set(key, { passed: false, reason: failure.reason, at: Date.now() });
    console.warn(`[privacy] ${cfg.network.name} (${cfg.chainId}): pool ${pool} failed its contract check: ${failure.detail}; retried in 60 s`);
    return;
  }
  checks.set(key, { passed: true });
}
async function ensurePoolContract(chainId2) {
  const ready = usablePool(chainId2);
  const key = poolKey(ready.cfg.chainId, ready.pool);
  const state = checks.get(key);
  if (state?.passed) return ready;
  if (state && !state.passed && Date.now() - state.at < CHECK_RETRY_MS) throw new PoolUnavailableError(ready.cfg, state.reason);
  await singleFlight(checking, key, () => checkContract(ready, key));
  const after = checks.get(key);
  if (after && !after.passed) throw new PoolUnavailableError(ready.cfg, after.reason);
  return ready;
}
function contractCheckFailed(chainId2) {
  const cfg = chainConfig(chainId2);
  if (!cfg.pool) return false;
  const state = checks.get(poolKey(cfg.chainId, cfg.pool));
  return !!state && !state.passed && Date.now() - state.at < CHECK_RETRY_MS;
}
var caches = /* @__PURE__ */ new Map();
var syncing = /* @__PURE__ */ new Map();
var MIN_REFRESH_MS = 3e3;
var staleEvents = /* @__PURE__ */ new Set();
var resetListeners = /* @__PURE__ */ new Set();
function onPoolReset(listener) {
  resetListeners.add(listener);
  return () => {
    resetListeners.delete(listener);
  };
}
function forgetPoolState(cfg, pool) {
  const key = poolKey(cfg.chainId, pool);
  caches.delete(key);
  staleEvents.delete(key);
  screened.delete(key);
  statuses.delete(key);
  checks.delete(key);
  pendingPublishes.delete(key);
  for (const k of repaired) if (k.startsWith(`${key}|`)) repaired.delete(k);
  for (const k of recorded) if (k.startsWith(`${key}|`)) recorded.delete(k);
  forgetFunding(cfg.chainId);
  forgetBlockTimes(cfg.chainId);
  for (const listener of resetListeners) listener(cfg.chainId, pool);
}
function sameEvents(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.kind !== y.kind || x.txHash !== y.txHash || x.logIndex !== y.logIndex || x.blockNumber !== y.blockNumber) return false;
    if (x.kind === "deposit" && y.kind === "deposit" && (x.label !== y.label || x.leafIndex !== y.leafIndex)) return false;
    if (x.kind === "withdraw" && y.kind === "withdraw" && x.leafIndex !== y.leafIndex) return false;
    if (x.kind === "asproot" && y.kind === "asproot" && (x.root !== y.root || x.cid !== y.cid)) return false;
  }
  return true;
}
async function scanEvents({ cfg, pool, deployBlock }, key, fresh) {
  const client = getPublicClient(cfg.chainId);
  const head = await client.getBlockNumber(fresh ? { cacheTime: 0 } : void 0);
  let prev = caches.get(key) ?? null;
  let range = nextScanRange({ deployBlock, lastBlock: prev?.lastBlock ?? null, head, reorgWindow: cfg.reorgWindow });
  if (range === null && prev) {
    if (headRegression({ lastBlock: prev.lastBlock, head, reorgWindow: cfg.reorgWindow }) === "keep") {
      const kept = { events: prev.events, lastBlock: prev.lastBlock, fetchedAt: Date.now() };
      caches.set(key, kept);
      return kept;
    }
    console.warn(
      `[privacy] ${cfg.network.name} (${cfg.chainId}): the RPC's head ${head} is below block ${prev.lastBlock}, which the pool was scanned to; its cached state is dropped and it is scanned again from its deploy block`
    );
    forgetPoolState(cfg, pool);
    prev = null;
    range = { from: deployBlock, to: head };
  }
  const { from, to } = range ?? { from: deployBlock, to: head };
  const before = prev ? prev.events.filter((e) => e.blockNumber < from) : [];
  const scanned = [];
  const fetched = from <= to ? await fetchPoolEvents(client, pool, from, to, {
    protocol: cfg.protocol,
    chunkSize: cfg.logChunk,
    minChunkSize: cfg.minLogChunk,
    concurrency: SCAN_CONCURRENCY,
    // A long scan (a cold start on a fast chain) keeps its progress: if it is cut off, the next one resumes
    // there instead of starting over. Progress is never served (fetchedAt 0).
    onProgress: (_from, scannedTo, events2) => {
      scanned.push(...events2);
      if (scannedTo < to) caches.set(key, { events: mergePoolEvents(before, scanned, from), lastBlock: scannedTo, fetchedAt: 0 });
    }
  }) : [];
  const merged = mergePoolEvents(prev?.events ?? [], fetched, from);
  const events = prev && prev.fetchedAt !== 0 && sameEvents(prev.events, merged) ? prev.events : merged;
  const next = { events, lastBlock: to, fetchedAt: Date.now() };
  caches.set(key, next);
  staleEvents.delete(key);
  return next;
}
async function syncEvents(opts = {}) {
  const ready = await ensurePoolContract(opts.chainId);
  const key = poolKey(ready.cfg.chainId, ready.pool);
  const force = !!opts.force || staleEvents.has(key);
  const cached3 = caches.get(key);
  if (!force && cached3 && Date.now() - cached3.fetchedAt < MIN_REFRESH_MS) return cached3;
  let running = syncing.get(key);
  if (running && (running.fresh || !force)) return running.promise;
  if (running) await running.promise.catch(() => void 0);
  running = syncing.get(key);
  if (running && (running.fresh || !force)) return running.promise;
  const promise = scanEvents(ready, key, force).finally(() => {
    if (syncing.get(key)?.promise === promise) syncing.delete(key);
  });
  syncing.set(key, { promise, fresh: force });
  return promise;
}
function verifiedCurrent(s) {
  return s.current?.status === "verified" ? s.current.set : null;
}
var screened = /* @__PURE__ */ new Map();
var SCREENED_MEMO_MS = MIN_REFRESH_MS;
var repaired = /* @__PURE__ */ new Set();
var recorded = /* @__PURE__ */ new Set();
var loggedRoots = /* @__PURE__ */ new Set();
var shortRoot = (root) => `${root.toString().slice(0, 12)}\u2026`;
var recordKey = (key, snapshot) => `${key}|${snapshot.root}|${snapshot.recipe.excludedLeaves.join(",")}`;
function exclusionsNow() {
  return readExclusions(privacyConfig().aspExclusions);
}
function policyErrorOf(s) {
  if (s.exclusions.status === "invalid") return `the exclusion list is invalid (${s.exclusions.error})`;
  if (s.snapshot.cid === null) {
    return `the snapshot excludes ${s.snapshot.recipe.excludedLeaves.length} deposits, more than the ${MAX_RECIPE_EXCLUSIONS} a root's record can list`;
  }
  const onChain = highestPolicyVersion(s.events);
  if (onChain > ASP_POLICY_VERSION) {
    return `the pool's roots follow screening policy version ${onChain}, newer than this server's version ${ASP_POLICY_VERSION}: update this server before it posts again`;
  }
  if (s.rootDue && verifySet(s.snapshot.root, s.snapshot.cid, s.events) === null) return "the snapshot did not pass the publisher's own check";
  return null;
}
function noteRootProblems(cfg, key, s) {
  const c = s.current;
  if (!c || c.status !== "mismatch") return;
  const id = `${key}|${s.currentRoot}|${c.problem}`;
  if (loggedRoots.has(id)) return;
  loggedRoots.add(id);
  const what = c.problem === "version_backwards" ? "was posted under the older open policy after screened roots (is an older publisher still running with this postman key? Run one publisher version per pool)" : `does not match its record (${c.problem})`;
  console.warn(
    `[privacy] ${cfg.network.name} (${cfg.chainId}): the current association-set root ${shortRoot(s.currentRoot)} ${what}; devices refuse to prove against it${s.rootDue ? ", and this publisher posts its own root" : ""}`
  );
}
async function buildScreenedSet(cfg, pool, fresh, exclusions) {
  const key = poolKey(cfg.chainId, pool);
  const { events, lastBlock } = await syncEvents({ chainId: cfg.chainId, force: fresh });
  const client = getPublicClient(cfg.chainId);
  const [currentRoot, headTime] = await Promise.all([
    client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName: "currentASPRoot" }),
    headTimestamp(cfg.chainId, lastBlock)
  ]);
  const cur = checkCurrentRoot({ events, currentRoot });
  const current = cur?.check ?? null;
  const verified = current?.status === "verified" ? current.set : null;
  const previousConsidered = Math.max(verified ? verified.recipe.considered : 0, considerationFloor(events));
  const head = { block: lastBlock, time: headTime };
  const invalid = exclusions.status === "invalid";
  const keepExcluded = invalid && verified && verified.recipe.version === 1 ? new Set(verified.recipe.excludedLeaves) : null;
  const base = {
    deposits: events,
    head,
    confirmations: cfg.aspConfirmations,
    delaySeconds: cfg.aspInclusionDelaySeconds,
    exclude: exclusionMatcher(exclusions.entries, cfg.chainId),
    previousConsidered,
    keepExcluded
  };
  const blocks = blocksNeedingTime(base);
  const blockTime = blocks.length > 0 ? await blockTimestamps(cfg.chainId, blocks) : () => void 0;
  const snapshot = screenDeposits({ ...base, blockTime });
  let rootDue = rootDueFor({ currentRoot, current, snapshot });
  const sameRoot = rootDue && snapshot.root === currentRoot;
  const repair = sameRoot && current?.status === "mismatch";
  const record = sameRoot && !repair;
  if (repair && repaired.has(`${key}|${currentRoot}`)) rootDue = false;
  if (record && recorded.has(recordKey(key, snapshot))) rootDue = false;
  const readmitted = invalid ? [] : readmittedLeaves(verified && verified.recipe.version === 1 ? verified.recipe : null, snapshot.recipe);
  let settling = false;
  if (rootDue && Date.now() - exclusions.changedAt < EXCLUSIONS_SETTLE_SECONDS * 1e3) {
    const before = exclusions.previousSettled ? exclusionMatcher(exclusions.previousSettled, cfg.chainId) : null;
    const admitsListed = before !== null && snapshot.labels.some((label) => {
      if (verified?.has(label)) return false;
      const d = depositOf(events, label);
      return d !== null && before(d.deposit) !== null;
    });
    settling = readmitted.length > 0 || admitsListed;
  }
  if (settling) rootDue = false;
  const partial = {
    chainId: cfg.chainId,
    pool,
    head,
    events,
    delaySeconds: cfg.aspInclusionDelaySeconds,
    confirmations: cfg.aspConfirmations,
    currentRoot,
    currentRecord: currentRoot !== 0n ? rootRecordOf(events, currentRoot) : null,
    current,
    previousConsidered,
    snapshot,
    rootDue,
    repair: repair && rootDue,
    record: record && rootDue,
    readmitted,
    settling,
    exclusions
  };
  noteRootProblems(cfg, key, partial);
  return { ...partial, policyError: policyErrorOf(partial) };
}
function getScreenedSet(opts = {}) {
  let ready;
  try {
    ready = usablePool(opts.chainId);
  } catch (err) {
    return Promise.reject(err);
  }
  const { cfg, pool } = ready;
  const key = poolKey(cfg.chainId, pool);
  const fresh = !!opts.fresh;
  const exclusions = exclusionsNow();
  const hit = screened.get(key);
  if (hit && hit.exclusionsVersion === exclusions.version) {
    if (hit.settledAt === null && (hit.fresh || !fresh)) return hit.promise;
    if (!fresh && hit.settledAt !== null && Date.now() - hit.settledAt < SCREENED_MEMO_MS) return hit.promise;
  }
  const memo3 = { promise: buildScreenedSet(cfg, pool, fresh, exclusions), settledAt: null, fresh, exclusionsVersion: exclusions.version };
  screened.set(key, memo3);
  memo3.promise.then(
    () => {
      memo3.settledAt = Date.now();
    },
    () => {
      if (screened.get(key) === memo3) screened.delete(key);
    }
  );
  return memo3.promise;
}
function excludedLabelsOf(s) {
  return new Set(s.snapshot.excluded.map((e) => e.label));
}
function rootTaint(events, root, excluded) {
  const records = events.filter((e) => e.kind === "asproot" && e.root === root).sort((a, b) => a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : a.blockNumber < b.blockNumber ? 1 : -1);
  for (const e of records) {
    const c = checkRoot({ root, cid: e.cid, events, at: { blockNumber: e.blockNumber, logIndex: e.logIndex } });
    if (c.status === "verified") return c.set.labels.some((l) => excluded.has(l)) ? "holds" : "clean";
  }
  return "unverifiable";
}
async function getPublicAssociationSet(chainId2) {
  const s = await getScreenedSet({ chainId: chainId2 });
  if (s.currentRoot !== 0n) {
    const verified = verifiedCurrent(s);
    return {
      chainId: s.chainId,
      pool: s.pool,
      labels: verified ? [...verified.labels] : [],
      memberCount: verified ? verified.memberCount : 0,
      root: s.currentRoot,
      head: s.head.block,
      cid: s.currentRecord?.cid ?? null,
      onChain: true
    };
  }
  return {
    chainId: s.chainId,
    pool: s.pool,
    labels: [...s.snapshot.labels],
    memberCount: s.snapshot.memberCount,
    root: s.snapshot.root,
    head: s.head.block,
    cid: s.snapshot.cid,
    onChain: false
  };
}
async function getPublicAssociationSets() {
  const { ok, unavailable } = await settlePools("asp.set", (cfg) => getPublicAssociationSet(cfg.chainId));
  return { sets: ok, unavailable };
}
var autoPublishing = /* @__PURE__ */ new Map();
function setAutoPublishRunning(chainIds, seconds) {
  for (const id of chainIds) {
    if (seconds === null) autoPublishing.delete(id);
    else autoPublishing.set(id, seconds);
  }
  statuses.clear();
}
function autoPublishState(chainId2) {
  const seconds = autoPublishing.get(chainId2);
  return seconds !== void 0 ? { running: true, seconds } : { running: false, seconds: privacyConfig().autoPublishSeconds };
}
function screeningOf(s) {
  const config = chainConfig(s.chainId);
  const verified = verifiedCurrent(s);
  const invalid = s.exclusions.status === "invalid";
  return {
    walletPublishable: s.policyError === null && !s.settling,
    publicationMode: isMainnetChainId(config.chainId) && isFinalV2Protocol(config.protocol) && config.aspPostmanPrivateKey === null ? "wallet" : "server",
    policyVersion: ASP_POLICY_VERSION,
    delaySeconds: s.delaySeconds,
    confirmations: s.confirmations,
    autoPublish: autoPublishState(s.chainId),
    exclusions: s.exclusions.status,
    snapshot: {
      asOfBlock: s.head.block.toString(),
      asOfTime: s.head.time,
      considered: s.snapshot.recipe.considered,
      memberCount: s.snapshot.memberCount,
      waiting: s.snapshot.waiting,
      root: s.snapshot.root.toString(),
      cid: s.snapshot.cid
    },
    current: s.currentRoot === 0n || s.current === null ? null : {
      root: s.currentRoot.toString(),
      cid: s.currentRecord?.cid ?? null,
      status: s.current.status,
      considered: verified ? verified.recipe.considered : null,
      memberCount: verified ? verified.memberCount : null
    },
    rootDue: s.rootDue,
    readmitted: s.readmitted.length,
    // the deposits the list names (label, leaf, reason code): never a note, a date (the list's, or when this server
    // first matched an entry) or an address that never deposited
    excluded: s.snapshot.excluded.map((e) => ({
      leafIndex: e.leafIndex,
      label: e.label.toString(),
      reason: e.reason,
      considered: e.considered
    })),
    settling: s.settling,
    // nothing about the next root while the list cannot be read: it depends on a list this server does not have
    next: verified && !invalid ? nextChange(verified, s.snapshot.labels) : null
  };
}
function nextChange(current, next) {
  const kept = new Set(next);
  return { joins: next.filter((l) => !current.has(l)).length, removals: current.labels.filter((l) => !kept.has(l)).length };
}
var statuses = /* @__PURE__ */ new Map();
var STATUS_MEMO_MS = 15e3;
async function buildStatus(cfg, pool, fresh) {
  const s = await getScreenedSet({ chainId: cfg.chainId, fresh });
  const client = getPublicClient(cfg.chainId);
  const [postman, funding] = await Promise.all([
    client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName: "aspPostman" }),
    readFunding(cfg.chainId)
  ]);
  const { aspPublishBlock } = await effectivePublisherServices(cfg, postman, funding);
  const automation = await readASPWorkerMonitor(cfg, postman);
  const automatic = automation?.state === "verified" && workerIsHealthy(automation.worker);
  const block = s.policyError ? "policy_error" : aspPublishBlock;
  return {
    chainId: cfg.chainId,
    pool,
    confirmations: cfg.aspConfirmations,
    memberCount: s.snapshot.memberCount,
    localRoot: s.snapshot.root.toString(),
    onChainRoot: s.currentRoot.toString(),
    onChainIsCurrent: s.currentRoot === s.snapshot.root,
    canPublish: block === null,
    publishBlock: block,
    head: s.head.block.toString(),
    screening: {
      ...screeningOf(s),
      publisher: postman,
      ...automation ? { automation } : {},
      ...automatic ? { publicationMode: "server", autoPublish: { running: true, seconds: automation.worker.intervalSeconds } } : {}
    }
  };
}
function getASPStatus(chainId2, o = {}) {
  let ready;
  try {
    ready = usablePool(chainId2);
  } catch (err) {
    return Promise.reject(err);
  }
  const { cfg, pool } = ready;
  const key = poolKey(cfg.chainId, pool);
  const exclusions = exclusionsNow();
  const hit = statuses.get(key);
  if (!o.fresh && hit && hit.exclusionsVersion === exclusions.version && (hit.settledAt === null || Date.now() - hit.settledAt < STATUS_MEMO_MS)) {
    return hit.promise;
  }
  const memo3 = { promise: buildStatus(cfg, pool, !!o.fresh), settledAt: null, exclusionsVersion: exclusions.version };
  statuses.set(key, memo3);
  memo3.promise.then(
    () => {
      memo3.settledAt = Date.now();
    },
    () => {
      if (statuses.get(key) === memo3) statuses.delete(key);
    }
  );
  return memo3.promise;
}
async function getASPStatuses() {
  const { ok, unavailable } = await settlePools("asp.status", (cfg) => getASPStatus(cfg.chainId));
  return { pools: ok, unavailable };
}
function invalidateAnswers(key) {
  staleEvents.add(key);
  screened.delete(key);
  statuses.delete(key);
}
var publishing = /* @__PURE__ */ new Map();
var sending = /* @__PURE__ */ new Map();
var sentNow = /* @__PURE__ */ new WeakSet();
function sentNewTransaction(result) {
  return sentNow.has(result);
}
var pausedBecause = /* @__PURE__ */ new WeakMap();
function policyErrorReason(result) {
  return pausedBecause.get(result) ?? null;
}
var pendingPublishes = /* @__PURE__ */ new Map();
var PENDING_PUBLISH_MS = 10 * 6e4;
function publishResult(cfg, pool, status, root, txHash2) {
  return { chainId: cfg.chainId, pool, status, root: root === null ? null : root.toString(), ...txHash2 ? { txHash: txHash2 } : {} };
}
function replacedAfter(s, minedAt) {
  return !!s.currentRecord?.at && s.currentRecord.at.blockNumber > minedAt;
}
function logPost(cfg, s) {
  const name = `${cfg.network.name} (${cfg.chainId})`;
  const verified = verifiedCurrent(s);
  const removed = verified ? s.snapshot.excluded.filter((e) => e.considered && verified.has(e.label)).length : 0;
  if (s.repair) {
    console.log(`[privacy] ${name}: posting the current association-set root once more with its screening record (its record did not match it)`);
  }
  if (s.record) {
    const added = newlyListedLeaves(s.current, s.snapshot.recipe).length;
    console.log(
      `[privacy] ${name}: posting the current association-set root once more with a record that lists ${added} newly excluded deposit(s) (listed before they joined; the members do not change)`
    );
  }
  if (removed > 0) {
    console.log(`[privacy] ${name}: the new association-set root removes ${removed} deposit(s) that the exclusion list names${s.snapshot.memberCount === 0 ? " (no member is left: the empty set's root)" : ""}`);
  }
  if (s.readmitted.length > 0) {
    console.log(`[privacy] ${name}: the new association-set root admits again ${s.readmitted.length} deposit(s) that the current root excludes (leaves ${s.readmitted.join(", ")}): an exclusion was lifted`);
  }
}
async function decideAndSend(cfg, pool) {
  const result = (status, root2, txHash3) => ({ result: publishResult(cfg, pool, status, root2, txHash3) });
  try {
    await ensurePoolContract(cfg.chainId);
  } catch (err) {
    if (err instanceof PoolUnavailableError) return result("unavailable", null);
    throw err;
  }
  const s = await getScreenedSet({ chainId: cfg.chainId, fresh: true });
  const root = s.snapshot.root;
  if (!s.rootDue) return result(s.currentRoot === 0n && s.snapshot.memberCount === 0 ? "empty" : "current", root);
  if (s.policyError !== null || s.snapshot.cid === null) {
    const paused = publishResult(cfg, pool, "policy_error", root);
    pausedBecause.set(paused, s.policyError ?? "the snapshot has no record");
    return { result: paused };
  }
  const cid = s.snapshot.cid;
  if (!cfg.aspPostmanPrivateKey) return result("no_key", root);
  const client = getPublicClient(cfg.chainId);
  const wallet = makeWalletClient(cfg.aspPostmanPrivateKey, cfg.chainId);
  const postman = await client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName: "aspPostman" });
  if (postman.toLowerCase() !== wallet.account.address.toLowerCase()) return result("not_postman", root);
  await requireDedicatedASPSigner(cfg, client, wallet.account.address);
  const key = poolKey(cfg.chainId, pool);
  const prior = pendingPublishes.get(key);
  if (prior && prior.root === root) {
    const young = Date.now() - prior.sentAt < PENDING_PUBLISH_MS;
    if (!prior.txHash) {
      if (young) return result("pending", root);
    } else {
      const receipt = await client.getTransactionReceipt({ hash: prior.txHash }).catch(() => null);
      if (receipt?.status === "success") {
        if (!s.repair && !s.record && (young || !replacedAfter(s, receipt.blockNumber))) return result("published", root, prior.txHash);
      } else if (receipt) pendingPublishes.delete(key);
      else if (young) return result("pending", root, prior.txHash);
    }
  }
  const funding = await readFunding(cfg.chainId, { fresh: true });
  if (funding?.postman && !funding.postman.funded) return result("unfunded", root);
  const live = pendingPublishes.get(key);
  if (!(live && live.root !== root && live.txHash)) {
    const me = wallet.account.address;
    const inFlight = await Promise.all([
      client.getTransactionCount({ address: me, blockTag: "latest" }),
      client.getTransactionCount({ address: me, blockTag: "pending" })
    ]).then(
      ([mined, sent]) => sent > mined,
      () => false
    );
    if (inFlight) return result("pending", root, live && live.root === root ? live.txHash : null);
  }
  const { request } = await client.simulateContract({
    address: pool,
    abi: PRIVACY_POOL_ABI,
    functionName: "updateASPRoot",
    args: [root, cid],
    account: wallet.account
  });
  const record = { root, txHash: null, sentAt: Date.now() };
  pendingPublishes.set(key, record);
  logPost(cfg, s);
  let txHash2;
  try {
    txHash2 = await wallet.writeContract(request);
    if (s.repair) repaired.add(`${key}|${root}`);
    if (s.record) recorded.add(recordKey(key, s.snapshot));
  } catch (err) {
    if (pendingPublishes.get(key) === record) pendingPublishes.delete(key);
    if (isInsufficientFunds(err)) {
      forgetFunding(cfg.chainId);
      return result("unfunded", root);
    }
    throw err;
  } finally {
    invalidateAnswers(key);
  }
  record.txHash = txHash2;
  return { root, txHash: txHash2 };
}
async function publishOnce(cfg, pool) {
  const sent = await withPoolDeadline(cfg, singleFlight(sending, poolKey(cfg.chainId, pool), () => decideAndSend(cfg, pool)));
  if ("result" in sent) return sent.result;
  const { root, txHash: txHash2 } = sent;
  const key = poolKey(cfg.chainId, pool);
  const client = getPublicClient(cfg.chainId);
  const fresh = (status) => {
    const r = publishResult(cfg, pool, status, root, txHash2);
    sentNow.add(r);
    return r;
  };
  let receipt;
  try {
    receipt = await client.waitForTransactionReceipt({ hash: txHash2, timeout: Math.max(1, cfg.receiptWaitMs) });
  } catch {
    return fresh("pending");
  } finally {
    invalidateAnswers(key);
  }
  if (receipt.status !== "success") {
    if (pendingPublishes.get(key)?.txHash === txHash2) pendingPublishes.delete(key);
    return fresh("unavailable");
  }
  return fresh("published");
}
function publishASPRoot(chainId2) {
  let cfg;
  try {
    cfg = chainConfig(chainId2);
  } catch (err) {
    return Promise.reject(err);
  }
  const pool = cfg.pool;
  if (!pool) return Promise.resolve({ chainId: cfg.chainId, pool: null, status: "unavailable", root: null });
  return singleFlight(publishing, poolKey(cfg.chainId, pool), () => publishOnce(cfg, pool));
}
async function publishBehindRoots() {
  const { chains } = privacyConfig();
  const settled = await Promise.allSettled(chains.map((c) => publishASPRoot(c.chainId)));
  return {
    results: settled.map((s, i) => {
      if (s.status === "fulfilled") return s.value;
      logPoolFailure(chains[i], "asp.publish", s.reason);
      return { chainId: chains[i].chainId, pool: chains[i].pool, status: "unavailable", root: null };
    })
  };
}
function onChainExcluded(s) {
  const verified = verifiedCurrent(s);
  if (!verified || verified.recipe.excludedLeaves.length === 0) return [];
  const byLeaf = new Map(depositsInLeafOrder(s.events).map((d) => [d.leafIndex, d.label]));
  return verified.recipe.excludedLeaves.map((leaf) => byLeaf.get(leaf)).filter((l) => l !== void 0);
}
async function refusedASPRoot(chainId2, root) {
  const { cfg, pool } = usablePool(chainId2);
  const list = exclusionsNow();
  if (list.status !== "invalid" && !list.entries.some((e) => e.chainId === null || e.chainId === cfg.chainId)) return false;
  const client = getPublicClient(cfg.chainId);
  const currentRoot = await client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName: "currentASPRoot" });
  if (root === currentRoot) return false;
  let s = await getScreenedSet({ chainId: cfg.chainId });
  if (s.currentRoot !== currentRoot) s = await getScreenedSet({ chainId: cfg.chainId, fresh: true });
  if (list.status === "invalid" && verifiedCurrent(s) === null) return true;
  const excluded = excludedLabelsOf(s);
  for (const label of onChainExcluded(s)) excluded.add(label);
  if (excluded.size === 0) return false;
  return rootTaint(s.events, root, excluded) !== "clean";
}

// server/privacy/pools.ts
import { TRPCError as TRPCError4 } from "@trpc/server";
import { erc20Abi as erc20Abi2, zeroAddress as zeroAddress2 } from "viem";

// shared/privacy/associationSet.ts
function associationSetLabels(events, opts = {}) {
  const { cutoffBlock } = opts;
  return events.filter((e) => e.kind === "deposit" && (cutoffBlock === void 0 || e.blockNumber <= cutoffBlock)).sort((a, b) => a.leafIndex - b.leafIndex).map((e) => e.label);
}
function buildAssociationSet(labels, depth = TREE_DEPTH) {
  const tree = new MerkleTree(depth);
  const roots = [tree.root];
  for (const label of labels) {
    tree.insert(label);
    roots.push(tree.root);
  }
  return { labels: [...labels], roots, tree };
}
function prefixSizes(set) {
  const sizes = /* @__PURE__ */ new Map();
  for (let k = 1; k < set.roots.length; k++) sizes.set(set.roots[k], k);
  return sizes;
}
var SENT = "No withdrawal was sent.";
var RAGEQUIT_NOW = "Ragequit (public exit) works now.";
var MESSAGES = {
  NOT_MEMBER: "This deposit is not in the association set yet. Wait until it is confirmed and try again. No withdrawal was sent; ragequit (public exit) works now.",
  NO_PUBLISHED_ROOT: "No published association-set root includes this deposit yet, so a private withdrawal is not possible right now. No withdrawal was sent. Try again after the association-set publisher posts a newer root; ragequit (public exit) works now.",
  ROOT_NOT_KNOWN: "The association-set root built on this device is not a known root on-chain, so no proof was made and no withdrawal was sent. Sync and try again; ragequit (public exit) works now.",
  INVALID_PROOF: "The association-set proof built on this device does not verify, so no proof was made and no withdrawal was sent.",
  WAITING: `This deposit is waiting for screening, so it cannot be withdrawn privately yet. ${SENT} ${RAGEQUIT_NOW}`,
  EXCLUDED: `This deposit was excluded from the association set, so it cannot be withdrawn privately. Use the public exit (ragequit): it returns the deposit to the address that made it. ${SENT}`,
  REMOVAL_ANNOUNCED: `The operator has announced that this deposit will be excluded from the association set, but the association set on-chain still includes it, so this app does not withdraw it privately for now. ${SENT}`,
  UNVERIFIED_ROOT: `The newest association-set root could not be checked on this device, so no proof was made. ${SENT} Sync and try again.`,
  SET_CHANGED: setChangedMessage(null),
  DECLINED: SENT
};
function setChangedMessage(dropped) {
  const what = dropped === null ? "deposits that were in it a moment ago, whose exclusion the operator's status, as this app last read it, did not announce" : `${dropped.toLocaleString("en-US")} deposit${dropped === 1 ? "" : "s"} that ${dropped === 1 ? "was" : "were"} in it a moment ago, whose exclusion the operator's status, as this app last read it, did not announce`;
  return `The association set changed while this withdrawal was being prepared: the newest root leaves out ${what} (an exclusion announced since then stops a withdrawal this way too). ${SENT} A new attempt is proved against the new set; the app asks first only if that set is small or shrank sharply, and whether and when you try again can tell the operator something.`;
}
var UNVERIFIED_MESSAGES = {
  missing_deposits: MESSAGES.UNVERIFIED_ROOT,
  no_record: MESSAGES.UNVERIFIED_ROOT,
  root: `The newest association-set root does not match the list its record describes, so no proof was made. ${SENT}`,
  exclusions: `The newest association-set root does not match the list its record describes, so no proof was made. ${SENT}`,
  malformed: `The newest association-set root carries a record this app cannot read, so no proof was made. ${SENT}`,
  lowered: `The newest association-set root leaves out deposits that an earlier root counted, without listing them as excluded. The screening policy does not allow that, so no proof was made. ${SENT}`,
  version_backwards: `The newest association-set root was posted under the older open policy after screened roots (the policy version went backwards), so no proof was made. ${SENT}`,
  outdated: `The newest association-set root follows a newer screening policy than this app knows. This app is out of date: reload the page. ${SENT}`
};

// shared/privacy/guidance.ts
import { formatEther } from "viem";

// shared/privacy/simulate.ts
var WAIT_STEPS = [600, 1800, 3600, 10800, 21600, 43200, 86400, 172800, 259200, 604800, 1209600, 2592e3];

// shared/privacy/guidance.ts
var DAY = 86400;
var MILLI = 10n ** 15n;
var ETHER = 10n ** 18n;
var eth = (wei) => formatEther(wei);
var STANDARD_AMOUNTS = [10n * MILLI, 50n * MILLI, 100n * MILLI, 500n * MILLI, ETHER, 5n * ETHER];
var STANDARD_LADDER = `${STANDARD_AMOUNTS.map(eth).join(" \xB7 ")} ETH`;
var isStandardAmount = (wei, amounts = STANDARD_AMOUNTS) => amounts.includes(wei);
var PACE_WINDOW = 7 * DAY;
var QUIET_PACE = 1 / 7;
var LONGEST_WAIT = WAIT_STEPS[WAIT_STEPS.length - 1];

// server/privacy/submissionQueue.ts
var SubmissionQueue = class {
  tail = Promise.resolve();
  entries = /* @__PURE__ */ new Map();
  uncertain = false;
  run(id, job, terms = id) {
    const existing = this.entries.get(id);
    if (existing)
      return existing.terms === terms ? existing.promise : Promise.reject(
        new Error(
          "A different withdrawal for this note was already submitted. Sync and check its transaction before retrying."
        )
      );
    if (this.entries.size >= 1e3)
      return Promise.reject(
        new Error(
          "Relayer submission capacity reached; operator reconciliation is required."
        )
      );
    let attempted = false;
    const run = this.tail.then(async () => {
      if (this.uncertain)
        throw new Error(
          "Relayer submission status is uncertain. Check chain status; the operator must reconcile pending transactions before this signer resumes."
        );
      return job((uncertain = true) => {
        attempted = uncertain;
      });
    });
    this.entries.set(id, { terms, promise: run });
    this.tail = run.catch(() => void 0);
    void run.catch(() => {
      if (attempted) this.uncertain = true;
      else if (this.entries.get(id)?.promise === run) this.entries.delete(id);
    });
    return run;
  }
};

// server/privacy/relayer.ts
import { keccak256 as keccak2564, toBytes as toBytes3 } from "viem";
import { TRPCError as TRPCError3 } from "@trpc/server";
import {
  BaseError as BaseError3,
  ContractFunctionRevertedError as ContractFunctionRevertedError2,
  TransactionReceiptNotFoundError
} from "viem";

// shared/privacy/types.ts
var WITHDRAW_PUBLIC_SIGNALS = {
  newCommitmentHash: 0,
  existingNullifierHash: 1,
  withdrawnValue: 2,
  stateRoot: 3,
  ASPRoot: 4,
  context: 5
};

// server/privacy/relayer.ts
var queues = /* @__PURE__ */ new WeakMap();
function relayerAddress(chainId2) {
  return keyAddress(chainConfig(chainId2).relayerPrivateKey);
}
function computeFee(withdrawnValue, chainId2) {
  const { relayerFeeBps, relayerMinFeeWei } = chainConfig(chainId2);
  const pct = withdrawnValue * BigInt(relayerFeeBps) / 10000n;
  return pct > relayerMinFeeWei ? pct : relayerMinFeeWei;
}
async function getQuote(chainId2) {
  const cfg = chainConfig(chainId2);
  const relayer = keyAddress(cfg.relayerPrivateKey);
  let reason = !cfg.pool && cfg.problems.length === 0 ? "no_pool" : cfg.problems.length > 0 || contractCheckFailed(cfg.chainId) ? "pool_unavailable" : !relayer ? "no_relayer_key" : null;
  if (reason === null) {
    const funding = await readFunding(cfg.chainId);
    if (funding?.relayer && !funding.relayer.funded) reason = "relayer_unfunded";
  }
  return {
    chainId: cfg.chainId,
    pool: cfg.pool,
    available: reason === null,
    reason,
    relayer,
    feeBps: cfg.relayerFeeBps,
    minFeeWei: cfg.relayerMinFeeWei.toString(),
    expiresAt: Math.floor(Date.now() / 1e3) + cfg.quoteTtlSeconds
  };
}
async function getQuotes() {
  return { quotes: await Promise.all(privacyConfig().chains.map((c) => getQuote(c.chainId))) };
}
var ASP_ROOT_REFUSED = "The association-set root this proof used is no longer accepted. Nothing was sent; make a new proof.";
function relayerUnfunded(networkName) {
  return new TRPCError3({
    code: "PRECONDITION_FAILED",
    message: `The relayer for ${networkName} has too little testnet ETH to send a withdrawal right now. Nothing was sent.`
  });
}
function revertReason(err) {
  if (err instanceof BaseError3) {
    const revert = err.walk(
      (e) => e instanceof ContractFunctionRevertedError2
    );
    if (revert?.data?.errorName) return revert.data.errorName;
  }
  return describeError(err);
}
async function relayWithdrawal(req) {
  const cfg = chainConfig(req.chainId);
  const name = cfg.network.name;
  if (cfg.problems.length > 0) throw new PoolUnavailableError(cfg, "config_error");
  const pool = cfg.pool;
  if (!pool || cfg.scope === null) throw new TRPCError3({ code: "PRECONDITION_FAILED", message: `${name} has no privacy pool yet` });
  if (req.pubSignals.length !== 6) throw new TRPCError3({ code: "BAD_REQUEST", message: "Expected 6 public signals" });
  const { withdrawal } = req;
  let context2;
  try {
    context2 = computeContext(cfg.scope, withdrawal);
  } catch {
    throw new TRPCError3({ code: "BAD_REQUEST", message: "Malformed withdrawal parameters" });
  }
  if (context2 !== req.pubSignals[WITHDRAW_PUBLIC_SIGNALS.context]) {
    throw new TRPCError3({ code: "BAD_REQUEST", message: `This proof is for a different pool than the one on ${name}` });
  }
  const me = keyAddress(cfg.relayerPrivateKey);
  if (!me || !cfg.relayerPrivateKey) throw new TRPCError3({ code: "PRECONDITION_FAILED", message: `The relayer for ${name} is not configured` });
  if (withdrawal.relayer.toLowerCase() !== me.toLowerCase()) {
    throw new TRPCError3({ code: "BAD_REQUEST", message: "Proof is bound to a different relayer address" });
  }
  const withdrawnValue = req.pubSignals[WITHDRAW_PUBLIC_SIGNALS.withdrawnValue];
  const requiredFee = computeFee(withdrawnValue, cfg.chainId);
  if (withdrawal.fee < requiredFee) {
    throw new TRPCError3({ code: "BAD_REQUEST", message: `Fee too low on ${name}: required ${requiredFee} wei, got ${withdrawal.fee}` });
  }
  const now = BigInt(Math.floor(Date.now() / 1e3));
  if (withdrawal.deadline !== 0n && withdrawal.deadline < now + 30n) {
    throw new TRPCError3({ code: "BAD_REQUEST", message: "Withdrawal deadline already expired or too close" });
  }
  if (withdrawal.deadline === 0n || withdrawal.deadline > now + BigInt(cfg.quoteTtlSeconds) + 60n) {
    throw new TRPCError3({ code: "BAD_REQUEST", message: "Withdrawal must carry a deadline within the quote window" });
  }
  try {
    await ensurePoolContract(cfg.chainId);
  } catch (err) {
    if (err instanceof TRPCError3) throw err;
    throw new TRPCError3({ code: "INTERNAL_SERVER_ERROR", message: `Relay failed on ${name}: ${describeError(err)}` });
  }
  const funding = await readFunding(cfg.chainId, { fresh: true });
  if (funding?.relayer && !funding.relayer.funded) throw relayerUnfunded(name);
  let refused;
  try {
    refused = await refusedASPRoot(cfg.chainId, req.pubSignals[WITHDRAW_PUBLIC_SIGNALS.ASPRoot]);
  } catch (err) {
    if (err instanceof TRPCError3) throw err;
    throw new TRPCError3({ code: "INTERNAL_SERVER_ERROR", message: `Relay failed on ${name}: ${describeError(err)}` });
  }
  if (refused) throw new TRPCError3({ code: "BAD_REQUEST", message: ASP_ROOT_REFUSED });
  const publicClient = getPublicClient(cfg.chainId);
  const wallet = makeWalletClient(cfg.relayerPrivateKey, cfg.chainId);
  const args = [
    { recipient: withdrawal.recipient, relayer: withdrawal.relayer, fee: withdrawal.fee, deadline: withdrawal.deadline },
    { pA: req.proof.pA, pB: req.proof.pB, pC: req.proof.pC },
    req.pubSignals
  ];
  let queue = queues.get(cfg);
  if (!queue) {
    queue = new SubmissionQueue();
    queues.set(cfg, queue);
  }
  const id = keccak2564(
    toBytes3(
      JSON.stringify(
        args,
        (_k, value) => typeof value === "bigint" ? value.toString() : value
      )
    )
  );
  try {
    const txHash2 = await queue.run(
      req.pubSignals[WITHDRAW_PUBLIC_SIGNALS.existingNullifierHash].toString(),
      async (broadcasting) => {
        let request;
        try {
          ({ request } = await publicClient.simulateContract({
            address: pool,
            abi: PRIVACY_POOL_ABI,
            functionName: "withdraw",
            args,
            account: wallet.account
          }));
        } catch (err) {
          if (!isContractLevelError(err)) {
            throw new TRPCError3({ code: "INTERNAL_SERVER_ERROR", message: `Relay failed on ${name}: ${describeError(err)}` });
          }
          throw new TRPCError3({ code: "BAD_REQUEST", message: `The pool on ${name} rejected the withdrawal: ${revertReason(err)}` });
        }
        try {
          broadcasting();
          return await wallet.writeContract(request);
        } catch (err) {
          if (isInsufficientFunds(err)) {
            broadcasting(false);
            forgetFunding(cfg.chainId);
            throw relayerUnfunded(name);
          }
          throw new TRPCError3({
            code: "INTERNAL_SERVER_ERROR",
            message: `Relay failed on ${name}: ${describeError(err)}`
          });
        }
      },
      id
    );
    return { chainId: cfg.chainId, txHash: txHash2 };
  } catch (err) {
    if (err instanceof TRPCError3) throw err;
    throw new TRPCError3({
      code: "PRECONDITION_FAILED",
      message: err instanceof Error ? err.message : "Relayer submission unavailable"
    });
  }
}
async function getRelayStatus(txHash2, chainId2) {
  const cfg = chainConfig(chainId2);
  if (!cfg.pool || cfg.problems.length > 0) {
    throw new TRPCError3({ code: "PRECONDITION_FAILED", message: `${cfg.network.name} has no usable privacy pool` });
  }
  const receipt = await getPublicClient(cfg.chainId).getTransactionReceipt({ hash: txHash2 }).catch((err) => {
    if (err instanceof TransactionReceiptNotFoundError) return null;
    throw new TRPCError3({
      code: "PRECONDITION_FAILED",
      message: `Receipt status is unavailable on ${cfg.network.name}; check the RPC before retrying.`
    });
  });
  if (!receipt) return { status: "pending" };
  return { status: receipt.status === "success" ? "success" : "reverted", blockNumber: receipt.blockNumber.toString() };
}

// server/privacy/pools.ts
var POOL_INTERVALS = { "1h": 3600, "4h": 14400, "12h": 43200, "24h": 86400, "7d": 604800, "30d": 2592e3 };
var SPARK_BUCKETS = 24;
var DETAIL_BUCKETS = 60;
var ACTIVITY_CAP = 1e3;
var LOAD_MEMO_MS = 5e3;
var NETWORKS_CACHE_MS = 1e4;
function activityOf(e, ts) {
  const base = { txHash: e.txHash, blockNumber: e.blockNumber, timestamp: ts };
  switch (e.kind) {
    case "deposit":
      return { kind: "deposit", value: e.value, fee: 0n, account: e.depositor, relayer: null, ...base };
    case "withdraw":
      return {
        kind: "withdraw",
        value: e.value,
        fee: e.fee,
        account: e.recipient,
        relayer: e.relayer === "0x0000000000000000000000000000000000000000" ? null : e.relayer,
        ...base
      };
    case "ragequit":
      return { kind: "ragequit", value: e.value, fee: 0n, account: e.ragequitter, relayer: null, ...base };
    default:
      return null;
  }
}
var signed = (a) => a.kind === "deposit" ? a.value : -a.value;
var legacySizes = /* @__PURE__ */ new WeakMap();
function legacyPrefixSizes(events) {
  let sizes = legacySizes.get(events);
  if (!sizes) {
    sizes = prefixSizes(buildAssociationSet(associationSetLabels(events)));
    legacySizes.set(events, sizes);
  }
  return sizes;
}
function crowdSteps(events, timeOf, now) {
  const updates = events.filter((e) => e.kind === "asproot" && e.root !== 0n).sort((a, b) => a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1);
  let screenedBefore = false;
  return updates.map((u) => {
    let members = 0;
    if (isScreenedCid(u.cid)) {
      const r = parseRecipe(u.cid);
      members = r && r.version === 1 ? recipeMemberCount(r) : 0;
      screenedBefore = true;
    } else if (!screenedBefore) {
      members = legacyPrefixSizes(events).get(u.root) ?? 0;
    }
    return { timestamp: timeOf(u.blockNumber) ?? now, members };
  });
}
var serverNow = () => Math.floor(Date.now() / 1e3);
async function load(cfg) {
  const { pool, deployBlock } = await ensurePoolContract(cfg.chainId);
  const chainId2 = cfg.chainId;
  const client = getPublicClient(chainId2);
  const head = await client.getBlock();
  const now = Number(head.timestamp);
  const read = (functionName) => client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName });
  const [screened2, scope, owner, aspPostman, dead, minDeposit, nextIndex, aspRoot, tvl, funding] = await Promise.all([
    getScreenedSet({ chainId: chainId2 }),
    read("SCOPE"),
    read("owner"),
    read("aspPostman"),
    read("dead"),
    read("minDeposit"),
    read("nextIndex"),
    read("currentASPRoot"),
    cfg.assetId && cfg.assetId !== "eth" && cfg.asset ? client.readContract({ address: cfg.asset, abi: erc20Abi2, functionName: "balanceOf", args: [pool] }) : client.getBalance({ address: pool }),
    // the relayer's and publisher's balances (cached 30 s, the same for every visitor; unknown when the read fails)
    readFunding(chainId2)
  ]);
  const events = screened2.events;
  const timeOf = await blockTimestamps(chainId2, [...events.map((e) => e.blockNumber), ...deployBlock > 0n ? [deployBlock] : []]);
  const activity = events.map((e) => activityOf(e, timeOf(e.blockNumber) ?? now)).filter((a) => a !== null);
  const deposits = activity.filter((a) => a.kind === "deposit");
  const exits = activity.filter((a) => a.kind !== "deposit");
  const deployedAt = deployBlock > 0n ? timeOf(deployBlock) ?? null : activity[0]?.timestamp ?? null;
  const crowd = crowdSteps(events, timeOf, now);
  const current = verifiedCurrent(screened2);
  return {
    chainId: chainId2,
    pool,
    now,
    events,
    activity,
    crowd,
    timeOf,
    summaryBase: {
      chainId: chainId2,
      pool,
      appDeposits: applicationDepositPolicy(cfg),
      asset: POOL_ASSETS[cfg.assetId ?? "eth"].symbol,
      scope,
      owner,
      aspPostman,
      deployBlock,
      deployedAt,
      dead,
      minDeposit,
      tvl,
      leafCount: Number(nextIndex),
      deposits: deposits.length,
      withdrawals: activity.filter((a) => a.kind === "withdraw").length,
      ragequits: activity.filter((a) => a.kind === "ragequit").length,
      uniqueDepositors: new Set(deposits.map((a) => a.account.toLowerCase())).size,
      aspRootMembers: screened2.currentRoot !== 0n && current ? current.memberCount : 0,
      aspMembers: screened2.snapshot.memberCount,
      aspRootPublished: aspRoot !== 0n,
      depositedTotal: deposits.reduce((s, a) => s + a.value, 0n),
      withdrawnTotal: exits.reduce((s, a) => s + a.value, 0n),
      feesPaid: exits.reduce((s, a) => s + a.fee, 0n),
      relayer: relayerAddress(chainId2),
      relayerFeeBps: cfg.relayerFeeBps,
      relayerMinFeeWei: cfg.relayerMinFeeWei,
      ...relayerServices(cfg, funding),
      // publishing paused (an invalid exclusion list, say) is reported like a publisher that cannot post
      ...screened2.policyError !== null ? PAUSED : await effectivePublisherServices(cfg, aspPostman, funding)
    }
  };
}
var PAUSED = Object.freeze({ aspCanPublish: false, aspPublishBlock: "policy_error" });
var loads = /* @__PURE__ */ new Map();
function loadPool(cfg) {
  const key = poolKey(cfg.chainId, usablePool(cfg.chainId).pool);
  const hit = loads.get(key);
  if (hit && (hit.settledAt === null || Date.now() - hit.settledAt < LOAD_MEMO_MS)) return hit.promise;
  const memo3 = { promise: load(cfg), settledAt: null };
  const settle = () => {
    memo3.settledAt = Date.now();
  };
  memo3.promise.then(settle, settle);
  loads.set(key, memo3);
  return memo3.promise;
}
function bucketize(activity, crowd, now, span, buckets) {
  const start = now - span;
  const size = span / buckets;
  const points = Array.from({ length: buckets }, (_, i) => ({
    t: Math.round(start + size * (i + 1)),
    tvl: 0n,
    deposited: 0n,
    exited: 0n,
    members: 0,
    count: 0
  }));
  let tvlBefore = 0n;
  let intervalDeposits = 0n;
  let intervalWithdrawals = 0n;
  let intervalCount = 0;
  for (const a of activity) {
    if (a.timestamp < start) {
      tvlBefore += signed(a);
      continue;
    }
    const idx = Math.min(buckets - 1, Math.max(0, Math.floor((a.timestamp - start) / size)));
    const p = points[idx];
    p.count++;
    intervalCount++;
    if (a.kind === "deposit") {
      p.deposited += a.value;
      intervalDeposits += a.value;
    } else {
      p.exited += a.value;
      intervalWithdrawals += a.value;
    }
  }
  let tvl = tvlBefore;
  let step = 0;
  for (const p of points) {
    tvl += p.deposited - p.exited;
    p.tvl = tvl;
    while (step < crowd.length && crowd[step].timestamp <= p.t) step++;
    p.members = step > 0 ? crowd[step - 1].members : 0;
  }
  return { intervalDeposits, intervalWithdrawals, intervalCount, points };
}
function summarize(l, interval2) {
  const b = bucketize(l.activity, l.crowd, l.now, POOL_INTERVALS[interval2], SPARK_BUCKETS);
  return {
    ...l.summaryBase,
    interval: interval2,
    intervalDeposits: b.intervalDeposits,
    intervalWithdrawals: b.intervalWithdrawals,
    intervalCount: b.intervalCount,
    netFlow: b.points.map((p) => (p.deposited - p.exited).toString()),
    tvlSeries: b.points.map((p) => p.tvl.toString()),
    recent: l.activity.slice(-25).reverse()
  };
}
function privacyHealth(activity, asset = "eth") {
  const deposits = activity.filter((a) => a.kind === "deposit");
  const withdrawals = activity.filter((a) => a.kind === "withdraw");
  const amountCount = /* @__PURE__ */ new Map();
  for (const d of deposits) amountCount.set(d.value.toString(), (amountCount.get(d.value.toString()) ?? 0) + 1);
  const depositors = new Set(deposits.map((d) => d.account.toLowerCase()));
  let exactMatch = 0;
  for (const w of withdrawals) {
    if (deposits.some((d) => d.timestamp <= w.timestamp && d.value === w.value)) exactMatch++;
  }
  const all = [...deposits, ...withdrawals];
  return {
    uniqueAmountDeposits: deposits.filter((d) => amountCount.get(d.value.toString()) === 1).length,
    exactMatchWithdrawals: exactMatch,
    recipientIsDepositor: withdrawals.filter((w) => depositors.has(w.account.toLowerCase())).length,
    selfRelayed: withdrawals.filter((w) => w.relayer === null).length,
    standardAmountShare: all.length ? all.filter((a) => isStandardAmount(a.value, standardAmountsForAsset(asset))).length / all.length : 1
  };
}
async function listPools(interval2) {
  const { chains } = privacyConfig();
  const { ok, unavailable } = await settlePools("pools", loadPool);
  return {
    now: serverNow(),
    networks: chains.map((c) => ({ chainId: c.chainId, pool: c.pool })),
    pools: ok.map((l) => ({ ...summarize(l, interval2), now: l.now })),
    unavailable
  };
}
async function getPoolDetail(chainId2, address2, interval2) {
  const cfg = chainConfig(chainId2);
  if (!cfg.pool || cfg.pool.toLowerCase() !== address2.toLowerCase()) {
    throw new TRPCError4({ code: "NOT_FOUND", message: `No privacy pool at ${address2} on ${cfg.network.name} (${cfg.chainId})` });
  }
  let l;
  try {
    l = await withPoolDeadline(cfg, loadPool(cfg));
  } catch (err) {
    if (err instanceof TRPCError4) throw err;
    logPoolFailure(cfg, "poolDetail", err);
    throw new PoolUnavailableError(cfg, "rpc_error");
  }
  const span = POOL_INTERVALS[interval2];
  const b = bucketize(l.activity, l.crowd, l.now, span, DETAIL_BUCKETS);
  const aspUpdates = l.events.filter((e) => e.kind === "asproot").map((e) => ({ root: e.root, cid: e.cid, timestamp: l.timeOf(e.blockNumber) ?? l.now, txHash: e.txHash })).reverse();
  const activity = [...l.activity].reverse();
  return {
    now: l.now,
    pool: summarize(l, interval2),
    series: b.points,
    activity: activity.slice(0, ACTIVITY_CAP),
    activityTruncated: activity.length > ACTIVITY_CAP,
    aspUpdates,
    health: privacyHealth(l.activity, cfg.assetId ?? "eth")
  };
}
async function getPoolActivity() {
  const { ok, unavailable } = await settlePools("poolActivity", loadPool);
  return {
    now: serverNow(),
    pools: ok.map((l) => ({ chainId: l.chainId, pool: l.pool, now: l.now, activity: l.activity })),
    unavailable
  };
}
async function networkStatus(cfg) {
  const chainId2 = cfg.chainId;
  if (!cfg.pool && cfg.problems.length === 0) return { chainId: chainId2, configured: false };
  const pool = cfg.pool ?? zeroAddress2;
  const appDeposits = applicationDepositPolicy(cfg);
  if (cfg.problems.length > 0) return { chainId: chainId2, configured: true, available: false, pool, appDeposits, reason: "config_error" };
  try {
    const { deployBlock, scope, lastRoot, aspRoot, nextIndex, dead, minDeposit, poolBalance, aspPostman, funding } = await withPoolDeadline(
      cfg,
      (async () => {
        const { deployBlock: deployBlock2 } = await ensurePoolContract(chainId2);
        const client = getPublicClient(chainId2);
        const read = (functionName) => client.readContract({ address: pool, abi: PRIVACY_POOL_ABI, functionName });
        const [scope2, lastRoot2, aspRoot2, nextIndex2, dead2, minDeposit2, poolBalance2, aspPostman2, funding2] = await Promise.all([
          read("SCOPE"),
          read("getLastRoot"),
          read("currentASPRoot"),
          read("nextIndex"),
          read("dead"),
          read("minDeposit"),
          cfg.assetId && cfg.assetId !== "eth" && cfg.asset ? client.readContract({ address: cfg.asset, abi: erc20Abi2, functionName: "balanceOf", args: [pool] }) : client.getBalance({ address: pool }),
          read("aspPostman"),
          // the relayer's and publisher's balances (cached 30 s, the same for every visitor; unknown when the read fails)
          readFunding(chainId2)
        ]);
        return { deployBlock: deployBlock2, scope: scope2, lastRoot: lastRoot2, aspRoot: aspRoot2, nextIndex: nextIndex2, dead: dead2, minDeposit: minDeposit2, poolBalance: poolBalance2, aspPostman: aspPostman2, funding: funding2 };
      })()
    );
    return {
      chainId: chainId2,
      configured: true,
      available: true,
      pool,
      appDeposits,
      deployBlock,
      scope,
      lastRoot,
      aspRoot,
      leafCount: BigInt(nextIndex),
      dead,
      minDeposit,
      poolBalance,
      relayer: relayerAddress(chainId2),
      relayerFeeBps: cfg.relayerFeeBps,
      ...relayerServices(cfg, funding),
      // the landing's answer reads no events: an invalid exclusion list is the pause it can see (privacy.pools and
      // privacy.asp.status report every cause)
      ...readExclusions(privacyConfig().aspExclusions).status === "invalid" ? PAUSED : await effectivePublisherServices(cfg, aspPostman, funding)
    };
  } catch (err) {
    logPoolFailure(cfg, "networks", err);
    return { chainId: chainId2, configured: true, available: false, pool, appDeposits, reason: unavailableReason(err) };
  }
}
var networksMemos = /* @__PURE__ */ new Map();
function getNetworks() {
  const asset = requestPoolAsset();
  const hit = networksMemos.get(asset);
  if (hit && (hit.settledAt === null || Date.now() - hit.settledAt < NETWORKS_CACHE_MS)) return hit.promise;
  const memo3 = {
    promise: Promise.resolve().then(async () => ({
      protocol: privacyConfig().protocol,
      networks: await Promise.all(privacyConfig().chains.map(networkStatus))
    })),
    settledAt: null
  };
  const settle = () => {
    memo3.settledAt = Date.now();
  };
  memo3.promise.then(settle, () => {
    if (networksMemos.get(asset) === memo3) networksMemos.delete(asset);
  });
  networksMemos.set(asset, memo3);
  return memo3.promise;
}
onPoolReset((chainId2, pool) => {
  loads.delete(poolKey(chainId2, pool));
  networksMemos.clear();
});

// server/privacy/depositLimits.ts
import { TRPCError as TRPCError5 } from "@trpc/server";
async function getDepositCapacity(policy = BETA_DEPOSIT_POLICY) {
  return withPoolAsset(policy.assetId, async () => {
    const cfg = chainConfig(policy.chainId);
    if (!cfg.pool || cfg.chainId !== policy.chainId || cfg.pool.toLowerCase() !== policy.pool.toLowerCase() || cfg.assetId !== policy.assetId || cfg.protocol !== V2_ERC20_PROTOCOL || cfg.asset?.toLowerCase() !== policy.asset.toLowerCase())
      throw new TRPCError5({
        code: "PRECONDITION_FAILED",
        message: `The API does not serve the matching ${policy.chainId === 1 ? "Ethereum USDC" : "Robinhood USDG"} profile`
      });
    try {
      return await withPoolDeadline(
        cfg,
        (async () => {
          await ensurePoolContract(policy.chainId);
          return readBetaDepositCapacity(
            getPublicClient(policy.chainId),
            policy
          );
        })()
      );
    } catch {
      throw new TRPCError5({
        code: "PRECONDITION_FAILED",
        message: "Beta capacity is unavailable. Retry when RPC reads recover."
      });
    }
  });
}
async function getDepositCapacities() {
  const results = await Promise.allSettled(
    BETA_DEPOSIT_POLICIES.map((policy) => getDepositCapacity(policy))
  );
  const answer = { capacities: [], unavailable: [] };
  results.forEach((result, index) => {
    const policy = BETA_DEPOSIT_POLICIES[index];
    if (result.status === "fulfilled") answer.capacities.push(result.value);
    else
      answer.unavailable.push({
        chainId: policy.chainId,
        pool: policy.pool,
        assetId: policy.assetId
      });
  });
  return answer;
}

// server/privacy/router.ts
var fieldElement2 = z2.bigint().nonnegative().refine((v) => v < SNARK_SCALAR_FIELD, "not a field element");
var address = z2.string().refine((v) => isAddress2(v), "invalid address");
var txHash = z2.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((v) => v);
var chainId = z2.number().int().positive();
var interval = z2.enum(Object.keys(POOL_INTERVALS));
var g1 = z2.tuple([z2.bigint(), z2.bigint()]);
var proofSchema = z2.object({ pA: g1, pB: z2.tuple([g1, g1]), pC: g1 });
var privacyRouter = router({
  /** Every served network's public configuration and live pool state, in registry order. The landing's request. */
  networks: publicProcedure.query(() => getNetworks()),
  /** Pools explorer: per-pool public statistics, one entry per served pool. */
  pools: publicProcedure.input(z2.object({ interval: interval.default("24h") }).optional()).query(({ input }) => listPools(input?.interval ?? "24h")),
  /** One pool, by chain and address: time series, full public activity, ASP root history, privacy-health heuristics. */
  poolDetail: publicProcedure.input(z2.object({ chainId, pool: address, interval: interval.default("7d") })).query(({ input }) => getPoolDetail(input.chainId, input.pool, input.interval)),
  /**
   * Public deposits/exits with amounts and times, one list per pool. Parameterless and the same for every caller:
   * the vault's privacy check reads its active pool's entry on the device.
   */
  poolActivity: publicProcedure.query(() => getPoolActivity()),
  /** Input-less public snapshot, identical in scope for every visitor. Never accepts an amount. */
  deposit: router({
    capacity: publicProcedure.input(z2.void()).query(() => getDepositCapacity()),
    capacities: publicProcedure.input(z2.void()).query(() => getDepositCapacities())
  }),
  /**
   * Association set (screening policy v1). There is deliberately no per-label proof or per-label state here: asking
   * for the proof or the state of one label tells the server which deposit is about to be spent. Devices rebuild every
   * root's list from their own public events and its recipe cid, build the proof themselves
   * (shared/privacy/associationSet.ts) and work out whether a deposit is waiting or excluded on the device.
   */
  asp: router({
    /**
     * Every pool's status with its screening block (policy, snapshot, the root on-chain as the server checks it,
     * rootDue, the excluded deposits with reason codes): input-less, the same for every visitor.
     */
    status: publicProcedure.query(() => getASPStatuses()),
    /** Every pool's current on-chain root with its cid (and its list), the same for every caller. */
    set: publicProcedure.query(() => getPublicAssociationSets()),
    /**
     * Idempotent, label-free and input-less: publishes on every served pool whose root is due (postman key configured
     * and able to pay for one publish, publishing not paused), so the request does not say which network a withdrawal
     * will be on.
     */
    publish: publicProcedure.mutation(() => publishBehindRoots())
  }),
  relayer: router({
    /** One quote per served network (available: false with relayer_unfunded when the relayer cannot pay for one). */
    quote: publicProcedure.query(() => getQuotes()),
    submit: publicProcedure.input(
      z2.object({
        chainId,
        withdrawal: z2.object({ recipient: address, relayer: address, fee: z2.bigint().nonnegative(), deadline: z2.bigint().nonnegative() }),
        proof: proofSchema,
        pubSignals: z2.array(fieldElement2).length(6)
      })
    ).mutation(async ({ input }) => {
      try {
        return await relayWithdrawal(input);
      } catch (err) {
        if (err instanceof TRPCError6) throw err;
        const name = networkById(input.chainId)?.name ?? `network ${input.chainId}`;
        throw new TRPCError6({ code: "INTERNAL_SERVER_ERROR", message: `Relay failed on ${name}: ${describeError(err)}` });
      }
    }),
    status: publicProcedure.input(z2.object({ chainId, txHash })).query(({ input }) => getRelayStatus(input.txHash, input.chainId))
  })
});

// server/aztec/settlement.ts
import { readFileSync as readFileSync2 } from "node:fs";
import {
  createPublicClient as createPublicClient2,
  erc20Abi as erc20Abi3,
  http as http2,
  keccak256 as keccak2565,
  zeroHash,
  zeroAddress as zeroAddress4
} from "viem";

// shared/aztec/networks.ts
var AZTEC_NETWORKS = {
  mainnet: {
    id: "mainnet",
    label: "Aztec Alpha",
    l1ChainId: 1,
    rollupVersion: 2070860440,
    explorer: "https://aztecscan.xyz"
  },
  testnet: {
    id: "testnet",
    label: "Aztec Testnet",
    l1ChainId: 11155111,
    rollupVersion: 679261766,
    explorer: "https://testnet.aztecscan.xyz"
  }
};
var AZTEC_SETTLEMENT_NETWORKS = {
  mainnet: {
    rollup: "0xE37A2663Cc9c119BA41572C40fAb0bbb23a5402f",
    outbox: "0xFD2a12658A82d7156DA56c7A8d49A69fC966c8D1",
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
  },
  testnet: {
    rollup: "0x1f435a7F2dA358caF887A470FAeEE7d5D5f4eFBA",
    outbox: "0xA5A0f7a7BDAf280964a1922A68C83462E5F6E15b",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"
  }
};

// shared/aztec/settlement.ts
import {
  concatHex,
  encodeFunctionData,
  encodePacked as encodePacked2,
  isAddress as isAddress3,
  padHex,
  parseAbi as parseAbi3,
  sha256 as sha2562,
  toFunctionSelector,
  toHex,
  zeroAddress as zeroAddress3
} from "viem";
import { z as z3 } from "zod";
var AZTEC_FIELD_MODULUS = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
var settlementAddress = z3.string().refine(
  (value) => isAddress3(value) && value.toLowerCase() !== zeroAddress3,
  "Expected a nonzero Ethereum address"
);
var settlementHash = z3.string().regex(/^0x[\da-fA-F]{64}$/).transform((value) => value);
var field = settlementHash.refine(
  (value) => /^0x[\da-fA-F]{64}$/.test(value) && BigInt(value) > 0n && BigInt(value) < AZTEC_FIELD_MODULUS
);
var uint = z3.string().regex(/^(0|[1-9]\d*)$/).max(78).pipe(z3.string().refine((value) => BigInt(value) < 2n ** 256n));
var AZTEC_TOKEN_PORTAL_ABI = parseAbi3([
  "function initializer() view returns (address)",
  "function underlying() view returns (address)",
  "function l2Bridge() view returns (bytes32)",
  "function outbox() view returns (address)",
  "function rollup() view returns (address)",
  "function rollupVersion() view returns (uint256)",
  "function withdraw(address recipient, uint256 amount, bool withCaller, uint256 epoch, uint256 numCheckpointsInEpoch, uint256 leafIndex, bytes32[] path)"
]);
var AZTEC_OUTBOX_ABI = parseAbi3([
  "function ROLLUP() view returns (address)",
  "function VERSION() view returns (uint256)",
  "function getRootData(uint256 epoch, uint256 numCheckpointsInEpoch) view returns (bytes32)",
  "function hasMessageBeenConsumedAtEpoch(uint256 epoch, uint256 leafId) view returns (bool)"
]);
var aztecSettlementRouteSchema = z3.object({
  id: z3.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  network: z3.enum(["mainnet", "testnet"]),
  adapter: z3.literal("hylsia-aztec-token-portal-v1"),
  l1ChainId: z3.number().int().positive(),
  rollupVersion: z3.number().int().positive(),
  portal: settlementAddress,
  portalCodeHash: settlementHash,
  outbox: settlementAddress,
  outboxCodeHash: settlementHash,
  rollup: settlementAddress,
  l2Bridge: field,
  token: settlementAddress,
  tokenDecimals: z3.number().int().min(0).max(36),
  maxAmountBaseUnits: uint.pipe(
    z3.string().refine((value) => BigInt(value) > 0n && BigInt(value) < 2n ** 128n)
  )
}).strict();
var aztecSettlementManifestSchema = z3.object({
  version: z3.literal(1),
  routes: z3.array(aztecSettlementRouteSchema).max(2)
}).strict().superRefine((manifest, ctx) => {
  if (new Set(manifest.routes.map((route) => route.id)).size !== manifest.routes.length || new Set(manifest.routes.map((route) => route.network)).size !== manifest.routes.length) {
    ctx.addIssue({
      code: "custom",
      message: "Duplicate settlement route or network"
    });
  }
});
var aztecClaimSchema = z3.object({
  routeId: z3.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  recipient: settlementAddress,
  amountBaseUnits: uint.pipe(
    z3.string().refine((value) => BigInt(value) > 0n && BigInt(value) < 2n ** 128n)
  ),
  epoch: uint,
  numCheckpointsInEpoch: z3.number().int().min(1).max(32),
  leafIndex: uint,
  siblingPath: z3.array(settlementHash).max(255)
}).strict().superRefine((claim, ctx) => {
  if (BigInt(claim.leafIndex) >= 2n ** BigInt(claim.siblingPath.length)) {
    ctx.addIssue({
      code: "custom",
      path: ["leafIndex"],
      message: "Leaf index exceeds the proof path"
    });
  }
});
var aztecSettlementReadinessSchema = z3.object({
  transfersEnabled: z3.literal(false),
  checkedAt: z3.number().int().nonnegative(),
  networks: z3.array(
    z3.object({
      network: z3.enum(["mainnet", "testnet"]),
      settlement: z3.enum(["unconfigured", "verified", "unavailable"]),
      reason: z3.enum([
        "portal_not_configured",
        "configuration_invalid",
        "rpc_not_configured",
        "contract_check_failed"
      ]).nullable()
    }).strict()
  ).length(2)
}).strict();

// server/aztec/settlement.ts
var AztecSettlementError = class extends Error {
  constructor(code) {
    super(
      {
        configuration_invalid: "Aztec settlement configuration is invalid.",
        route_unavailable: "This Aztec settlement route is not configured.",
        contract_check_failed: "The configured Aztec portal did not pass its on-chain checks.",
        invalid_claim: "Invalid Aztec withdrawal parameters.",
        proof_pending: "The Aztec epoch proof is not available on Ethereum at this checkpoint depth yet.",
        invalid_witness: "This withdrawal does not match the proven Aztec message root.",
        already_claimed: "This Aztec withdrawal has already been claimed. Check its Ethereum settlement.",
        simulation_failed: "The Ethereum claim could not be simulated. No transaction was sent."
      }[code]
    );
    this.code = code;
    this.name = "AztecSettlementError";
  }
};
var equal = (a, b) => a.toLowerCase() === b.toLowerCase();
async function verifySettlementRoute(route, client) {
  try {
    if (await client.getChainId() !== route.l1ChainId)
      throw new Error("chain");
    const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
    const portalRead = (functionName) => client.readContract({
      address: route.portal,
      abi: AZTEC_TOKEN_PORTAL_ABI,
      functionName,
      blockNumber
    });
    const checks2 = await Promise.all([
      client.getCode({ address: route.portal, blockNumber }),
      client.getCode({ address: route.outbox, blockNumber }),
      portalRead("underlying"),
      portalRead("l2Bridge"),
      portalRead("outbox"),
      portalRead("rollup"),
      portalRead("rollupVersion"),
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "VERSION",
        blockNumber
      }),
      client.readContract({
        address: route.outbox,
        abi: AZTEC_OUTBOX_ABI,
        functionName: "ROLLUP",
        blockNumber
      }),
      client.readContract({
        address: route.token,
        abi: erc20Abi3,
        functionName: "decimals",
        blockNumber
      }),
      portalRead("initializer")
    ]);
    const [
      portalCode,
      outboxCode,
      token,
      bridge,
      outbox,
      rollup,
      version,
      outboxVersion,
      outboxRollup,
      decimals,
      initializer
    ] = checks2;
    if (!portalCode || portalCode === "0x" || !outboxCode || outboxCode === "0x" || !equal(keccak2565(portalCode), route.portalCodeHash) || !equal(keccak2565(outboxCode), route.outboxCodeHash) || !equal(String(token), route.token) || !equal(String(bridge), route.l2Bridge) || !equal(String(outbox), route.outbox) || !equal(String(rollup), route.rollup) || !equal(String(outboxRollup), route.rollup) || version !== BigInt(route.rollupVersion) || outboxVersion !== BigInt(route.rollupVersion) || decimals !== route.tokenDecimals || initializer !== zeroAddress4) {
      throw new Error("pins");
    }
    return { blockNumber };
  } catch {
    throw new AztecSettlementError("contract_check_failed");
  }
}
function loadSettlementRoutes(env = process.env) {
  try {
    const file = env.AZTEC_SETTLEMENT_ROUTES_FILE;
    const inline = env.AZTEC_SETTLEMENT_ROUTES_JSON;
    if (file && inline) throw new Error("choose one manifest source");
    if (!file && !inline) return [];
    const raw = inline || readFileSync2(file, "utf8");
    if (Buffer.byteLength(raw) > 32768) throw new Error("manifest too large");
    const { routes } = aztecSettlementManifestSchema.parse(JSON.parse(raw));
    for (const route of routes) {
      const network2 = AZTEC_NETWORKS[route.network];
      const l1 = AZTEC_SETTLEMENT_NETWORKS[route.network];
      if (route.l1ChainId !== network2.l1ChainId || route.rollupVersion !== network2.rollupVersion || !equal(route.outbox, l1.outbox) || !equal(route.rollup, l1.rollup) || !equal(route.token, l1.usdc) || route.tokenDecimals !== 6) {
        throw new Error("network mismatch");
      }
    }
    return routes;
  } catch {
    throw new AztecSettlementError("configuration_invalid");
  }
}
function readerFor(network2, env) {
  const rpc = env[`AZTEC_SETTLEMENT_L1_RPC_${AZTEC_NETWORKS[network2].l1ChainId}`];
  if (!rpc) return null;
  try {
    const url = new URL(rpc);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return createPublicClient2({
      transport: http2(rpc, { timeout: 4e3, retryCount: 0 })
    });
  } catch {
    return null;
  }
}
async function getAztecSettlementReadiness(env = process.env) {
  let routes;
  let invalid = false;
  try {
    routes = loadSettlementRoutes(env);
  } catch {
    routes = [];
    invalid = true;
  }
  const networks = await Promise.all(
    Object.keys(AZTEC_NETWORKS).map(async (network2) => {
      const route = routes.find((candidate) => candidate.network === network2);
      if (invalid)
        return {
          network: network2,
          settlement: "unavailable",
          reason: "configuration_invalid"
        };
      if (!route)
        return {
          network: network2,
          settlement: "unconfigured",
          reason: "portal_not_configured"
        };
      const client = readerFor(network2, env);
      if (!client)
        return {
          network: network2,
          settlement: "unavailable",
          reason: "rpc_not_configured"
        };
      try {
        await verifySettlementRoute(route, client);
        return { network: network2, settlement: "verified", reason: null };
      } catch {
        return {
          network: network2,
          settlement: "unavailable",
          reason: "contract_check_failed"
        };
      }
    })
  );
  return { transfersEnabled: false, checkedAt: Date.now(), networks };
}
var readinessCache;
function getCachedAztecSettlementReadiness() {
  if (!readinessCache || Date.now() - readinessCache.at >= 15e3) {
    readinessCache = { at: Date.now(), pending: getAztecSettlementReadiness() };
  }
  return readinessCache.pending;
}

// server/aztec/router.ts
var aztecRouter = router({
  settlement: router({
    readiness: publicProcedure.query(() => getCachedAztecSettlementReadiness())
  })
});

// server/routers.ts
var appRouter = router({
  privacy: privacyRouter,
  aztec: aztecRouter
});

// server/_core/context.ts
async function createContext(opts) {
  return {
    req: opts.req,
    res: opts.res
  };
}

// server/_core/vite.ts
import express from "express";
import fs3 from "fs";
import { nanoid } from "nanoid";
import path3 from "path";
import { fileURLToPath as fileURLToPath3 } from "url";

// client/src/privacy/safetyCopy.ts
var DUPLICATE_NOTE_RISK = "Deposits with the same note precommitment share a nullifier. After one is spent, the others cannot be withdrawn or ragequit.";
var PUBLIC_VALIDATION_STATUS = "A deployed contract and readable pool state do not mean the public deposit-to-withdrawal flow has been validated.";

// shared/projectIdentity.ts
var PROJECT_REPOSITORY = "https://github.com/hylsia/privacy-pools";
var HYL_TOKEN = Object.freeze({
  symbol: "HYL",
  chainId: 4663,
  network: "Robinhood Chain",
  address: "0xaecf9909e55f5e98b84a9a737db0238b87393e1a",
  explorer: "https://robinhoodchain.blockscout.com/address/0xaecf9909e55f5e98b84a9a737db0238b87393e1a?tab=contract"
});

// client/src/docs/content.ts
var DOC_PROFILES = [
  "robinhood-mainnet",
  "ethereum-mainnet",
  "robinhood-testnet"
];
var DOCUMENTED_POOLS = DOC_PROFILES.flatMap((profile) => {
  const info = APPLICATION_PROFILES[profile];
  return POOL_ASSET_IDS.flatMap((assetId) => {
    if (!applicationProfileAvailable(profile, assetId)) return [];
    const deployment = applicationDeploymentsForAsset(assetId)[info.chainId];
    return [
      {
        profile,
        label: info.label,
        network: networkById(info.chainId),
        asset: POOL_ASSETS[assetId],
        deployment
      }
    ];
  });
});
var MAINNET_POOLS = DOCUMENTED_POOLS.filter(
  (pool) => !pool.network.chain.testnet
);
var CONTRACT_SOURCES = [
  ...new Map(
    MAINNET_POOLS.flatMap(
      (pool) => [
        {
          address: pool.deployment.pool,
          role: pool.asset.symbol + " privacy pool"
        },
        {
          address: pool.deployment.withdrawVerifier,
          role: "Withdrawal verifier"
        },
        {
          address: pool.deployment.commitmentVerifier,
          role: "Commitment verifier"
        },
        ...(pool.deployment.libraries ?? []).map((library) => ({
          address: library.address,
          role: library.name
        }))
      ].map(
        (contract) => [
          `${pool.network.chainId}:${contract.address.toLowerCase()}`,
          {
            ...contract,
            chainId: pool.network.chainId,
            network: pool.label,
            explorer: pool.network.chainId === 1 ? "https://eth.blockscout.com" : pool.network.explorer.url
          }
        ]
      )
    )
  ).values()
];
var TESTNET_POOL = DOCUMENTED_POOLS.find(
  (pool) => pool.profile === "robinhood-testnet"
);
var text = (value) => ({ kind: "text", text: value });
var note = (title, value, warning = false) => ({
  kind: "callout",
  tone: warning ? "warning" : "note",
  title,
  text: value
});
var DOCS_REVIEW_DATE = "29 November 2026";
var TESTNET_REVIEW_DATE = "19 November 2026";
var DOC_PAGES = [
  {
    slug: "introduction",
    group: "Start here",
    title: "Welcome to Hylsia",
    readTime: 4,
    description: "A shared pool. A private connection. A clear account of what you can trust.",
    sections: [
      {
        id: "what-is-hylsia",
        title: "Privacy, with the details in the open",
        blocks: [
          text(
            "Hylsia lets you deposit an asset into a shared privacy pool and later withdraw to a recipient using a proof made on your device. The proof shows that you own an eligible, unspent note without identifying its original deposit. The app supports native ETH on Ethereum and Robinhood Chain mainnet, USDG on both mainnets, USDC on Ethereum, and a separate native ETH pool on Robinhood Chain Testnet."
          ),
          text(
            "The transactions themselves are public. Hylsia aims to make the connection between a deposit and a private withdrawal harder to determine. Amounts, timing, access metadata and a quiet pool can still reveal that connection."
          ),
          { kind: "flow" }
        ]
      },
      {
        id: "read-before-using",
        title: "Start with the current status",
        blocks: [
          note(
            "Ethereum USDC beta",
            "The public application defaults to Ethereum USDC unless a URL or explicit asset build configuration selects another profile. New deposits are enabled for the exact Ethereum USDC and Robinhood Chain USDG beta pools. Other public pools are in maintenance for new deposits; legacy v1 deposits are disabled because of H-01. Select the original network and asset to restore existing notes or use withdrawals and public exit under their normal conditions. These app restrictions do not change deployed contracts.",
            true
          ),
          note(
            "Experimental pools \xB7 understand the trust model",
            "Mainnet pools use owner-authorized, single-operator v2 trusted setups and have not been independently audited. The legacy testnet v1 pool still has the H-01 deposit-reuse issue. A deployed contract and passing local tests do not establish a completed public wallet journey or continuously available services. Read Security & status before using a pool.",
            true
          ),
          {
            kind: "cards",
            items: [
              {
                title: "Read the manifesto",
                text: "The principles behind the pool, and the limits we choose to make visible.",
                href: "/docs/manifesto",
                icon: "book"
              },
              {
                title: "Understand the safety limits",
                text: "The mainnet trust model, the legacy testnet issue, and the limits of local verification.",
                href: "/docs/security",
                icon: "shield"
              },
              {
                title: "Learn the deposit flow",
                text: "A vault, a verified backup, and the wait for root inclusion.",
                href: "/docs/deposit",
                icon: "pool"
              },
              {
                title: "Explore Funds Origin",
                text: "A withdrawal receipt, its privacy boundaries, and a wallet-free educational example.",
                href: "/docs/funds-origin",
                icon: "shield"
              },
              {
                title: "Protect your recovery",
                text: "What your backup restores and how to find a change note.",
                href: "/docs/recovery",
                icon: "key"
              }
            ]
          }
        ]
      },
      {
        id: "problems-hylsia-addresses",
        title: "Problems Hylsia addresses",
        blocks: [
          text(
            "A public ledger lets anyone verify a payment. It also lets observers connect addresses, follow payment trails and infer financial relationships. Hylsia explores how to preserve verification while revealing less about which deposit funded a withdrawal."
          ),
          {
            kind: "list",
            items: [
              {
                title: "Direct transfers expose payment relationships",
                text: "An ordinary token or ETH transfer directly connects the sending and receiving addresses. Hylsia routes deposits through a shared pool and verifies withdrawals with a zero-knowledge proof that does not identify the deposit being spent."
              },
              {
                title: "Gas funding can reconnect separate wallets",
                text: "Funding a fresh address from an existing wallet creates a public connection. A Hylsia relayer can submit the withdrawal and pay gas for a quoted fee, so the recipient does not need a separate gas-funding transfer. Paying your own gas makes the gas payer visible."
              },
              {
                title: "Private withdrawals still need verifiable rules",
                text: "The pool must verify ownership, prevent double spending and check eligibility without receiving the user's note secrets. Hylsia generates proofs on the user's device and checks membership in a published association set. Its screening policy is managed by the operator; inclusion is not a certification of funds or legal clearance."
              },
              {
                title: "Browser data loss can put private notes out of reach",
                text: "Reconnecting a wallet does not restore note secrets. Hylsia provides an encrypted seed backup and requires backup verification before depositing. With the backup and its password, the owner can reconstruct notes and change from public chain data; the backup does not preserve the complete local activity log."
              }
            ]
          },
          text(
            "The privacy benefit depends on the pool's use. Deposit and withdrawal amounts, addresses and timestamps remain public. A pool with only one deposit offers little cover, and distinctive amounts or close timing can still suggest a connection."
          )
        ]
      },
      {
        id: "one-chain-one-asset",
        title: "Choose a network and asset. Stay in that pool.",
        blocks: [
          {
            kind: "table",
            headings: ["The current scope", "What it means"],
            rows: [
              [
                "Native ETH",
                "Native ETH pools on Ethereum and Robinhood Chain mainnet, with a separate testnet v1 pool."
              ],
              [
                "USDG and USDC",
                "USDG pools on Ethereum and Robinhood Chain mainnet; USDC on Ethereum. Token pools are separate from native ETH pools."
              ],
              [
                "Robinhood Chain Testnet",
                "Chain ID 46630. Testnet ETH only; its legacy v1 notes and backup format are separate from mainnet v2."
              ],
              [
                "Private and partial withdrawals",
                "Withdraw a full note or keep the remainder as a change note."
              ],
              [
                "Recovery and public exit",
                "Restore notes from a seed backup, or publicly exit an unspent note with its proof and original depositor wallet."
              ]
            ]
          },
          text(
            "Use the network and asset menus above the dashboard to choose a pool. Switching locks the open vault and reloads the application profile; it does not bridge or swap funds. Each network and asset has its own pool and anonymity set. Shielded transfers, payment links and bridging are outside the current application."
          )
        ]
      }
    ]
  },
  {
    slug: "manifesto",
    group: "Start here",
    title: "The Hylsia manifesto",
    readTime: 3,
    description: "Privacy should be understandable, recoverable, and honest about its limits.",
    sections: [
      {
        id: "a-private-connection",
        title: "A public ledger should leave room for privacy",
        blocks: [
          {
            kind: "quote",
            text: "You should be able to prove that a withdrawal is valid without publishing which deposit it came from.",
            caption: "The principle behind Hylsia"
          },
          text(
            "A transparent ledger makes it possible to verify transactions together. It also makes financial relationships unusually easy to trace. Hylsia explores a narrower disclosure: prove ownership, value conservation and membership in an association set, while keeping the deposit-to-withdrawal connection out of the proof."
          )
        ]
      },
      {
        id: "our-principles",
        title: "The principles we build around",
        blocks: [
          {
            kind: "list",
            items: [
              {
                title: "Keep secrets with their owner",
                text: "Create proofs on the device. Keep the seed, note secrets and witness out of service requests. Encrypt the vault, activity log and reservations at rest."
              },
              {
                title: "Make trust visible",
                text: "Explain who controls screening and publishing, what a relayer can observe, and how metadata can support inference. A proof does not make the surrounding system invisible."
              },
              {
                title: "Keep an independent exit",
                text: "The public exit does not require ASP approval or a relayer. It still requires an unspent note, its proof, the original depositor wallet and gas. Known implementation issues must be disclosed when they break these assumptions."
              },
              {
                title: "Treat recovery as part of ownership",
                text: "A verified backup should let the owner reconstruct notes and change from public chain data. Wallet access alone is not a backup for note secrets."
              },
              {
                title: "Earn claims with evidence",
                text: "A deployed contract is not a completed user journey. Local tests are not an audit. A privacy estimate is not a guarantee or a count of independent people."
              }
            ]
          }
        ]
      },
      {
        id: "an-experiment-with-boundaries",
        title: "An experiment with boundaries",
        blocks: [
          text(
            "Hylsia has experimental mainnet v2 deployments as well as the legacy testnet v1 pool. The mainnet setup has one operator, no independent audit, and remaining public validation work. Legacy testnet v1 remains affected by H-01; mainnet v2 uses different note derivation and spend rules. Each of these limits matters when choosing whether and how to use a pool."
          ),
          text(
            "Screening v1 is an operator-managed policy and exclusion list. It is not a certification of funds, universal detection system or legal clearance. We document both its intended behavior and the old-root window that limits removal at the contract level."
          ),
          note(
            "A principle is not a security guarantee",
            "These are design commitments. Read Security & status for the implementation, trusted setup and known limits of the selected protocol. Mainnet uses real assets; testnet ETH has no mainnet value. A polished interface is not evidence of an independent security review."
          )
        ]
      }
    ]
  },
  {
    slug: "deposit",
    group: "Using the pool",
    title: "Make a deposit",
    readTime: 4,
    description: "Create a vault, verify its backup, and understand when a deposit can leave privately.",
    sections: [
      {
        id: "before-you-begin",
        title: "Before you begin",
        blocks: [
          note(
            "Check the network, asset, and protocol",
            "The beta accepts new deposits in the exact Ethereum USDC and Robinhood Chain USDG pools. Other public pools are in maintenance; v1 deposits are disabled in this app because of H-01. Existing notes and exits remain accessible under their normal conditions. Mainnet uses real tokens and has not been independently audited. Mainnet v2 uses random recovery nonces and label-bound nullifiers; this design difference is not an audit.",
            true
          ),
          text(
            "For a new beta deposit, select USDC on Ethereum before opening your vault. You need USDC and ETH for gas on Ethereum, plus a supported EVM wallet such as MetaMask or Rabby. For existing notes, select their original network and asset. Selecting a different application profile and switching your wallet network are separate actions; wallet changes require your approval."
          )
        ]
      },
      {
        id: "deposit-steps",
        title: "The deposit flow",
        blocks: [
          {
            kind: "cards",
            items: [
              {
                title: "Open My vault",
                text: "The website's Deposit and Withdraw tabs, followed by Notes, Activity and Backup & recovery in the same column.",
                href: "/pools/vault",
                icon: "key"
              }
            ]
          },
          {
            kind: "steps",
            items: [
              {
                title: "Create or unlock your vault",
                text: "Open My vault, choose Create vault or Unlock, and use a vault password separate from your wallet password. The vault stores an encrypted seed that derives your note secrets."
              },
              {
                title: "Export and verify the backup",
                text: "In the Deposit tab, choose Export backup and re-import the file to verify it before depositing. Backup & recovery (Backup on compact screens) holds the recovery controls. Your wallet cannot recreate a lost seed."
              },
              {
                title: "Choose an amount and the correct network",
                text: "Select Ethereum/USDC or Robinhood Chain/USDG. Enter a positive amount up to 100 of the selected token with up to 6 decimals, subject to the contract minimum, wallet balance and remaining beta capacity. 50 and 100 are quick choices. Each pool has its own 1,000-token soft balance cap; direct transactions and concurrent deposits can exceed it. Suggested amounts do not guarantee privacy. Switching profiles does not move your funds."
              },
              {
                title: "Confirm in your wallet",
                text: "The app requests a finite token allowance for USDC equal to the entered amount if the existing allowance is insufficient, then requests the deposit. Token approval alone does not deposit funds. Both transactions use ETH for gas on Ethereum. Keep the tab available and check receipts if a response is interrupted."
              },
              {
                title: "Wait for eligibility and inclusion",
                text: "A confirmed deposit becomes eligible after the policy delay. Private withdrawal becomes available only after a published root includes its deposit label and the app verifies that root."
              }
            ]
          }
        ]
      },
      {
        id: "eligibility-is-not-inclusion",
        title: "Eligibility comes before root inclusion",
        blocks: [
          text(
            "The registered Ethereum and Robinhood pools use a one-hour inclusion delay from the deposit block time. Ethereum requires 12 confirmations; Robinhood mainnet and testnet require 1. The current policy page shows the configured values. Eligibility is followed by a wait for a published root that actually includes the deposit."
          ),
          text(
            "The Deposit form distinguishes pool deposit availability, screening eligibility, ASP publication mode and relayer availability. Mainnet may require manual approval from the authorized ASP wallet. An automatic worker only operates after the operator activates and funds it; a schedule or heartbeat does not prove root inclusion. After the minimum delay and confirmations, private withdrawal still waits for inclusion in a confirmed root verified by your device. No fixed publication deadline is promised. Without a relayer, self-paid withdrawal still needs ETH, a spendable note and valid root inclusion."
          )
        ]
      },
      {
        id: "interrupted-deposits",
        title: "If the wallet or tab is interrupted",
        blocks: [
          text(
            "A missing wallet response does not prove that a transaction was never sent. Do not immediately repeat the deposit from another profile. Inspect the wallet's pending transactions and receipts, then sync the original vault."
          ),
          text(
            "Use HTTPS or a secure localhost context and allow the app to persist its encrypted vault data. Legacy testnet v1 uses coordinated index reservations and may pause deposits while unresolved requests catch up. Mainnet v2 uses random public recovery nonces and reconstructs notes from complete, verified public history. On either protocol, reconcile an unknown transaction before submitting another attempt."
          )
        ]
      }
    ]
  },
  {
    slug: "withdraw",
    group: "Using the pool",
    title: "Withdraw privately",
    readTime: 4,
    description: "Spend an included note, choose how to pay gas, and keep track of the change.",
    sections: [
      {
        id: "what-the-proof-does",
        title: "What the proof does",
        blocks: [
          text(
            "A private withdrawal proves knowledge of an unspent note in the state tree and membership of the same original deposit label in the association set. The app builds the proof locally. Recipient, relayer, fee, deadline and pool scope are bound to the request."
          ),
          text(
            "Use a fresh receiving address. Reusing a depositing address, a connected wallet or a visible gas payer can link the withdrawal even when the proof itself does not identify the deposit."
          )
        ]
      },
      {
        id: "withdrawal-steps",
        title: "The withdrawal flow",
        blocks: [
          {
            kind: "steps",
            items: [
              {
                title: "Select an unspent, included note",
                text: "Open My vault and choose Withdraw, then select an unspent note. The app checks the newest published root and holds back notes that are waiting, excluded or announced for removal."
              },
              {
                title: "Review amount, recipient and the privacy estimate",
                text: "The amount is the total leaving the pool in the selected asset, including any relayer fee. A USDG or USDC withdrawal and its fee are token amounts; gas is paid separately in ETH. The Strong label is an estimate from the app's model, not a guarantee."
              },
              {
                title: "Choose the relayer or pay your own gas",
                text: "Mainnet defaults to Pay your own gas (from my wallet); Via relayer is optional when a compatible service is available. Testnet labels its relayer route recommended. Select a relayer in Connection settings, not in the network menu. The choice stays fixed for the operation. Self-paid gas has no relayer fee but exposes the submitting wallet and requires ETH on that chain, including for token withdrawals."
              },
              {
                title: "Generate the proof on this device",
                text: "Proving runs in a dedicated worker on this device. Public proving files may be reused from a persistent cache, with their size and hash checked against the selected release's manifest before use. If storage is unavailable, the app downloads and verifies the files. If a quote expires while proving, review a fresh quote and try again; the app does not silently raise your fee."
              },
              {
                title: "Check the receipt and resync",
                text: "Verify the recipient payout, spent status and remaining note balance. A timeout is an unknown outcome until the chain confirms what happened."
              }
            ]
          }
        ]
      },
      {
        id: "partial-withdrawals",
        title: "Partial withdrawals and change",
        blocks: [
          {
            kind: "table",
            headings: ["Example", "Value"],
            rows: [
              ["Input note", "1.000 ETH"],
              ["Amount withdrawn from the pool", "0.400 ETH"],
              ["Illustrative relayer fee", "0.002 ETH (0.5% of the amount)"],
              ["Recipient receives", "0.398 ETH"],
              ["Change note remains", "0.600 ETH"]
            ]
          },
          text(
            "The 0.5% fee above is illustrative, not a promise about the selected relayer. The website calculates the current fee as the greater of its percentage fee and minimum fee, and refuses an increase beyond the amount you approved."
          ),
          text(
            "The same accounting applies to USDG and USDC in their token units. A self-paid withdrawal has no relayer fee; the submitting wallet separately pays ETH gas. A stablecoin note is never converted to ETH by withdrawing it."
          ),
          text(
            "The old note is spent. The remaining value becomes a new commitment with fresh derived secrets and the same original deposit label. Its screening status and original depositor rights follow that label. Your seed backup can reconstruct the change note from the chain."
          )
        ]
      },
      {
        id: "pending-or-refused",
        title: "Pending, expired or refused",
        blocks: [
          text(
            "If a root leaves the accepted history while a proof is being prepared, make a new proof against a current verified root. Do not assume the proof you already made is still usable."
          ),
          note(
            "Do not resend blindly",
            "A relayer response can be lost after broadcast. Check the receipt, note nullifier and chain events first. The relayer serializes sends and remembers duplicate submissions within one process, but that memory is not a durable restart journal."
          )
        ]
      }
    ]
  },
  {
    slug: "funds-origin",
    group: "Using the pool",
    title: "Funds Origin",
    readTime: 5,
    description: "Explain an Ethereum USDC private withdrawal without exporting the selected deposit or note secrets.",
    sections: [
      {
        id: "what-it-proves",
        title: "A receipt for a private withdrawal",
        blocks: [
          text(
            "A real Level-1 certificate checks a historical Hylsia Ethereum USDC private withdrawal, its association-set acceptance and a recipient EOA signature bound to a fresh verifier challenge. It supports direct pool withdrawals, including partial and change-note withdrawals. Ragequit is not eligible."
          ),
          note(
            "Understand the boundary",
            "Recipient, amount, fee and transaction time remain public. The selected deposit, seed, note secrets and change path are not exported. Timing, distinctive amounts and small association sets can still suggest the deposit connection. ASP acceptance is a historical screening record, not a guarantee of clean or legal funds, proof of salary, or evidence of external income.",
            true
          ),
          {
            kind: "cards",
            items: [
              {
                title: "Try the educational example",
                text: "No wallet, signature or chain reads. The fictional receipt cannot pass as a real certificate.",
                href: "/funds-origin#demo",
                icon: "book"
              }
            ]
          }
        ]
      },
      {
        id: "challenge-share-verify",
        title: "Create a challenge, share it, verify the certificate",
        blocks: [
          {
            kind: "steps",
            items: [
              {
                title: "1. Create and retain a challenge",
                text: "Open Funds Origin as the verifier, enter an agreed verifier identity, and create a random challenge valid for 15 minutes. Keep an independent copy. Do not derive the expected challenge from the returned certificate."
              },
              {
                title: "2. Share directly with the recipient",
                text: "Send the challenge over an authenticated channel. The recipient opens My vault, selects a confirmed Ethereum USDC private withdrawal, reads its chain evidence, imports your challenge and explicitly signs the off-chain EIP-712 attestation with the recipient wallet. No token approval or transaction is requested."
              },
              {
                title: "3. Verify the returned JSON",
                text: "Retain your challenge, import the recipient-signed certificate, select an independent archival Ethereum RPC in advanced settings, acknowledge the RPC notice and verify. Historical chain checks, signature, challenge matching and expiry must pass. A PDF alone is not proof."
              }
            ]
          },
          {
            kind: "cards",
            items: [
              {
                title: "Open the real verifier",
                text: "Create a challenge or verify a genuine certificate locally.",
                href: "/pools/funds-origin",
                icon: "shield"
              }
            ]
          }
        ]
      },
      {
        id: "verification-privacy",
        title: "Local verification and its limits",
        blocks: [
          text(
            "The verifier works without connecting a wallet or opening a vault. Certificate JSON, challenge and signature stay on the device. Explicit public chain lookups go to the chosen RPC, which can observe transaction hashes, IP address and timing; an honest archival RPC is a trust assumption. Advanced RPC controls remain available."
          ),
          text(
            "Single-use acceptance is recorded on the verifier device and coordinated across its tabs. Other devices require a shared verifier ledger. Clearing storage removes local replay protection. Missing historical data produces an incomplete result; an expired challenge needs a new recipient attestation."
          )
        ]
      }
    ]
  },
  {
    slug: "recovery",
    group: "Using the pool",
    title: "Backup & recovery",
    readTime: 4,
    description: "Your seed restores the notes. Your wallet and your local activity history are separate things.",
    sections: [
      {
        id: "what-you-are-backing-up",
        title: "What the backup contains",
        blocks: [
          text(
            "The backup file contains an encrypted 32-byte seed. With the vault password, that seed derives the note secrets used by the vault. It does not contain your wallet private key."
          ),
          {
            kind: "table",
            headings: [
              "Recovered from the backup and chain",
              "Not automatically included"
            ],
            rows: [
              [
                "Notes derived from the seed",
                "The original depositing wallet's keys"
              ],
              [
                "Spent status and recoverable balance",
                "The complete local activity log"
              ],
              [
                "Change notes after partial withdrawals",
                "A wallet request whose chain outcome is still unknown"
              ]
            ]
          },
          note(
            "Both the file and its password matter",
            "Wallet access does not replace the vault seed. Keep the verified backup and its password accessible to you, without placing decrypted secrets in screenshots, browser logs or support requests.",
            true
          )
        ]
      },
      {
        id: "restore-a-vault",
        title: "Restore on another profile",
        blocks: [
          {
            kind: "steps",
            items: [
              {
                title: "Settle outstanding wallet requests first",
                text: "Check pending deposits and transaction receipts in the original profile. A closed tab or timeout does not cancel an already submitted transaction."
              },
              {
                title: "Import the verified backup",
                text: "Open My vault in a fresh profile, use Restore from a backup, select the file and enter its vault password, then choose Restore. On a device with an existing locked vault the form says Restore a different backup and replaces that vault. For legacy testnet v1, avoid concurrent same-backup deposits."
              },
              {
                title: "Allow a complete chain sync",
                text: "The app reconstructs deposits, spends and change notes. When a supported checkpoint is used, it is verified against the chain; otherwise the app reads full history. V2 recovery uses public recovery nonces and complete validated events."
              },
              {
                title: "Check the recovered value",
                text: "After a partial withdrawal, the original note should be spent and a change note should hold the remainder. Compare the balance and transactions before taking another action."
              }
            ]
          }
        ]
      },
      {
        id: "protocol-and-pool-recovery",
        title: "Restore the matching protocol and pool",
        blocks: [
          text(
            "Choose the original network and asset before restoring. Legacy testnet v1, native ETH v2, and ERC-20 v2 use different key-derivation domains and authenticated backup formats. A backup from one protocol cannot be relabelled as another; importing it never bridges or swaps funds."
          ),
          text(
            "Within a matching protocol, recovery scans the selected pool's verified public history. Notes stay bound to their pool, chain and asset even when a seed can derive notes in more than one compatible pool. Switching the application profile locks the current session; keep the correct backup and password for every vault you create."
          )
        ]
      },
      {
        id: "lock-and-forget",
        title: "Lock, Forget and local history",
        blocks: [
          text(
            "Lock removes the unlocked vault's keys and decrypted activity from the app's active session. If an operation is running, the app defers the lock until its required final writes finish. Forget removes this device's vault, activity log and reservations; it does not cancel a wallet transaction or erase chain history."
          ),
          text(
            "Activity and reservations are encrypted at rest with a key derived from the seed. That does not protect them from someone using an already unlocked vault. An unreadable activity envelope is handled separately rather than converted into plaintext; another vault's unreadable reservations are not overwritten."
          )
        ]
      }
    ]
  },
  {
    slug: "ragequit",
    group: "Using the pool",
    title: "Ragequit: the public exit",
    readTime: 3,
    description: "An exit independent of screening approval, with an explicit privacy tradeoff.",
    sections: [
      {
        id: "requirements",
        title: "What you need",
        blocks: [
          text(
            "Ragequit returns an unspent note's value to the original depositor address without an association-set proof or relayer. It remains available after windDown, which stops new deposits. A stopped publisher or an excluded label does not, by itself, block this path."
          ),
          note(
            "Token payout can still fail",
            "For USDG and USDC, issuer freezes, paused transfers or incompatible upgrades can block the payout, including ragequit. An exit independent of ASP approval is not independent of the token's transfer rules.",
            true
          ),
          {
            kind: "list",
            items: [
              {
                title: "An unspent note and matching proof",
                text: "You need the note secrets recovered from the vault seed. A note already consumed by a full or partial withdrawal cannot be exited again."
              },
              {
                title: "The original depositor wallet",
                text: "The caller must control the wallet that deposited under the note's original label. A new receiving wallet cannot claim that right."
              },
              {
                title: "ETH on the note's network for gas",
                text: "The depositor pays gas in ETH on the original chain. Use testnet ETH only for a testnet note. A token pool returns its selected token; it still requires ETH for gas. A relayer is not used for this path."
              }
            ]
          }
        ]
      },
      {
        id: "exit-the-change",
        title: "After a partial withdrawal, exit the change",
        blocks: [
          text(
            "Open My vault, select the Notes tab, and choose Ragequit on the unspent note. Review the Exit without the association set dialog before confirming. My notes is the portfolio/history view; the exit action is in the vault Notes tab."
          ),
          text(
            "If you withdrew part of a deposit, its original note is already spent. Recover and select the unspent change note to exit the remaining value. If you withdrew the full value, there is no remaining balance to ragequit."
          ),
          note(
            "Public exit reveals the connection",
            "Ragequit exposes the note's original deposit label. When the note is change from a partial withdrawal, this disclosure can connect that earlier private withdrawal with its original deposit.",
            true
          )
        ]
      },
      {
        id: "known-exception",
        title: "Legacy testnet v1: the reuse exception",
        blocks: [
          text(
            `In legacy testnet v1, ${DUPLICATE_NOTE_RISK} A valid ownership proof cannot bypass that spent-nullifier check. Mainnet v2 binds spend nullifiers to deposit labels, so the v1 shared-nullifier failure is not its spend rule. This distinction does not remove the setup, issuer, or operational risks of v2.`
          )
        ]
      }
    ]
  },
  {
    slug: "screening",
    group: "Understanding privacy",
    title: "Screening & root inclusion",
    readTime: 4,
    description: "Eligibility, inclusion and exclusion are different states. The contract's history matters too.",
    sections: [
      {
        id: "policy-v1",
        title: "An operator-managed association set",
        blocks: [
          text(
            "The association set is the list of deposit labels accepted for private withdrawals. The current screening policy uses public chain data, a waiting period and the operator's exclusion list. This policy is distinct from whether the pool uses protocol v1 or v2. It does not certify a deposit or guarantee that unwanted activity will be detected."
          ),
          text(
            "The publisher posts the set's root with a public recipe. The app reconstructs and checks that recipe using public events. Private-flow requests do not explicitly identify the note being screened, but visitor metadata, exclusions and retry behavior can still support inference."
          ),
          text(
            "On mainnet, the designated ASP publisher connects its own wallet and uses ASP publisher \u2192 Publish eligibility root in My vault. The app checks the proposed set and simulates the operation before requesting a signature. The depositor does not gain publisher rights by connecting a wallet, and an elapsed delay cannot publish a root by itself."
          )
        ]
      },
      {
        id: "the-inclusion-timeline",
        title: "The inclusion timeline",
        blocks: [
          {
            kind: "steps",
            items: [
              {
                title: "Confirmed deposit",
                text: "The deposit is visible on-chain, with its block time and label."
              },
              {
                title: "Eligible after the delay",
                text: "The registered pools use a one-hour delay from block time, with 12 confirmations on Ethereum and 1 on Robinhood mainnet or testnet. Check the live policy for configured values. An excluded deposit is not admitted merely because time passed."
              },
              {
                title: "Included in a published root",
                text: "The publisher must post a root containing the deposit. Mainnet uses wallet-approved publication by the ASP publisher, without a promised periodic schedule. A configured testnet periodic publisher can provide an estimate, but never a withdrawal deadline guarantee."
              },
              {
                title: "Verified by the app",
                text: "The app checks the root and note membership before starting private withdrawal. Eligibility alone is not enough."
              }
            ]
          }
        ]
      },
      {
        id: "three-removal-states",
        title: "Three different meanings of removal",
        blocks: [
          {
            kind: "table",
            headings: ["State", "What it establishes"],
            rows: [
              [
                "Removed from the newest root",
                "The newest association set does not contain the deposit label."
              ],
              [
                "Refused by the app or relayer",
                "Hylsia's app holds the note back; its relayer refuses older offending roots. Announced removal can hold the app even before the new root is mined."
              ],
              [
                "Evicted from every accepted root",
                "The contract no longer accepts any old root that still contains the label."
              ]
            ]
          },
          text(
            "The contract accepts its last 16 ASP roots. After a removal root, the most recent old root containing that label can remain accepted through 14 additional posts and is evicted after the 15th. Duplicate root copies occupy history slots too. Natural turnover can be slow or absent in a quiet pool."
          ),
          note(
            "Eviction is an operator action",
            "A manual eviction burst exists, but it is opt-in. Heartbeats and automatic bursts are not enabled. Removing a label from the latest root is not a claim that every old proof is already rejected by the contract."
          ),
          {
            kind: "cards",
            items: [
              {
                title: "Read the screening policy",
                text: "Open the app's policy page and its current public screening information.",
                href: "/pools/screening",
                icon: "book"
              }
            ]
          }
        ]
      }
    ]
  },
  {
    slug: "privacy",
    group: "Understanding privacy",
    title: "Privacy & trust",
    readTime: 4,
    description: "What is hidden by the proof, what stays public, and which parties you rely on.",
    sections: [
      {
        id: "visible-and-private",
        title: "What an observer can see",
        blocks: [
          {
            kind: "table",
            headings: ["Information", "Visibility"],
            rows: [
              ["Deposit address, amount and time", "Public on the chain."],
              [
                "Withdrawal recipient, amount and relayer fee",
                "Public on the chain."
              ],
              [
                "The original note spent by a private withdrawal",
                "Not explicitly identified by the proof. Correlation and inference remain possible."
              ],
              [
                "Seed, note secrets and witness",
                "Used locally for proof generation; not sent explicitly to services by the app."
              ],
              [
                "A ragequit's original deposit label",
                "Public; can also connect earlier partial withdrawals."
              ],
              [
                "IP, RPC access and retry behavior",
                "Visible to the services involved; can narrow the plausible set."
              ]
            ]
          }
        ]
      },
      {
        id: "estimates-not-guarantees",
        title: "A model, not a guarantee",
        blocks: [
          text(
            "The app's privacy check combines public amounts, timing and plausible deposits. Labels such as Strong describe that model's estimate. A count of deposits is not a count of independent people: several deposits can belong to one participant."
          ),
          text(
            "A fresh address does not undo a distinctive amount or immediate withdrawal. Paying your own gas exposes the gas payer. Exclusions, targeted status answers, off-chain data and a user's response to them can also reduce privacy."
          )
        ]
      },
      {
        id: "trust-boundaries",
        title: "The trust boundaries",
        blocks: [
          {
            kind: "list",
            items: [
              {
                title: "Owner and publisher",
                text: "The owner controls administrative parameters and can stop new deposits. The publisher controls association roots. Neither role is designed to redirect a proof-authorized payout. Screening still affects private-path access."
              },
              {
                title: "Relayer",
                text: "It sees the submitted proof and public withdrawal parameters, along with request metadata. It can delay or refuse a request; payout terms are bound to the proof."
              },
              {
                title: "RPC and website",
                text: "The RPC supplies public events and chain state. The website serves the application and proving files. Manifest integrity checks do not replace trusting the application code you load."
              },
              {
                title: "Trusted setup",
                text: "Mainnet v2 uses final keys from a single operator under exact owner-authorized release packages. It is not an independently contributed ceremony or an independent audit. Legacy testnet v1 retains its frozen development setup. Artifact integrity confirms a package's identity, not its security."
              },
              {
                title: "Stablecoin issuer",
                text: "A USDG or USDC issuer may freeze addresses, pause transfers or upgrade its token. These controls are outside the pool and can prevent both private payouts and public exits. The pool rejects transfers that do not move the exact intended amount."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    slug: "security",
    group: "Project",
    title: "Security & status",
    readTime: 5,
    description: "The deployed protocols, their trust assumptions, and the difference between verification and a public user journey.",
    sections: [
      {
        id: "release-status",
        title: "Mainnet v2 and legacy testnet v1",
        blocks: [
          note(
            "Mainnet is experimental and not independently audited",
            "Native ETH and stablecoin mainnet pools use exact owner-authorized v2 release packages with a single-operator trusted setup. This is a deployment and application-activation decision, not an independent audit or an independently contributed ceremony.",
            true
          ),
          {
            kind: "table",
            headings: ["Protocol", "Status and limits"],
            rows: [
              [
                "Native ETH v2",
                "Deployed on Ethereum and Robinhood Chain mainnet. Final keys from one operator; wallet-approved ASP publication; self-paid withdrawals by default."
              ],
              [
                "ERC-20 v2",
                "USDG on both mainnets and USDC on Ethereum. Same single-operator setup model, with additional token issuer and transfer risks."
              ],
              [
                "Legacy testnet v1",
                "Robinhood Chain Testnet, using its frozen development setup. The H-01 shared-nullifier issue remains open for this protocol."
              ]
            ]
          },
          note(
            "H-01 applies to legacy testnet v1",
            `Two v1 deposits that reuse a note precommitment can share a spend nullifier. ${DUPLICATE_NOTE_RISK} This was reproduced with real proofs. Use one depositing profile per backup and close old-build tabs for controlled v1 testing; that mitigation does not fix the protocol.`,
            true
          ),
          text(
            "Mainnet v2 uses random public recovery nonces and binds each spend nullifier to its deposit label. Reusing secrets across distinct labels therefore does not invoke the v1 shared-nullifier rule. Reusing a nonce or precommitment can still link deposits publicly, and the v2 design still needs independent review."
          )
        ]
      },
      {
        id: "what-live-means",
        title: "What live pool data establishes",
        blocks: [
          text(
            `The dashboard's Live indicator describes refreshed public figures. ${PUBLIC_VALIDATION_STATUS} It does not establish service funding, timely root publication, an independent audit, or a completed public release.`
          ),
          text(
            "Check the selected pool's state and current screening policy. A readable contract can still have an unavailable relayer or a pending wallet-publication action. Private withdrawal needs a usable published root containing your deposit; a deployment receipt alone cannot supply it."
          )
        ]
      },
      {
        id: "verified-locally",
        title: "What the recorded evidence covers",
        blocks: [
          text(
            `These guides were aligned with the application and committed deployment records on ${DOCS_REVIEW_DATE}. The legacy testnet security-review baseline remains dated ${TESTNET_REVIEW_DATE}. Evidence from different protocols and dates must not be presented as one audit or a live service check.`
          ),
          {
            kind: "table",
            headings: ["Recorded evidence", "What it supports"],
            rows: [
              [
                "Testnet v1 review, 19 November",
                "516 application tests, 40 contract regressions and a two-network local Anvil flow were recorded. That same review reproduced H-01; passing tests did not close it."
              ],
              [
                "Native ETH v2 acceptance",
                "Local real-proof checks cover deposits, partial and full spends, label-bound nullifiers, recovery and public exits. The final packages and deployed contracts have separate recorded identities."
              ],
              [
                "Stablecoin v2 acceptance, 23 November",
                "Token accounting, final-key proofs, malformed public inputs, authenticated recovery and local issuer-token fork tests were recorded. Fork tests do not broadcast mainnet user transactions."
              ],
              [
                "Artifact and runtime checks",
                "Release records bind pool, chain, token, verifiers and manifest hashes. Matching a package establishes identity and consistency, not an independent security assessment."
              ]
            ]
          }
        ]
      },
      {
        id: "not-yet-validated",
        title: "What still needs separate evidence",
        blocks: [
          {
            kind: "list",
            items: [
              {
                title: "Independent security and setup review",
                text: "The mainnet setup has one operator. Local proof and contract tests do not establish independent ceremony participation or an independent audit."
              },
              {
                title: "Public wallet and recovery journeys",
                text: "A deployment receipt is not evidence of a completed public deposit, inclusion, withdrawal and recovery journey. Check actual receipts and balances on the selected network; do not infer these outcomes from local Anvil tests."
              },
              {
                title: "Hosted app and operator availability",
                text: "The deployed website must serve a matching client, server and proving package. Root publication, relayer availability and RPC history remain operational requirements; a local build does not verify a live host."
              },
              {
                title: "Browser and mobile behavior",
                text: "Proof performance, wallet interruptions, encrypted storage and RPC failures require validation on targeted devices. A refreshed UI does not establish that validation."
              }
            ]
          }
        ]
      },
      {
        id: "known-design-limits",
        title: "Limits that remain relevant",
        blocks: [
          text(
            "The state tree has finite capacity, and withdrawals insert change commitments, including a zero-valued change for a full spend. At capacity, new inserts and private withdrawals can stop. The public exit does not require a new leaf, but still needs an unspent note, a valid proof, the original depositor wallet and a successful payout."
          ),
          text(
            "The contract accepts a history of 16 ASP roots. Removing a label from the newest root does not immediately invalidate every older root containing it. A relayer can delay or refuse service, and its single-process submission queue is not a durable transaction journal across restarts."
          ),
          note(
            "Stablecoin issuer controls also apply to exits",
            "USDG and USDC issuers can exercise token controls such as freezes, paused transfers or upgrades. Those controls may prevent a pool payout, including a public exit. Exact-transfer checks can also reject a future incompatible token implementation.",
            true
          )
        ]
      }
    ]
  },
  {
    slug: "deployment",
    group: "Project",
    title: "Networks, assets & deployments",
    readTime: 5,
    description: "The pools available in the application, drawn from the same release records and asset checks as its selectors.",
    sections: [
      {
        id: "network",
        title: "Networks and supported assets",
        blocks: [
          {
            kind: "table",
            headings: [
              "Application network",
              "Chain ID",
              "Available assets",
              "Confirmations"
            ],
            rows: DOC_PROFILES.map((profile) => {
              const info = APPLICATION_PROFILES[profile];
              const network2 = networkById(info.chainId);
              return [
                info.label,
                String(info.chainId),
                DOCUMENTED_POOLS.filter((pool) => pool.profile === profile).map((pool) => pool.asset.symbol).join(", "),
                String(network2.aspConfirmations)
              ];
            })
          },
          text(
            "Choose the network and asset above the dashboard before depositing or restoring. Each pool has its own note scope, balance and anonymity set. The matching address on two chains does not identify the same funds, and balances are not combined across application profiles."
          ),
          note(
            "Application selection is separate from wallet approval",
            "Switching locks the open vault and reloads the profile. Choosing an asset only offered elsewhere, such as USDC from Robinhood, opens the supported network. It does not bridge assets. Your wallet must separately approve a network change or transaction."
          )
        ]
      },
      {
        id: "project-links",
        title: "Project source and $HYL",
        blocks: [
          {
            kind: "table",
            headings: ["Project detail", "Value"],
            rows: [
              ["Source repository", PROJECT_REPOSITORY],
              [
                "$HYL network",
                `${HYL_TOKEN.network} mainnet \xB7 Chain ${HYL_TOKEN.chainId}`
              ],
              ["$HYL contract address", HYL_TOKEN.address]
            ]
          },
          text(
            "The $HYL token contract is separate from the privacy pool contracts below. It is not a supported pool deposit asset. Source verification checks deployed code against published source; it does not establish an independent security audit."
          ),
          {
            kind: "cards",
            items: [
              {
                title: "Source code on GitHub",
                text: "Browse Hylsia's public source and commit history.",
                href: PROJECT_REPOSITORY,
                icon: "book"
              },
              {
                title: "$HYL contract on Robinhood Chain",
                text: HYL_TOKEN.address,
                href: HYL_TOKEN.explorer,
                icon: "book"
              }
            ]
          }
        ]
      },
      {
        id: "mainnet-preparation",
        title: "Recorded mainnet privacy pools",
        blocks: [
          {
            kind: "table",
            headings: ["Network and asset", "Privacy pool address", "Protocol"],
            rows: MAINNET_POOLS.map((pool) => [
              pool.label + " \xB7 " + pool.asset.symbol,
              pool.deployment.pool,
              String(pool.deployment.protocol)
            ])
          },
          text(
            "These are committed deployment records for exact owner-authorized releases. They establish the recorded pool identity, not a live report of publisher or relayer readiness. Native ETH and stablecoin pools use separately identified packages and are not independently audited."
          ),
          {
            kind: "cards",
            items: MAINNET_POOLS.map((pool) => ({
              title: pool.label + " \xB7 " + pool.asset.symbol,
              text: "Inspect this pool's public transactions and contract on the network explorer.",
              href: pool.network.explorer.url + "/address/" + pool.deployment.pool,
              icon: "pool"
            }))
          }
        ]
      },
      {
        id: "verified-contract-source",
        title: "Contract source and explorer links",
        blocks: [
          text(
            "Open the contract tab to inspect published source, compiler settings and the explorer's verification status. Ethereum pool and verifier source verification was confirmed on Blockscout on 29 November 2026. Robinhood pools and verifiers have public Sourcify records. Their explorer verification status has not been independently rechecked. Source verification is separate from an independent security audit."
          ),
          {
            kind: "cards",
            items: CONTRACT_SOURCES.map((contract) => ({
              title: `${contract.network} \xB7 ${contract.role}`,
              text: contract.address,
              href: `${contract.explorer}/address/${contract.address}?tab=contract`,
              icon: "book"
            }))
          },
          {
            kind: "cards",
            items: MAINNET_POOLS.map((pool) => ({
              title: `${pool.label} \xB7 ${pool.asset.symbol} source on Sourcify`,
              text: "Inspect the public source verification record for this exact chain and pool address.",
              href: `https://repo.sourcify.dev/${pool.network.chainId}/${pool.deployment.pool}`,
              icon: "book"
            }))
          }
        ]
      },
      {
        id: "contracts",
        title: "Issuer tokens and pool identity",
        blocks: [
          {
            kind: "table",
            headings: ["Network and token", "Issuer token address", "Decimals"],
            rows: MAINNET_POOLS.filter((pool) => pool.asset.kind === "erc20").map(
              (pool) => [
                pool.label + " \xB7 " + pool.asset.symbol,
                pool.deployment.asset,
                String(pool.asset.decimals)
              ]
            )
          },
          text(
            "The issuer token address is not the privacy pool address. Each token pool holds one immutable asset, and its note scope binds the pool address, chain ID and token address. USDG and USDC use 6 decimals; native ETH uses 18. ETH is required for gas on the selected chain even when the pool holds a stablecoin."
          ),
          text(
            "Pool pages show the selected pool and its contract details. The proving package must match that pool's protocol, release identity, manifest and verifier keys. Changing a file name, token symbol or network setting cannot convert one release into another."
          )
        ]
      },
      {
        id: "legacy-testnet",
        title: "The separate legacy testnet pool",
        blocks: [
          {
            kind: "table",
            headings: ["Testnet detail", "Recorded value"],
            rows: [
              ["Network", TESTNET_POOL.label],
              ["Chain ID", String(TESTNET_POOL.network.chainId)],
              ["Asset", "Testnet ETH"],
              ["Pool", TESTNET_POOL.deployment.pool],
              ["Withdraw verifier", TESTNET_POOL.deployment.withdrawVerifier],
              [
                "Commitment verifier",
                TESTNET_POOL.deployment.commitmentVerifier
              ],
              ["Protocol", String(TESTNET_POOL.deployment.protocol)]
            ]
          },
          note(
            "V1 keeps its existing limitations",
            "The frozen testnet setup and notes are not migrated by selecting a mainnet profile. H-01 remains open on v1. Testnet ETH and notes cannot be used as mainnet funds, and testnet backups are not mainnet v2 backups.",
            true
          )
        ]
      },
      {
        id: "deployment-provenance",
        title: "Setup provenance and operating model",
        blocks: [
          text(
            "Mainnet native ETH v2 and ERC-20 v2 use single-operator final trusted setup packages with recorded owner authorization. They are separate from the frozen v1 development artifacts and local v2 candidate artifacts. Package verification and contract-runtime checks do not establish an independent audit or independent ceremony participation."
          ),
          text(
            "The ASP publisher approves mainnet eligibility roots with its wallet. Private withdrawals default to self-paid gas; a compatible relayer is optional. No server signer is implicitly enabled by adding a network or token to the interface. A service's current readiness must be checked in the selected application profile."
          ),
          note(
            "Deployment records are not live service checks",
            PUBLIC_VALIDATION_STATUS
          )
        ]
      }
    ]
  },
  {
    slug: "stealth",
    group: "Privacy tools",
    title: "Hylsia Stealth",
    description: "Ethereum USDC and Robinhood USDG receive links, scoped encrypted backups, local discovery and transfers.",
    readTime: 7,
    sections: [
      {
        id: "overview",
        title: "A fresh destination for each payment",
        blocks: [
          text(
            "Hylsia Stealth creates EVM addresses from a public receive profile using ERC-5564 scheme 1. A payer generates an ephemeral key locally and sends the selected token to the resulting address. Your spending and viewing keys stay on your device. Select Ethereum Mainnet USDC (chain 1) or Robinhood Chain Mainnet USDG (chain 4663); it does not bridge Monero or change the existing privacy-pool contracts."
          ),
          note(
            "Experimental implementation",
            "The stealth implementation has not been independently audited. It uses standard secp256k1, ECDH and Keccak through pinned noble libraries. Standard compatibility does not establish implementation security.",
            true
          )
        ]
      },
      {
        id: "backup",
        title: "Create, export, then verify your backup",
        blocks: [
          {
            kind: "steps",
            items: [
              {
                title: "Open Hylsia Stealth",
                text: "Select the network and token, then choose a direct HTTPS archive RPC and explicitly approve public reads. Creation verifies chain ID, finalized checkpoint, the canonical announcer's pinned runtime and token decimals before recording a scan start block."
              },
              {
                title: "Create locally",
                text: "Use a password of at least 12 characters. A random 32-byte seed derives independent spending and viewing keys using HKDF-SHA256 with Hylsia's versioned domain. Your seed and inbox are encrypted using AES-256-GCM and PBKDF2-SHA256 with 600,000 iterations, a random salt and fresh IV for every write."
              },
              {
                title: "Export and verify",
                text: "Download the encrypted stealth backup, then re-import it and enter the password to verify recovery. Only then does the receive link and its locally generated QR appear. Keep an updated backup in a private location; the password cannot be reset. Each network has a separate profile, checkpoint and transfer journal. Switching networks locks the old profile. Legacy Ethereum backups remain supported; Robinhood backups authenticate their scope and cannot be imported into Ethereum. Unlock an existing profile to preserve its latest journal instead of overwriting it with an older backup."
              }
            ]
          },
          note(
            "Two independent backups",
            "A pool-note backup cannot restore stealth keys, and a stealth backup cannot restore pool notes. Losing the stealth seed or its password can permanently lose received funds. Refresh your encrypted backup after receiving payments or sending transfers. The public payment recovery file is not a seed backup.",
            true
          )
        ]
      },
      {
        id: "pay",
        title: "Withdraw or send to a receive link",
        blocks: [
          text(
            "The public receive link carries two compressed public keys in its URL fragment and identifies its network/token scope. Robinhood USDG uses 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168 with six decimals. The same canonical ERC-5564 announcer is checked on each chain. Share it directly with the payer. The payer prepares a fresh address in the matching Ethereum USDC or Robinhood USDG withdrawal form, downloads the public payment recovery JSON and confirms it is saved before withdrawal. Existing pool proofs, screening, fees and limits still apply. No additional data is added to the withdrawal circuit or relayer request."
          ),
          text(
            "After a finalized payment, the payer can publish its discovery data through the canonical ERC-5564 announcer at 0x55649E01B5Df198D18D95b5cc5051630cfD45564. This is a separate public transaction paid by an explicitly connected wallet. Hylsia appends the public payment transaction hash to standard token metadata so a separately announced withdrawal can be verified. Standard same-transaction token announcements are also recognized. The pool relayer does not automatically announce or sponsor this transaction."
          ),
          text(
            "If no announcement is sent, share the public payment recovery file privately with the receiver. It contains the destination, ephemeral public key and view tag, with an optional payment transaction hash. It cannot spend funds, but reveals payment-discovery data to whoever receives it. External payers must separately send canonical USDC on Ethereum or USDG on Robinhood; generating a destination alone does not transfer tokens."
          )
        ]
      },
      {
        id: "inbox",
        title: "Scan and recover payments",
        blocks: [
          text(
            "Unlock your local profile and explicitly start a scan. The RPC receives scheme-wide announcement log requests; view-tag filtering and full address matching happen locally. Matching records are accepted only after canonical finalized receipts from the selected canonical token contract are checked. Scans save checkpoints after successful ranges and may require multiple actions to finish. An unavailable RPC range is retained for retry rather than silently skipped. Restarting begins at the profile's creation block."
          ),
          text(
            "Import a public recovery file into Announce / recover to rediscover an address without an announcement. A supplied transaction hash is verified; without one, the inbox shows the address's actual finalized token balance. No automatic scan, polling or server indexer is enabled. The RPC can still omit or falsify chain data; use an endpoint you trust and independently verify important results."
          )
        ]
      },
      {
        id: "spend",
        title: "Transfer received tokens",
        blocks: [
          text(
            "Received USDC or USDG is controlled by the locally derived stealth private key. It requires ETH on the selected chain at that address for transfer gas. Review the destination, token amount, chain and maximum gas cost, then explicitly sign locally and broadcast. Hylsia rechecks the nonce and gas requirements and saves the hash and signed bytes encrypted before sending. Reviews expire after 60 seconds. Pending results must be reconciled before another transfer from that address; explicit rebroadcast uses identical signed bytes."
          ),
          text(
            "Funding gas from a known wallet, reusing destinations or consolidating multiple stealth addresses can link activity. There is no gasless transfer, fee sponsorship or automatic private gas funding in this version. The page provides no bulk private-key export and makes no promise of invisible transfers."
          )
        ]
      },
      {
        id: "boundaries",
        title: "What remains public",
        blocks: [
          text(
            "Stealth addresses obscure a direct recipient-address link. Token, amount, timing, transaction sender, gas payer, announcement caller and later spending remain observable. Reusing a receive link lets payers recognize the same profile. A view tag is only a filter, not ownership evidence. Pool anonymity, timing and amount correlations remain separate concerns. This does not provide Monero-equivalent privacy or guarantee anonymity."
          ),
          text(
            "Keys, inbox and signed transfer journal stay in a separate encrypted browser vault. It locks after five idle minutes and cancels stale operations on lock or cross-tab changes. MetaMask/Rabby connection is shared with Pools and Funds Origin; a previously selected authorized wallet can resume without another permission prompt. Profile unlocking and signature approval remain separate actions. Public balance and receipt lookups can reveal the addresses being checked and network metadata to your selected RPC. The route has no analytics, Hylsia API upload, public indexing or response caching. A compromised browser, application origin, dependency or device can still expose unlocked keys."
          ),
          {
            kind: "cards",
            items: [
              {
                title: "Open Hylsia Stealth",
                text: "Receive, recover and transfer Ethereum USDC or Robinhood USDG.",
                href: "/pools/stealth",
                icon: "key"
              },
              {
                title: "ERC-5564",
                text: "Read the Ethereum stealth-address standard.",
                href: "https://eips.ethereum.org/EIPS/eip-5564",
                icon: "book"
              },
              {
                title: "ERC-6538",
                text: "Public meta-address registry standard. Registration is not required or integrated in this version.",
                href: "https://eips.ethereum.org/EIPS/eip-6538",
                icon: "book"
              }
            ]
          }
        ]
      }
    ]
  }
];
DOC_PAGES.push({
  slug: "monero",
  group: "Use Hylsia",
  title: "Monero \xB7 Native XMR",
  readTime: 5,
  description: "Create, restore, receive and send native XMR with a wallet in your browser.",
  sections: [{ id: "browser-wallet", title: "Your Monero wallet, in your browser", blocks: [
    text("Monero has its own chain, wallet and backup. Open /pools/monero for native XMR. Your existing Ethereum USDC stealth profile, EVM wallet and pool notes remain separate. There is no automatic conversion between XMR and ETH, USDC or USDG."),
    { kind: "steps", items: [
      { title: "Select your network and node", text: "Open /pools/monero on the HTTPS Hylsia site. Mainnet uses real XMR; stagenet and testnet require their own endpoints. Approve a trusted HTTPS daemon with browser CORS access. The selected node can observe your IP, request timing and broadcasts. No node request runs merely from opening the page." },
      { title: "Create or restore a wallet", text: "Use a password of at least 12 characters to create a software wallet in this browser. You can instead import an encrypted Hylsia Monero backup, or restore a standard recovery phrase with a block height before its first payment. Scanning from zero can take a long time. Wallet keys and signing stay on your device." },
      { title: "Export and verify your backup", text: "Download the encrypted wallet backup, save it outside this browser, then import that saved file and verify its password. Hylsia checks that its native wallet files recover the same address. Receiving and sending stay disabled until this succeeds. A lost password or deleted browser data without a backup can lose access to funds." },
      { title: "Receive XMR", text: "Create a fresh receiving subaddress. Copy it or show its locally generated QR. The wallet persists this address. Only native XMR on the displayed network belongs here." },
      { title: "Review and send", text: "Enter the full Monero address and an amount with at most 12 decimal places. Review prepares a signed transaction without broadcasting. Check the recipient, network, amount and fee, then explicitly confirm within two minutes. Ordinary synced spending wallets are supported; hardware, multisig and watch-only signing are outside this version." },
      { title: "Synchronize and recover uncertain sends", text: "Synchronize explicitly to discover payments; long scans save in batches, so continue until the wallet reaches the node height. Before broadcasting, the exact signed transaction is encrypted and committed to browser storage. A lost response or page reload retains its journal. Reconcile the hash, recipient, amount and fee with at least ten confirmations, or a proven confirmed input conflict. Explicit rebroadcast sends identical metadata." }
    ] },
    note("Keep an updated encrypted backup", "The browser stores encrypted native wallet files and its outgoing journal using AES-GCM. Export a fresh backup after payments, and retain its password separately. An old backup may omit later payment records. Existing profiles cannot be overwritten by an old file. Avoid concurrent spending in other browsers or wallet software; the tab lock protects only this origin. Hylsia pool and Stealth backups cannot recover XMR."),
    text("Lock the wallet when finished; five idle minutes also discard its unlocked worker. The public Hylsia backend holds no wallet keys or credentials. A malicious site, unlocked browser or untrusted node can still harm funds or privacy. This integration has not received an independent security audit, and real-money mainnet spending is outside its offline regtest coverage."),
    text("Advanced users can keep using the separate local Wallet RPC companion at /pools/monero/local. Configure config/monero.env.example, then run npm run build and npm run monero:local. It accepts only its own loopback origin. Full production node configuration and local companion commands are in docs/privacy-pools/monero.md in the repository."),
    { kind: "cards", items: [
      { title: "Open Monero", text: "Create or open your browser XMR wallet.", href: "/pools/monero", icon: "key" },
      { title: "Official Wallet RPC reference", text: "Read the Monero project's API and authentication documentation.", href: "https://docs.getmonero.org/rpc-library/wallet-rpc/", icon: "book" }
    ] }
  ] }]
});
var DOC_GROUPS = [...new Set(DOC_PAGES.map((page) => page.group))];
function docForPath(path5) {
  const clean = path5.replace(/\/+$/, "");
  if (clean === "/docs") return DOC_PAGES[0];
  return DOC_PAGES.find((page) => clean === `/docs/${page.slug}`);
}

// shared/siteRoutes.ts
var ORIGIN_EXPLAINER_PATH = "/funds-origin";
var APP_DOCUMENT_PATHS = [
  "/privacy",
  "/pools",
  "/pools/vault",
  "/pools/portfolio",
  "/pools/simulator",
  "/pools/private-fund",
  "/pools/screening",
  "/pools/stealth",
  "/pools/monero",
  "/pools/monero/local"
];
var CERTIFICATE_DOCUMENT_PATHS = [
  "/pools/funds-origin",
  "/pools/funds-origin/create",
  "/create-origin",
  "/verify-origin"
];
var POOL_NETWORK_SEGMENT = "ethereum-mainnet|robinhood-mainnet|robinhood-testnet|local-a|local-b|1|4663|46630|31337|31338";
var POOL_ADDRESS_SEGMENT = "0x[0-9a-fA-F]{40}";
var poolPath = new RegExp(
  `^/pools/(?:(?:${POOL_NETWORK_SEGMENT})/)?${POOL_ADDRESS_SEGMENT}$`
);
var documentPath = (path5) => path5.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
function isKnownSitePath(path5) {
  const p = documentPath(path5);
  return p === "/" || p === ORIGIN_EXPLAINER_PATH || !!docForPath(p) || APP_DOCUMENT_PATHS.includes(p) || CERTIFICATE_DOCUMENT_PATHS.includes(p) || poolPath.test(p);
}

// shared/siteMetadata.ts
function shouldIndexPath(path5) {
  if (!isKnownSitePath(path5) || CERTIFICATE_DOCUMENT_PATHS.includes(documentPath(path5)))
    return false;
  return !/^\/(?:api|health|zk)(?:\/|$)|^\/(?:privacy(?:\/|$)|pools\/(?:vault|portfolio|private-fund|stealth|monero)(?:\/|$))/.test(
    path5
  );
}

// server/_core/vite.ts
var __filename = fileURLToPath3(import.meta.url);
var __dirname2 = path3.dirname(__filename);
async function setupVite(app, server) {
  const { createServer: createViteServer } = await import("vite");
  const cfgPath = new URL("../../vite.config.ts", import.meta.url).href;
  const viteConfig = (await import(cfgPath)).default;
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true
  };
  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom"
  });
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    if (url.startsWith("/api/")) {
      res.status(404).json({ error: "API route not found" });
      return;
    }
    try {
      const clientTemplate = path3.resolve(
        __dirname2,
        "../..",
        "client",
        "index.html"
      );
      let template = await fs3.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(
        isKnownSitePath(new URL(url, "http://localhost").pathname) ? 200 : 404
      ).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e);
      next(e);
    }
  });
}
function serveStatic(app, directory) {
  let distPath = directory ?? path3.resolve(__dirname2, "public");
  if (!fs3.existsSync(distPath)) {
    const cwdDistPath = path3.resolve(process.cwd(), "dist", "public");
    if (fs3.existsSync(cwdDistPath)) {
      distPath = cwdDistPath;
    } else {
      console.error(
        `Could not find the build directory: ${distPath} or ${cwdDistPath}, make sure to build the client first`
      );
    }
  }
  app.use((req, res, next) => {
    if (!shouldIndexPath(req.path))
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  });
  app.use(express.static(distPath, { redirect: false }));
  app.use("*", (req, res) => {
    if (req.originalUrl.startsWith("/api/")) {
      res.status(404).json({ error: "API route not found" });
      return;
    }
    const pathname = documentPath(
      new URL(req.originalUrl, "http://localhost").pathname
    );
    if (!isKnownSitePath(pathname)) {
      res.status(404).sendFile(path3.resolve(distPath, "404.html"));
      return;
    }
    const document = path3.join(distPath, pathname.slice(1), "index.html");
    res.sendFile(
      fs3.existsSync(document) ? document : path3.resolve(distPath, "index.html")
    );
  });
}

// server/privacy/autoPublish.ts
import { formatEther as formatEther2 } from "viem";
var MAX_BACKOFF_SECONDS = 3600;
var FIRST_TICK_MAX_SECONDS = 60;
var EXCLUSIONS_CHECK_SECONDS = 15;
function unfundedDetail(cfg, balance, required, address2) {
  return `the publisher ${address2} holds ${formatEther2(balance)} ETH on ${cfg.network.name}; one publish needs about ${formatEther2(required)} ETH. It resumes once the key is funded`;
}
async function autoPublishTick(chainId2) {
  try {
    const cfg = chainConfig(chainId2);
    if (!cfg.pool || cfg.problems.length > 0) return { outcome: "no_pool", detail: "no usable pool" };
    if (!cfg.aspPostmanPrivateKey) return { outcome: "no_key", detail: "no postman key" };
    const funding = await readFunding(chainId2, { fresh: true });
    if (funding?.postman && !funding.postman.funded) {
      const { balance, required, address: address2 } = funding.postman;
      return { outcome: "unfunded", detail: unfundedDetail(cfg, balance, required, address2) };
    }
    const r = await publishASPRoot(chainId2);
    switch (r.status) {
      case "published":
      case "pending":
        if (sentNewTransaction(r)) return { outcome: "posted", detail: r.status, ...r.txHash ? { txHash: r.txHash } : {} };
        if (r.status === "published") return { outcome: "idle", detail: "current" };
        return {
          outcome: "waiting",
          detail: r.txHash ? `its post in transaction ${r.txHash} is not mined yet; nothing new was sent` : "the publisher has a transaction in flight; nothing new was sent"
        };
      case "current":
      case "empty":
        return { outcome: "idle", detail: r.status };
      case "policy_error":
        return { outcome: "policy_error", detail: policyErrorReason(r) ?? "publishing is paused" };
      case "unfunded":
        return { outcome: "unfunded", detail: `the publisher cannot pay for one publish on ${cfg.network.name}. It resumes once the key is funded` };
      case "no_key":
        return { outcome: "no_key", detail: "no postman key" };
      default:
        return { outcome: "failed", detail: r.status === "not_postman" ? "the postman key is not this pool's aspPostman" : r.status };
    }
  } catch (err) {
    return { outcome: "failed", detail: describeError(err) };
  }
}
async function listsCurrentMember(chainId2) {
  try {
    const s = await getScreenedSet({ chainId: chainId2 });
    if (s.currentRoot === 0n) return false;
    const members = verifiedCurrent(s);
    if (!members) return true;
    return s.snapshot.excluded.some((e) => members.has(e.label));
  } catch {
    return false;
  }
}
function startAutoPublisher(o = {}) {
  const log = o.log ?? ((line) => console.log(line));
  const env = o.env ?? process.env;
  let cfg;
  try {
    cfg = privacyConfig();
  } catch (err) {
    log(`[privacy] association-set auto-publish: off (configuration error: ${describeError(err)})`);
    return null;
  }
  const interval2 = cfg.autoPublishSeconds;
  if (interval2 === 0) {
    log("[privacy] association-set auto-publish: off (PRIVACY_ASP_AUTO_PUBLISH_SECONDS=0)");
    return null;
  }
  if (env.VERCEL) {
    log("[privacy] association-set auto-publish: off on Vercel (serverless); run npm run zk:asp:publish from a scheduler instead");
    return null;
  }
  const chains = cfg.chains.filter((c) => c.pool !== null && c.problems.length === 0 && c.aspPostmanPrivateKey !== null);
  for (const c of cfg.chains) {
    if (chains.includes(c)) continue;
    const why = !c.pool && c.problems.length === 0 ? "no pool yet" : c.problems.length > 0 ? "its pool is unavailable (configuration)" : "no postman key";
    log(`[privacy] ${c.network.name} (${c.chainId}): association-set auto-publish skipped: ${why}`);
  }
  if (chains.length === 0) return null;
  log(
    `[privacy] association-set auto-publish: every ${interval2} s on ${chains.map((c) => `${c.network.name} (${c.chainId})`).join(", ")} (a root only when one is due, never while the publisher cannot pay)`
  );
  const chainIds = chains.map((c) => c.chainId);
  setAutoPublishRunning(chainIds, interval2);
  let stopped = false;
  const timers = /* @__PURE__ */ new Map();
  const runNow = /* @__PURE__ */ new Map();
  for (const c of chains) {
    const name = `${c.network.name} (${c.chainId})`;
    let failures = 0;
    let last = null;
    let busy = false;
    let again = false;
    const schedule = (seconds) => {
      if (stopped) return;
      const timer = setTimeout(() => void run(), seconds * 1e3);
      timer.unref?.();
      timers.set(c.chainId, timer);
    };
    const run = async () => {
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const pending = timers.get(c.chainId);
      if (pending) clearTimeout(pending);
      timers.delete(c.chainId);
      let tick;
      try {
        try {
          tick = await (o.tick ?? autoPublishTick)(c.chainId);
        } catch {
          tick = { outcome: "failed", detail: "publisher preflight failed; nothing was sent" };
        }
      } finally {
        busy = false;
      }
      if (stopped) return;
      o.onTick?.(c.chainId, tick);
      const state = tick.outcome === "policy_error" ? `policy_error|${tick.detail}` : tick.outcome;
      if (tick.outcome === "posted") {
        log(`[privacy] ${name}: auto-publish posted the association-set root (${tick.detail}${tick.txHash ? `, transaction ${tick.txHash}` : ""})`);
      } else if (state !== last) {
        if (tick.outcome === "unfunded") log(`[privacy] ${name}: auto-publish paused: ${tick.detail}`);
        else if (tick.outcome === "policy_error") log(`[privacy] ${name}: auto-publish paused: ${tick.detail}; nothing is posted until it is fixed`);
        else if (tick.outcome === "waiting") log(`[privacy] ${name}: auto-publish waiting: ${tick.detail}`);
        else if (tick.outcome === "failed") log(`[privacy] ${name}: auto-publish failed (${tick.detail}); it backs off and tries again`);
        else if (tick.outcome === "no_pool" || tick.outcome === "no_key") log(`[privacy] ${name}: auto-publish has nothing to do (${tick.detail})`);
        else if (last === "unfunded" || last === "failed" || last?.startsWith("policy_error|")) log(`[privacy] ${name}: auto-publish running again`);
      }
      last = state;
      failures = tick.outcome === "failed" ? failures + 1 : 0;
      if (again) {
        again = false;
        void run();
        return;
      }
      schedule(Math.min(interval2 * 2 ** failures, Math.max(interval2, MAX_BACKOFF_SECONDS)));
    };
    runNow.set(c.chainId, () => void run());
    schedule(o.firstTickSeconds ?? Math.min(interval2, FIRST_TICK_MAX_SECONDS));
  }
  const source = cfg.aspExclusions;
  let watcher = null;
  if (source.kind === "file") {
    const checkMs = (o.exclusionsCheckSeconds ?? EXCLUSIONS_CHECK_SECONDS) * 1e3;
    const settleMs = (o.exclusionsSettleSeconds ?? EXCLUSIONS_SETTLE_SECONDS) * 1e3;
    let applied = readExclusions(source).version;
    const check = async () => {
      if (stopped) return;
      const list = readExclusions(source);
      if (list.version !== applied && Date.now() - list.changedAt >= settleMs) {
        applied = list.version;
        if (list.status === "ok") {
          for (const c of chains) {
            if (stopped) return;
            if (await listsCurrentMember(c.chainId)) {
              log(`[privacy] ${c.network.name} (${c.chainId}): the exclusion list changed and names a member of the current root: publishing now`);
              runNow.get(c.chainId)?.();
            }
          }
        }
      }
      if (stopped) return;
      watcher = setTimeout(() => void check(), checkMs);
      watcher.unref?.();
    };
    watcher = setTimeout(() => void check(), checkMs);
    watcher.unref?.();
  }
  return {
    chainIds,
    intervalSeconds: interval2,
    watchesExclusions: source.kind === "file",
    stop() {
      stopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      if (watcher) clearTimeout(watcher);
      watcher = null;
      setAutoPublishRunning(chainIds, null);
    }
  };
}

// server/privacy/health.ts
var dueSince = /* @__PURE__ */ new Map();
function assessHealth(answer, now = Date.now()) {
  const pools = answer.pools.map((p) => {
    const key = `${p.chainId}:${p.pool.toLowerCase()}`;
    const due = p.screening?.rootDue === true;
    const walletPublication = p.screening?.publicationMode === "wallet" && p.screening.walletPublishable === true;
    const automation = p.screening?.automation;
    const externalWorker = automation?.state === "verified" && workerIsHealthy(automation.worker, now);
    if (!due) dueSince.delete(key);
    else if (!dueSince.has(key)) dueSince.set(key, now);
    const intervalMs = (automation?.state === "verified" ? automation.worker.intervalSeconds : p.screening?.autoPublish.seconds ?? 600) * 1e3;
    const dueMs = due ? now - dueSince.get(key) : 0;
    const problems = [];
    if (!p.screening || p.screening.exclusions === "invalid")
      problems.push("screening_unavailable");
    if (automation && !externalWorker) problems.push("publisher_worker_unavailable");
    if (due && !p.canPublish && !walletPublication && !externalWorker) problems.push("publisher_unavailable");
    if (due && !p.screening?.autoPublish.running && !walletPublication && !externalWorker)
      problems.push("publisher_schedule_off");
    if (due && dueMs > Math.max(6e4, intervalMs * 2) && (!walletPublication || !!automation))
      problems.push("eligible_root_overdue");
    return {
      chainId: p.chainId,
      pool: p.pool,
      rootDue: due,
      dueForSeconds: Math.floor(dueMs / 1e3),
      walletPublicationDue: due && walletPublication,
      problems
    };
  });
  const unavailable = answer.unavailable.map((p) => ({
    chainId: p.chainId,
    problem: "rpc_or_pool_unavailable"
  }));
  return {
    ok: pools.length > 0 && unavailable.length === 0 && pools.every((p) => p.problems.length === 0),
    pools,
    unavailable
  };
}
var cached2 = null;
var reading2 = null;
async function privacyHealth2() {
  if (cached2 && Date.now() < cached2.until) return cached2.result;
  if (reading2) return reading2;
  reading2 = getASPStatuses().then((answer) => {
    const result = assessHealth(answer);
    cached2 = { until: Date.now() + 15e3, result };
    return result;
  }).finally(() => {
    reading2 = null;
  });
  return reading2;
}

// client/src/areas.ts
var ORIGIN_VERIFY_PATH = "/pools/funds-origin";
var ORIGIN_CREATE_PATH = "/pools/funds-origin/create";
function isOriginCreateArea(path5) {
  return [ORIGIN_CREATE_PATH, `${ORIGIN_CREATE_PATH}/`, "/create-origin", "/create-origin/"].includes(path5);
}
function isOriginArea(path5) {
  return isOriginCreateArea(path5) || [ORIGIN_VERIFY_PATH, `${ORIGIN_VERIFY_PATH}/`, "/verify-origin", "/verify-origin/"].includes(path5);
}

// server/_core/securityHeaders.ts
function securityHeaders(production) {
  return (req, res, next) => {
    if (/^\/pools\/(private-fund|vault|portfolio|stealth|monero(?:\/local)?)\/?$/.test(req.path) || isOriginArea(req.path))
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (isOriginArea(req.path) || /^\/pools\/(stealth|monero(?:\/local)?)\/?$/.test(req.path))
      res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()"
    );
    if (production)
      res.setHeader(
        "Content-Security-Policy",
        [
          "default-src 'self'",
          "script-src 'self' 'wasm-unsafe-eval'",
          "worker-src 'self' blob:",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: https:",
          "connect-src 'self' https: http://localhost:* http://127.0.0.1:* http://[::1]:*",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'none'",
          "form-action 'self'"
        ].join("; ")
      );
    next();
  };
}

// server/privacy/relayerCors.ts
var RELAYER_PROCEDURE = /^\/privacy\.relayer\.(?:quote|submit)$/;
function relayerCorsEnabled(env = process.env) {
  return (env.PRIVACY_RELAYER_CORS ?? "").trim() !== "0";
}
function relayerCors(env = process.env) {
  const on = relayerCorsEnabled(env);
  return (req, res, next) => {
    if (!on || !RELAYER_PROCEDURE.test(req.path)) return next();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "content-type, trpc-accept, x-hylsia-asset");
      res.setHeader("Access-Control-Max-Age", "600");
      res.status(204).end();
      return;
    }
    next();
  };
}

// server/privacy/devArtifacts.ts
import fs4 from "node:fs";
import path4 from "node:path";
import { createHash as createHash2 } from "node:crypto";

// shared/privacy/v2/devKeyPins.ts
var V2_DEV_KEY_PINS = Object.freeze({
  withdraw: "9e18689ebe0de7db7d77c9b76a7d7b589c2cbc829a84100b6e497b43b7a4f263",
  commitment: "f0f4797afe241ce8ecfdf46f553b60d1bf201d40b1a51ed20b7e639a598c1984"
});

// server/privacy/devArtifacts.ts
function loadV2DevelopmentAssets(root) {
  const base = path4.join(root, "circuits/v2/build");
  const raw = JSON.parse(
    fs4.readFileSync(path4.join(base, "manifest.json"), "utf8")
  );
  if (raw.protocol !== V2_PROTOCOL || raw.status !== "development" || raw.productionReady !== false)
    throw new Error("V2 development setup is incomplete");
  const files = /* @__PURE__ */ new Map();
  const circuits = Object.fromEntries(
    ["withdraw", "commitment"].map((name) => {
      if (raw.circuits[name]?.vkeySha256 !== V2_DEV_KEY_PINS[name])
        throw new Error("V2 development key pins do not match this build");
      const sources = {
        wasm: `${name}_js/${name}.wasm`,
        zkey: `${name}_final.zkey`,
        vkey: `${name}_verification_key.json`
      };
      const entries = Object.fromEntries(
        ["wasm", "zkey", "vkey"].map((kind) => {
          const bytes = new Uint8Array(
            fs4.readFileSync(path4.join(base, sources[kind]))
          );
          const sha2563 = createHash2("sha256").update(bytes).digest("hex");
          if (sha2563 !== raw.circuits[name][`${kind}Sha256`])
            throw new Error("V2 development artifact integrity mismatch");
          const publicName = `${name}.${kind === "vkey" ? "vkey.json" : kind}`;
          files.set(publicName, bytes);
          return [kind, { path: publicName, bytes: bytes.length, sha256: sha2563 }];
        })
      );
      return [name, { ...entries, nPublic: name === "withdraw" ? 6 : 4 }];
    })
  );
  return {
    files,
    manifest: {
      protocol: V2_PROTOCOL,
      status: "development",
      productionReady: false,
      builtAt: "development",
      circuits
    }
  };
}
function registerV2DevelopmentAssets(app) {
  if (process.env.NODE_ENV !== "development" || privacyConfig().protocol !== V2_PROTOCOL)
    return;
  app.get("/zk-v2-dev/:file", (req, res) => {
    const peer = req.socket.remoteAddress ?? "";
    if (!(peer === "::1" || /^(?:::ffff:)?127\./.test(peer))) {
      res.sendStatus(403);
      return;
    }
    try {
      const assets = loadV2DevelopmentAssets(repoRoot2());
      res.setHeader("Cache-Control", "no-store");
      if (req.params.file === "manifest.json") {
        res.json(assets.manifest);
        return;
      }
      const bytes = assets.files.get(req.params.file);
      if (!bytes) {
        res.sendStatus(404);
        return;
      }
      res.type(
        req.params.file.endsWith(".json") ? "application/json" : "application/octet-stream"
      );
      res.send(Buffer.from(bytes));
    } catch {
      res.status(503).json({
        error: "V2 development artifacts unavailable or inconsistent"
      });
    }
  });
}

// server/_core/index.ts
import { fileURLToPath as fileURLToPath4 } from "url";
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net2.createServer();
    server.on("error", () => {
      console.error("[Server] Could not bind configured port");
      process.exitCode = 1;
    });
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}
async function findAvailablePort(startPort = 3e3) {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}
async function createApp() {
  const app = express2();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.use(securityHeaders(process.env.NODE_ENV === "production"));
  registerV2DevelopmentAssets(app);
  app.get("/health/live", (_req, res) => res.json({ ok: true }));
  app.get("/health/ready", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const result = await privacyHealth2();
      res.status(result.ok ? 200 : 503).json(result);
    } catch {
      res.status(503).json({ ok: false, problem: "health_unavailable" });
    }
  });
  app.use(express2.json({ limit: "50mb" }));
  app.use(express2.urlencoded({ limit: "50mb", extended: true }));
  app.use("/api/trpc", relayerCors());
  app.use("/api/trpc", poolAssetMiddleware);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      responseMeta: poolAssetResponseMeta,
      createContext
    })
  );
  app.use((err, req, res, next) => {
    console.error("[Server] Unhandled request error");
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Server Error" });
    }
  });
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  return { app, server };
}
async function startServer() {
  logPrivacyConfigSummary();
  const { app, server } = await createApp();
  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = process.env.NODE_ENV === "production" ? preferredPort : await findAvailablePort(preferredPort);
  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }
  server.on("error", () => {
    console.error("[Server] Could not bind configured port");
    process.exitCode = 1;
  });
  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    startAutoPublisher();
  });
}
if (import.meta.url.startsWith("file:")) {
  const modulePath = fileURLToPath4(import.meta.url);
  if (process.argv[1] === modulePath) {
    startServer().catch(() => {
      console.error("[Server] Startup failed");
      process.exitCode = 1;
    });
  }
}
export {
  createApp
};
