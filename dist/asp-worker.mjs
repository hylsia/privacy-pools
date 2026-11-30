// scripts/privacy/v2/asp-worker.ts
import fs4 from "node:fs";

// server/privacy/aspWorker.ts
import { createServer } from "node:http";
import fs3 from "node:fs";
import {
  createPublicClient as createPublicClient2,
  encodeFunctionData,
  getAddress as getAddress2,
  http as http2,
  keccak256 as keccak2564
} from "viem";
import { privateKeyToAccount as privateKeyToAccount4 } from "viem/accounts";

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

// shared/privacy/chains.ts
import { defineChain } from "viem";
import { mainnet } from "viem/chains";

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

// shared/privacy/chains.ts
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

// config/asp-worker.json
var asp_worker_default = {
  chainId: 1,
  assetId: "usdc",
  pool: "0x02845158aef237047B741af64178494fe2757fFA",
  publisher: "0xbfda403d07e5B68d5b0fC0e3518D5BA8ACEA7221",
  intervalSeconds: 60
};

// server/privacy/assetContext.ts
import { AsyncLocalStorage } from "node:async_hooks";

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
function assetAddress(asset, chainId) {
  const definition = POOL_ASSETS[asset];
  if (definition.kind === "native") return NATIVE_ASSET;
  return definition.tokens[chainId] ?? null;
}
function parseAssetAmount(text, asset) {
  const value = text.trim();
  if (!/^\d*(\.\d*)?$/.test(value) || value === "" || value === ".") return null;
  if ((value.split(".")[1]?.length ?? 0) > POOL_ASSETS[asset].decimals) return null;
  try {
    return parseUnits(value, POOL_ASSETS[asset].decimals);
  } catch {
    return null;
  }
}

// server/privacy/assetContext.ts
var context = new AsyncLocalStorage();
var requestPoolAsset = () => context.getStore() ?? "eth";
function withPoolAsset(asset, operation) {
  return context.run(asset, operation);
}

// server/privacy/autoPublish.ts
import { formatEther } from "viem";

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

// server/privacy/aspSignerPolicy.ts
import { privateKeyToAccount } from "viem/accounts";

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

// shared/privacy/networks.ts
import { getAddress, isAddress, zeroAddress } from "viem";

// shared/privacy/context.ts
import { encodeAbiParameters, encodePacked, keccak256 as keccak2562 } from "viem";
function computeScope(pool, chainId, asset = NATIVE_ASSET) {
  const h = keccak2562(encodePacked(["address", "uint256", "address"], [pool, BigInt(chainId), asset]));
  return BigInt(h) % SNARK_SCALAR_FIELD;
}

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
function networkById(chainId) {
  return NETWORKS.find((n) => n.chainId === chainId) ?? null;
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
function isAnvilDefaultAccount(address) {
  return typeof address === "string" && ANVIL_ACCOUNT_SET.has(address.toLowerCase());
}
function poolKey(chainId, pool) {
  return `${chainId}:${pool.toLowerCase()}`;
}
var NETWORK_ENV_VARS = ["PRIVACY_RPC_URL", "PRIVACY_POOL_ADDRESS", "PRIVACY_POOL_DEPLOY_BLOCK", "PRIVACY_EXPLORER_URL"];
function reader(read) {
  return (name) => {
    const v = read(name);
    if (typeof v !== "string") return void 0;
    const t = v.trim();
    return t === "" ? void 0 : t;
  };
}
function networkEnv(read, name, chainId, o) {
  const get = reader(read);
  return get(`${name}_${chainId}`) ?? (o.fallback === "always" || o.mode === "legacy" ? get(name) : void 0);
}
function parseChainId(text, variable) {
  if (!/^\d+$/.test(text)) throw new Error(`${variable}: "${text}" is not a chain id`);
  const id = Number(text);
  if (!networkById(id)) throw new Error(`${variable}: Hylsia is not built for network ${id} (supported: ${SUPPORTED_CHAIN_IDS.join(", ")})`);
  return id;
}
function parseChainIdList(text) {
  const parts = text.split(",").map((p) => p.trim()).filter((p) => p !== "");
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
function scopeMatches(record, pool, chainId) {
  try {
    return BigInt(record.scope) === computeScope(pool, chainId, record.asset);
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
function applicationProfileForChain(chainId) {
  return APPLICATION_PROFILE_NAMES.find((profile) => APPLICATION_PROFILES[profile].chainId === chainId) ?? null;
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
  const [chainId, owner, postman] = await Promise.all([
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
  const same2 = (a) => a?.toLowerCase() === signer.toLowerCase();
  const relayer = cfg.relayerPrivateKey ? privateKeyToAccount(cfg.relayerPrivateKey).address : null;
  if (chainId !== cfg.chainId || !same2(postman) || same2(owner) || same2(record?.owner) || same2(record?.deployer) || same2(relayer))
    throw new Error(
      "Mainnet ASP automation requires the authorized dedicated publisher, separate from owner, deployer and relayer."
    );
}

// server/privacy/chain.ts
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount as privateKeyToAccount3 } from "viem/accounts";

// server/privacy/config.ts
import fs2 from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TRPCError } from "@trpc/server";
import { privateKeyToAccount as privateKeyToAccount2 } from "viem/accounts";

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
function depositOf(events, label) {
  const info = infoOf(events);
  const ordinal = info.ordinal.get(label);
  return ordinal === void 0 ? null : { ordinal, deposit: info.deposits[ordinal] };
}
var completeThrough = (info, n) => n <= info.deposits.length && (n === 0 || info.deposits[n - 1].leafIndex < info.contiguous);
var zerosByDepth = /* @__PURE__ */ new Map();
function zerosOf(depth) {
  let z2 = zerosByDepth.get(depth);
  if (!z2) {
    z2 = Object.freeze(computeZeros(depth));
    zerosByDepth.set(depth, z2);
  }
  return z2;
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
    const t = safeInt(v1[4]);
    const delay = safeInt(v1[5]);
    const conf = safeInt(v1[6]);
    if (considered === null || t === null || delay === null || conf === null) return null;
    const x = [];
    if (v1[2] !== void 0) {
      for (const part of v1[2].split(",")) {
        const leaf = safeInt(part);
        if (leaf === null || x.length > 0 && leaf <= x[x.length - 1]) return null;
        x.push(leaf);
      }
    }
    if (x.length > MAX_RECIPE_EXCLUSIONS || x.length > considered) return null;
    return { version: 1, considered, excludedLeaves: x, asOfBlock: BigInt(v1[3]), asOfTime: t, delaySeconds: delay, confirmations: conf };
  }
  const v0 = RECIPE_V0.exec(cid);
  if (v0) {
    const count = safeInt(v0[1]);
    if (count === null) return null;
    return { version: 0, considered: count, excludedLeaves: [], asOfBlock: BigInt(v0[2]), asOfTime: null, delaySeconds: null, confirmations: null };
  }
  return null;
}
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
function jsonWhere(err, text) {
  const message = err instanceof Error ? err.message : "";
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return ` (line ${lc[1]}, column ${lc[2]})`;
  const pos = /position (\d+)/.exec(message);
  if (!pos) return "";
  const p = Math.min(Number(pos[1]), text.length);
  const before = text.slice(0, p);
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
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
function parseExclusionFile(text, o = {}) {
  const fail = (error) => ({ ok: false, error });
  if (typeof text !== "string") return fail("the exclusion list is not text");
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    return fail(`the exclusion list is not valid JSON${jsonWhere(err, text)}`);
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
    const field = (name, rule) => fail(`entry #${n}: field "${name}" ${rule}`);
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
      if (label === null) return field("label", "must be text holding a decimal or 0x number above 0 and below the field size");
    } else {
      if (typeof raw.depositor !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(raw.depositor)) return field("depositor", "must be an address: 0x and 40 hex digits");
      depositor = raw.depositor.toLowerCase();
    }
    if (!isExclusionReason(raw.reason)) return field("reason", `must be one of ${EXCLUSION_REASON_CODES.join(", ")}`);
    let chainId = null;
    if (raw.chainId !== void 0) {
      if (typeof raw.chainId !== "number" || !Number.isSafeInteger(raw.chainId) || raw.chainId <= 0) return field("chainId", "must be a whole number above 0");
      chainId = raw.chainId;
    }
    if (raw.note !== void 0) {
      if (o.notes === "reject") return field("note", "is not allowed in an inline list (keep notes in the file only)");
      if (typeof raw.note !== "string" || raw.note.length > MAX_EXCLUSION_NOTE_CHARS) return field("note", `must be text of at most ${MAX_EXCLUSION_NOTE_CHARS} characters`);
    }
    if (raw.added !== void 0 && !isDate(raw.added)) return field("added", "must be a date written YYYY-MM-DD");
    const key = `${chainId ?? "*"}|${label !== null ? `l${label}` : `d${depositor}`}`;
    const first = seen.get(key);
    if (first !== void 0) warnings.push(`entry #${n} repeats entry #${first}; the first one's reason counts`);
    else seen.set(key, n);
    entries.push({ chainId, label, depositor, reason: raw.reason });
  }
  return { ok: true, entries, warnings };
}
function exclusionMatcher(entries, chainId) {
  const byLabel = /* @__PURE__ */ new Map();
  const byDepositor = /* @__PURE__ */ new Map();
  entries.forEach((e, at) => {
    if (e.chainId !== null && e.chainId !== chainId) return;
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
      const t = input.blockTime(d.blockNumber);
      if (typeof t !== "number" || !Number.isFinite(t)) throw new Error(`screenDeposits: no block time for block ${d.blockNumber}`);
      if (t + input.delaySeconds > input.head.time) break;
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
var sha256 = (text) => createHash("sha256").update(text).digest("hex");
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
function chainEnv(read, chainId, mode, warnings) {
  const isSet = (name) => {
    const v = read(name);
    return typeof v === "string" && v.trim() !== "";
  };
  return {
    get: (name, fallback) => networkEnv(read, name, chainId, { mode, fallback }),
    /** the variable that supplied the value, for messages */
    source: (name) => isSet(`${name}_${chainId}`) ? `${name}_${chainId}` : name,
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
function recordScopeOf(chainId, pool, asset = "eth") {
  const record = applicationDeploymentsForAsset(asset)[chainId];
  if (!record || !pool || typeof record.pool !== "string" || record.pool.toLowerCase() !== pool.toLowerCase()) return null;
  try {
    return BigInt(record.scope);
  } catch {
    return null;
  }
}
function chainFrom(r, read, mode) {
  const network2 = r.network;
  const chainId = network2.chainId;
  const assetId = readPoolAsset(read("PRIVACY_ASSET"));
  const token = assetAddress(assetId, chainId) ?? void 0;
  const warnings = [...r.warnings];
  const env = chainEnv(read, chainId, mode, warnings);
  const logChunk = bigNumber(env, "PRIVACY_LOG_CHUNK", "legacy", network2.logChunk, 1n);
  return {
    assetId,
    asset: token,
    chainId,
    protocol: r.protocol,
    network: network2,
    rpcUrl: r.rpcUrl,
    rpcSource: r.rpcSource,
    pool: r.pool,
    poolSource: r.poolSource,
    deployBlock: r.deployBlock,
    deployBlockSource: r.deployBlockSource,
    scope: r.pool ? computeScope(r.pool, chainId, token) : null,
    recordScope: recordScopeOf(chainId, r.pool, assetId),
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
function repoRoot() {
  if (rootDir !== null) return rootDir;
  let dir;
  try {
    dir = path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return rootDir = process.cwd();
  }
  for (let i = 0; i < 10; i++) {
    if (fs2.existsSync(path.join(dir, "package.json"))) return rootDir = dir;
    const up = path.dirname(dir);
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
  if (file) return { kind: "file", path: path.isAbsolute(file) ? path.normalize(file) : path.resolve(repoRoot(), file), display: file };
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
function resetPrivacyConfig() {
  cached.clear();
}
function chainConfig(chainId) {
  const cfg = privacyConfig();
  if (chainId === void 0) {
    if (cfg.chains.length === 1) return cfg.chains[0];
    throw new TRPCError({ code: "BAD_REQUEST", message: `chainId is required: this server serves ${cfg.chains.length} networks` });
  }
  const chain = cfg.byChainId.get(chainId);
  if (!chain) throw new TRPCError({ code: "BAD_REQUEST", message: `Hylsia is not built for network ${chainId}` });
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

// server/privacy/chain.ts
var RPC_TIMEOUT_MS = 5e3;
var RPC_RETRIES = 1;
var publicClients = /* @__PURE__ */ new Map();
var walletClients = /* @__PURE__ */ new Map();
function getPublicClient(chainId) {
  const cfg = chainConfig(chainId);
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
function makeWalletClient(privateKey2, chainId) {
  const cfg = chainConfig(chainId);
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
  const text = err instanceof BaseError ? err.shortMessage : err instanceof Error ? err.message : String(err);
  return text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]]+/gi, (url) => urlHost(url)).slice(0, 500);
}
function isInsufficientFunds(err) {
  if (err instanceof BaseError && err.walk((e) => e instanceof InsufficientFundsError)) return true;
  const text = err instanceof BaseError ? `${err.shortMessage} ${err.details ?? ""}` : err instanceof Error ? err.message : String(err);
  return /insufficient funds/i.test(text);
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
function keyFunding(address, balance, gasPrice, gas) {
  const required = oneTransactionCost(gasPrice, gas);
  return { address, balance, required, funded: balance >= required };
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
async function readFunding(chainId, o = {}) {
  const cfg = chainConfig(chainId);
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
function forgetFunding(chainId) {
  for (const key of cache2.keys()) if (key.startsWith(`${chainId}:`)) cache2.delete(key);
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
function mergePoolEvents(cached2, fresh, fromBlock) {
  const out = cached2.filter((e) => e.blockNumber < fromBlock);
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
var timeKey = (chainId, block) => `${chainId}:${block}`;
var CONCURRENCY = 8;
async function blockTimestamp(chainId, block) {
  const key = timeKey(chainId, block);
  const hit = times.get(key);
  if (hit !== void 0) return hit;
  const b = await getPublicClient(chainId).getBlock({ blockNumber: block });
  const ts = Number(b.timestamp);
  times.set(key, ts);
  return ts;
}
async function blockTimestamps(chainId, blocks) {
  const queue = [...new Set(blocks.map(String))].filter((b) => !times.has(timeKey(chainId, BigInt(b))));
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let b = queue.shift(); b !== void 0; b = queue.shift()) await blockTimestamp(chainId, BigInt(b));
  });
  await Promise.all(workers);
  return (block) => times.get(timeKey(chainId, block));
}
var heads = /* @__PURE__ */ new Map();
async function headTimestamp(chainId, block) {
  const cached2 = times.get(timeKey(chainId, block));
  if (cached2 !== void 0) return cached2;
  const last = heads.get(chainId);
  if (last && last.block === block) return last.time;
  const b = await getPublicClient(chainId).getBlock({ blockNumber: block });
  const time = Number(b.timestamp);
  heads.set(chainId, { block, time });
  return time;
}
function forgetBlockTimes(chainId) {
  const prefix = `${chainId}:`;
  for (const key of times.keys()) if (key.startsWith(prefix)) times.delete(key);
  heads.delete(chainId);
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
function usablePool(chainId) {
  const cfg = chainConfig(chainId);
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
async function ensurePoolContract(chainId) {
  const ready = usablePool(chainId);
  const key = poolKey(ready.cfg.chainId, ready.pool);
  const state = checks.get(key);
  if (state?.passed) return ready;
  if (state && !state.passed && Date.now() - state.at < CHECK_RETRY_MS) throw new PoolUnavailableError(ready.cfg, state.reason);
  await singleFlight(checking, key, () => checkContract(ready, key));
  const after = checks.get(key);
  if (after && !after.passed) throw new PoolUnavailableError(ready.cfg, after.reason);
  return ready;
}
var caches = /* @__PURE__ */ new Map();
var syncing = /* @__PURE__ */ new Map();
var MIN_REFRESH_MS = 3e3;
var staleEvents = /* @__PURE__ */ new Set();
var resetListeners = /* @__PURE__ */ new Set();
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
  const cached2 = caches.get(key);
  if (!force && cached2 && Date.now() - cached2.fetchedAt < MIN_REFRESH_MS) return cached2;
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
  const memo2 = { promise: buildScreenedSet(cfg, pool, fresh, exclusions), settledAt: null, fresh, exclusionsVersion: exclusions.version };
  screened.set(key, memo2);
  memo2.promise.then(
    () => {
      memo2.settledAt = Date.now();
    },
    () => {
      if (screened.get(key) === memo2) screened.delete(key);
    }
  );
  return memo2.promise;
}
var autoPublishing = /* @__PURE__ */ new Map();
function setAutoPublishRunning(chainIds, seconds) {
  for (const id of chainIds) {
    if (seconds === null) autoPublishing.delete(id);
    else autoPublishing.set(id, seconds);
  }
  statuses.clear();
}
var statuses = /* @__PURE__ */ new Map();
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
function publishResult(cfg, pool, status, root, txHash) {
  return { chainId: cfg.chainId, pool, status, root: root === null ? null : root.toString(), ...txHash ? { txHash } : {} };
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
  const result = (status, root2, txHash2) => ({ result: publishResult(cfg, pool, status, root2, txHash2) });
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
  let txHash;
  try {
    txHash = await wallet.writeContract(request);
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
  record.txHash = txHash;
  return { root, txHash };
}
async function publishOnce(cfg, pool) {
  const sent = await withPoolDeadline(cfg, singleFlight(sending, poolKey(cfg.chainId, pool), () => decideAndSend(cfg, pool)));
  if ("result" in sent) return sent.result;
  const { root, txHash } = sent;
  const key = poolKey(cfg.chainId, pool);
  const client = getPublicClient(cfg.chainId);
  const fresh = (status) => {
    const r = publishResult(cfg, pool, status, root, txHash);
    sentNow.add(r);
    return r;
  };
  let receipt;
  try {
    receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: Math.max(1, cfg.receiptWaitMs) });
  } catch {
    return fresh("pending");
  } finally {
    invalidateAnswers(key);
  }
  if (receipt.status !== "success") {
    if (pendingPublishes.get(key)?.txHash === txHash) pendingPublishes.delete(key);
    return fresh("unavailable");
  }
  return fresh("published");
}
function publishASPRoot(chainId) {
  let cfg;
  try {
    cfg = chainConfig(chainId);
  } catch (err) {
    return Promise.reject(err);
  }
  const pool = cfg.pool;
  if (!pool) return Promise.resolve({ chainId: cfg.chainId, pool: null, status: "unavailable", root: null });
  return singleFlight(publishing, poolKey(cfg.chainId, pool), () => publishOnce(cfg, pool));
}

// server/privacy/autoPublish.ts
var MAX_BACKOFF_SECONDS = 3600;
var FIRST_TICK_MAX_SECONDS = 60;
var EXCLUSIONS_CHECK_SECONDS = 15;
function unfundedDetail(cfg, balance, required, address) {
  return `the publisher ${address} holds ${formatEther(balance)} ETH on ${cfg.network.name}; one publish needs about ${formatEther(required)} ETH. It resumes once the key is funded`;
}
async function autoPublishTick(chainId) {
  try {
    const cfg = chainConfig(chainId);
    if (!cfg.pool || cfg.problems.length > 0) return { outcome: "no_pool", detail: "no usable pool" };
    if (!cfg.aspPostmanPrivateKey) return { outcome: "no_key", detail: "no postman key" };
    const funding = await readFunding(chainId, { fresh: true });
    if (funding?.postman && !funding.postman.funded) {
      const { balance, required, address } = funding.postman;
      return { outcome: "unfunded", detail: unfundedDetail(cfg, balance, required, address) };
    }
    const r = await publishASPRoot(chainId);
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
async function listsCurrentMember(chainId) {
  try {
    const s = await getScreenedSet({ chainId });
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
  const interval = cfg.autoPublishSeconds;
  if (interval === 0) {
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
    `[privacy] association-set auto-publish: every ${interval} s on ${chains.map((c) => `${c.network.name} (${c.chainId})`).join(", ")} (a root only when one is due, never while the publisher cannot pay)`
  );
  const chainIds = chains.map((c) => c.chainId);
  setAutoPublishRunning(chainIds, interval);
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
      schedule(Math.min(interval * 2 ** failures, Math.max(interval, MAX_BACKOFF_SECONDS)));
    };
    runNow.set(c.chainId, () => void run());
    schedule(o.firstTickSeconds ?? Math.min(interval, FIRST_TICK_MAX_SECONDS));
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
    intervalSeconds: interval,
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

// server/privacy/aspWorker.ts
var ASP_WORKER_POLICY = Object.freeze({
  ...asp_worker_default,
  pool: getAddress2(asp_worker_default.pool),
  publisher: getAddress2(asp_worker_default.publisher)
});
var same = (a, b) => a.toLowerCase() === b.toLowerCase();
async function inspectASPWorker(client) {
  if (await client.getChainId() !== 1)
    throw new Error("ASP worker RPC must be Ethereum mainnet (chain 1).");
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const pool = ASP_WORKER_POLICY.pool;
  const [code, owner, publisher, balance, gasPrice, asset, scope] = await Promise.all([
    client.getCode({ address: pool, blockNumber }),
    client.readContract({
      address: pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "owner",
      blockNumber
    }),
    client.readContract({
      address: pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "aspPostman",
      blockNumber
    }),
    client.getBalance({ address: ASP_WORKER_POLICY.publisher, blockNumber }),
    client.getGasPrice(),
    client.readContract({
      address: pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "ASSET",
      blockNumber
    }),
    client.readContract({
      address: pool,
      abi: PRIVACY_POOL_ABI,
      functionName: "SCOPE",
      blockNumber
    })
  ]);
  if (!code || keccak2564(code) !== usdc_default.runtimeCodeHash || !same(asset, usdc_default.asset) || scope !== BigInt(usdc_default.scope))
    throw new Error(
      "ASP worker pool identity does not match the pinned Ethereum USDC deployment."
    );
  if ([owner, usdc_default.owner, usdc_default.deployer].some(
    (address) => same(address, ASP_WORKER_POLICY.publisher)
  ))
    throw new Error(
      "The dedicated ASP publisher must be separate from current owner and recorded owner/deployer."
    );
  const required = gasPrice * PUBLISH_GAS * GAS_PRICE_MARGIN;
  return {
    chainId: 1,
    pool,
    blockNumber: String(blockNumber),
    owner,
    publisher,
    expectedPublisher: ASP_WORKER_POLICY.publisher,
    roleReady: same(publisher, ASP_WORKER_POLICY.publisher),
    balanceWei: String(balance),
    requiredGasWei: String(required),
    funded: balance >= required
  };
}
async function prepareASPRotation(client) {
  const inspection = await inspectASPWorker(client);
  if (inspection.roleReady)
    return { inspection, unsigned: null, simulation: "already_configured" };
  const args = [ASP_WORKER_POLICY.publisher];
  await client.simulateContract({
    address: ASP_WORKER_POLICY.pool,
    abi: PRIVACY_POOL_ABI,
    functionName: "setASPPostman",
    args,
    account: inspection.owner
  });
  return {
    inspection,
    unsigned: {
      chainId: 1,
      from: inspection.owner,
      to: ASP_WORKER_POLICY.pool,
      value: "0",
      data: encodeFunctionData({
        abi: PRIVACY_POOL_ABI,
        functionName: "setASPPostman",
        args
      })
    },
    simulation: "passed_eth_call_only"
  };
}
function workerPublicClient(env = process.env) {
  const url = new URL(env.ASP_WORKER_RPC_URL || "https://rpc.mevblocker.io");
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("Configure an HTTPS ASP_WORKER_RPC_URL.");
  return createPublicClient2({
    chain: ethereumMainnet,
    transport: http2(url.href, { timeout: 8e3, retryCount: 1 })
  });
}
function loadDedicatedASPKey(env = process.env) {
  const path2 = env.ASP_WORKER_KEY_FILE;
  if (!path2)
    throw new Error(
      "ASP_WORKER_KEY_FILE must name the dedicated publisher secret file."
    );
  const stat = fs3.lstatSync(path2);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 63) !== 0)
    throw new Error("ASP worker secret must be a private regular file (0600).");
  const key = fs3.readFileSync(path2, "utf8").trim();
  if (!/^0x[\da-fA-F]{64}$/.test(key) || !same(privateKeyToAccount4(key).address, ASP_WORKER_POLICY.publisher))
    throw new Error(
      "ASP worker secret does not match the dedicated publisher."
    );
  return key;
}
function requireWorkerOptIn(env) {
  if (env.ASP_WORKER_ENABLE_MAINNET !== "true")
    throw new Error(
      "--run requires ASP_WORKER_ENABLE_MAINNET=true; check/prepare never sign."
    );
  if (env.VERCEL)
    throw new Error(
      "Run the ASP worker on a persistent host, outside Vercel functions."
    );
  if (Object.entries(env).some(
    ([name, value]) => value && /^(?:DEPLOY_PRIVATE_KEY|PRIVACY_(?:DEPLOYER|OWNER|RELAYER|ASP_POSTMAN)_PRIVATE_KEY)/.test(
      name
    )
  ))
    throw new Error(
      "Remove inherited deployment, owner, relayer and legacy publisher secrets from the ASP worker environment."
    );
}
function createWorkerStatusHandler(read) {
  return (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" || !["/health/live", "/health/ready", "/status"].includes(req.url ?? "")) {
      res.statusCode = 404;
      res.end('{"error":"not_found"}');
      return;
    }
    const worker = read();
    const healthy = workerIsHealthy(worker);
    if (req.url === "/health/ready") res.statusCode = healthy ? 200 : 503;
    res.end(
      JSON.stringify(
        req.url === "/status" ? worker : { ok: req.url === "/health/live" || healthy }
      )
    );
  };
}
function createASPWorkerTick(client, publish = () => withPoolAsset("usdc", () => autoPublishTick(1))) {
  return async () => {
    const checked = await inspectASPWorker(client);
    if (!checked.roleReady) throw new Error("Publisher role changed.");
    if (!checked.funded)
      return {
        outcome: "unfunded",
        detail: "dedicated ASP publisher needs ETH for gas"
      };
    return publish();
  };
}
async function runASPWorker(env = process.env) {
  requireWorkerOptIn(env);
  const client = workerPublicClient(env);
  const initial = await inspectASPWorker(client);
  if (!initial.roleReady)
    throw new Error(
      "Owner must first confirm setASPPostman for the dedicated publisher; nothing was signed."
    );
  const key = loadDedicatedASPKey(env);
  const port = Number(env.ASP_WORKER_PORT ?? 4318);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid ASP_WORKER_PORT.");
  const lockPath = env.ASP_WORKER_LOCK_FILE || "/tmp/hylsia-ethereum-usdc-asp.lock";
  const lock = fs3.openSync(lockPath, "wx", 384);
  fs3.writeFileSync(lock, String(process.pid));
  let status = {
    version: 1,
    chainId: 1,
    pool: ASP_WORKER_POLICY.pool,
    publisher: ASP_WORKER_POLICY.publisher,
    intervalSeconds: ASP_WORKER_POLICY.intervalSeconds,
    checkedAt: 0,
    outcome: "starting",
    lastSubmittedAt: null,
    txHash: null
  };
  let stopped = false;
  const cleanup = () => {
    if (!stopped) {
      stopped = true;
      fs3.closeSync(lock);
      fs3.unlinkSync(lockPath);
    }
  };
  Object.assign(process.env, {
    NODE_ENV: "production",
    PRIVACY_ENABLE_MAINNET_APP: "true",
    PRIVACY_CHAIN_IDS: "1",
    PRIVACY_ASSET: "usdc",
    PRIVACY_RPC_URL_1: env.ASP_WORKER_RPC_URL || "https://rpc.mevblocker.io",
    PRIVACY_ASP_POSTMAN_PRIVATE_KEY_1_USDC: key,
    PRIVACY_ASP_AUTO_PUBLISH_SECONDS: String(ASP_WORKER_POLICY.intervalSeconds),
    PRIVACY_ASP_WORKER_STATUS_URL: ""
  });
  resetPrivacyConfig();
  const server = createServer(createWorkerStatusHandler(() => status));
  let scheduler = null;
  let inFlight = null;
  let stopping = false;
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, env.ASP_WORKER_BIND || "127.0.0.1", resolve);
    });
    scheduler = withPoolAsset("usdc", () => {
      const chains = privacyConfig().chains;
      if (chains.length !== 1 || chains[0].chainId !== 1 || !same(chains[0].pool ?? "", ASP_WORKER_POLICY.pool))
        throw new Error(
          "Worker profile must contain only the pinned Ethereum USDC pool."
        );
      const tick = createASPWorkerTick(client);
      return startAutoPublisher({
        firstTickSeconds: 1,
        tick: () => {
          if (stopping)
            return Promise.resolve({
              outcome: "waiting",
              detail: "worker is stopping"
            });
          inFlight = tick().finally(() => {
            inFlight = null;
          });
          return inFlight;
        },
        onTick: (_chain, tick2) => {
          const at = Date.now();
          status = {
            ...status,
            checkedAt: at,
            outcome: ["no_pool", "no_key"].includes(tick2.outcome) ? "failed" : tick2.outcome,
            lastSubmittedAt: tick2.outcome === "posted" ? at : status.lastSubmittedAt,
            txHash: tick2.txHash ?? status.txHash
          };
        }
      });
    });
    if (!scheduler) throw new Error("Publisher schedule did not start.");
  } catch (error) {
    scheduler?.stop();
    server.close();
    cleanup();
    throw error;
  }
  const stop = async () => {
    stopping = true;
    scheduler?.stop();
    await inFlight?.catch(() => {
    });
    status = { ...status, outcome: "stopped" };
    server.close();
    cleanup();
  };
  console.log(
    JSON.stringify({
      mode: "dedicated-asp-worker",
      chainId: 1,
      pool: ASP_WORKER_POLICY.pool,
      publisher: ASP_WORKER_POLICY.publisher,
      intervalSeconds: status.intervalSeconds
    })
  );
  return { stop, status: () => status };
}

// scripts/privacy/v2/asp-worker.ts
async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--run" && args.length === 1) {
    const worker = await runASPWorker();
    for (const signal of ["SIGTERM", "SIGINT"])
      process.once(signal, () => {
        void worker.stop().then(() => process.exit(0));
      });
    return;
  }
  if (args.length === 0 || args[0] === "--check" && args.length === 1) {
    console.log(
      JSON.stringify(await inspectASPWorker(workerPublicClient()), null, 2)
    );
    return;
  }
  if (args[0] === "--prepare" && (args.length === 1 || args[1] === "--out" && args.length === 3)) {
    const report = await prepareASPRotation(workerPublicClient());
    const json = JSON.stringify(report, null, 2) + "\n";
    if (args[2]) fs4.writeFileSync(args[2], json, { flag: "wx", mode: 420 });
    console.log(json);
    return;
  }
  throw new Error(
    "Usage: asp-worker.ts [--check | --prepare [--out public-report.json] | --run]"
  );
}
main().catch(() => {
  console.error(
    "ASP worker refused or failed. Check public configuration, role rotation, dedicated secret permissions and RPC availability; no secret details are logged."
  );
  process.exitCode = 1;
});
