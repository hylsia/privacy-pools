/** Synthetic chain fixtures and public Anvil test keys only. No RPC, wallet extension or live signing. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  keccak256,
  parseAbiParameters,
  toBytes,
  zeroAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvilKey } from "../../scripts/privacy/anvilKeys";
import { PRIVACY_POOL_V2_ERC20_ABI as abi } from "../../shared/privacy/v2/abi";
import { computeContext } from "../../shared/privacy/context";
import { setRoot, formatRecipe } from "../../shared/privacy/screening";
import {
  ORIGIN_POOL,
  ORIGIN_ASSET,
  attachOriginSignature,
  createOriginChallenge,
  originTypedData,
  parseOriginCertificate,
  parseOriginChallenge,
  parseOriginJSON,
  serializeOriginCertificate,
  unsignedOriginCertificate,
  verifyOriginAttestation,
} from "../../shared/privacy/originCertificate";
import {
  readOriginPayload,
  verifyOriginCertificate,
} from "../../shared/privacy/originVerification";
import { originRpc } from "../../client/src/privacy/originRpc";
import { browserOriginLedger } from "../../client/src/privacy/originLedger";
import {
  collectOriginCandidates,
  stageOriginCandidates,
} from "../../client/src/privacy/originHandoff";
import { signOriginCertificate } from "../../client/src/privacy/originSigning";
import {
  isOriginArea,
  isOriginCreateArea,
  isPrivacyArea,
  ORIGIN_CREATE_PATH,
  ORIGIN_VERIFY_PATH,
} from "../../client/src/areas";
import { readFileSync } from "node:fs";
import OriginCertificatePage from "../../client/src/pages/OriginCertificate";
import { Router } from "wouter";
import { CERTIFICATE_PAGES, metadataForPath, sitemapText } from "../../scripts/vite/siteSeo";
import { ThemeProvider } from "../../client/src/contexts/ThemeContext";

function renderOrigin(path: string) {
  return renderToStaticMarkup(
    createElement(
      ThemeProvider,
      { defaultTheme: "dark" },
      createElement(
        Router,
        { ssrPath: path },
        createElement(OriginCertificatePage)
      )
    )
  );
}

// Substitute ONLY synthetic bytecode hashes in the local RPC fixture. Production pool/chain/domain stay fixed.
vi.mock("../../contracts/deployments/erc20/1-usdc.json", async original => {
  const record = (await original<any>()).default;
  const { keccak256 } = await import("viem");
  return {
    default: {
      ...record,
      runtimeCodeHash: keccak256("0x1234"),
      verifierCodeHash: {
        ...record.verifierCodeHash,
        withdraw: keccak256("0x5678"),
      },
    },
  };
});
import record from "../../contracts/deployments/erc20/1-usdc.json";

const recipient = privateKeyToAccount(anvilKey(1)),
  other = privateKeyToAccount(anvilKey(2));
const NOW = 1_800_000_000,
  deploy = BigInt(record.deployBlock),
  dep = deploy + 1n,
  pub = deploy + 20n,
  at = deploy + 30n;
const hash = (s: string) => keccak256(toBytes(s));
const txHash = hash("synthetic withdrawal"),
  pubHash = hash("synthetic publication");
const challenge = () => ({
  verifierId: "https://verifier.example",
  nonce: hash("synthetic challenge"),
  issuedAt: String(NOW),
  expiresAt: String(NOW + 900),
});
const root = setRoot([101n]);
const cid = () =>
  formatRecipe({
    version: 1,
    considered: 1,
    excludedLeaves: [],
    asOfBlock: dep + 10n,
    asOfTime: NOW - 100,
    delaySeconds: 3600,
    confirmations: 12,
  });
const proof = {
  pA: [0n, 0n],
  pB: [
    [0n, 0n],
    [0n, 0n],
  ],
  pC: [0n, 0n],
} as const;
function log(
  name: string,
  args: Record<string, any>,
  block: bigint,
  transactionHash: Hex,
  transactionIndex = 0,
  logIndex = 0
) {
  const definition = abi.find(
    e => e.type === "event" && e.name === name
  ) as any;
  const params = definition.inputs.filter((p: any) => !p.indexed);
  return {
    address: ORIGIN_POOL,
    topics: encodeEventTopics({
      abi,
      eventName: name as any,
      args: args as any,
    }),
    data: encodeAbiParameters(
      params,
      params.map((p: any) => args[p.name])
    ),
    blockNumber: block,
    blockHash: hash(`block ${block}`),
    transactionHash,
    transactionIndex,
    logIndex,
    removed: false,
  };
}
function fixture(gross = 60_000_000n) {
  const w = {
    recipient: recipient.address,
    relayer: other.address,
    fee: 1_000_000n,
    deadline: 0n,
  };
  const signals = [
    555n,
    777n,
    gross,
    999n,
    root,
    computeContext(BigInt(record.scope), w),
  ] as const;
  const role = log(
    "ASPPostmanUpdated",
    { postman: record.aspPostman },
    deploy,
    hash("constructor")
  );
  const deposit = log(
    "Deposited",
    {
      depositor: other.address,
      commitment: 11n,
      label: 101n,
      value: 100_000_000n,
      precommitment: 22n,
      recoveryNonce: 33n,
      leafIndex: 0,
    },
    dep,
    hash("deposit")
  );
  const publication = log("ASPRootUpdated", { root, cid: cid() }, pub, pubHash);
  const withdrawn = log(
    "Withdrawn",
    {
      recipient: w.recipient,
      relayer: w.relayer,
      value: gross,
      fee: w.fee,
      spentNullifier: signals[1],
      newCommitment: signals[0],
      leafIndex: 1,
    },
    at,
    txHash,
    1,
    3
  );
  const f = {
    events: [role, deposit, publication] as any[],
    recipientCode: undefined as Hex | undefined,
    identityCode: "0x1234" as Hex,
    tx: {
      hash: txHash,
      to: ORIGIN_POOL,
      from: other.address,
      input: encodeFunctionData({
        abi,
        functionName: "withdraw",
        args: [w, proof, signals],
      }),
      blockNumber: at,
      blockHash: hash(`block ${at}`),
      transactionIndex: 1,
    },
    receipt: {
      status: "success",
      transactionHash: txHash,
      blockNumber: at,
      blockHash: hash(`block ${at}`),
      transactionIndex: 1,
      logs: [withdrawn],
    },
    pubReceipt: {
      status: "success",
      transactionHash: pubHash,
      blockNumber: pub,
      blockHash: hash(`block ${pub}`),
      transactionIndex: 0,
      logs: [publication],
    },
    client: {} as any,
  };
  f.client = {
    getChainId: vi.fn(async () => 1),
    getTransaction: vi.fn(async () => f.tx),
    getTransactionReceipt: vi.fn(async ({ hash: h }: any) =>
      h === txHash ? f.receipt : f.pubReceipt
    ),
    getBlock: vi.fn(async ({ blockNumber, blockTag }: any) => {
      const n = blockTag ? at + 10n : blockNumber;
      return {
        number: n,
        hash: hash(`block ${n}`),
        timestamp: n === dep + 10n ? BigInt(NOW - 100) : BigInt(NOW - 50),
      };
    }),
    getCode: vi.fn(async ({ address }: any) =>
      address.toLowerCase() === ORIGIN_POOL
        ? f.identityCode
        : address.toLowerCase() === record.withdrawVerifier.toLowerCase()
          ? "0x5678"
          : f.recipientCode
    ),
    getLogs: vi.fn(async ({ fromBlock, toBlock }: any) =>
      f.events.filter(
        e => e.blockNumber >= fromBlock && e.blockNumber <= toBlock
      )
    ),
    readContract: vi.fn(async ({ functionName, args, blockNumber }: any) => {
      if (functionName === "ASSET") return ORIGIN_ASSET;
      if (functionName === "SCOPE") return BigInt(record.scope);
      if (functionName === "PROTOCOL_VERSION") return "hylsia-pp-v2-erc20";
      if (functionName === "WITHDRAW_VERIFIER") return record.withdrawVerifier;
      if (functionName === "aspRoots") {
        const posts = f.events
          .filter(
            e =>
              e.topics[0] === publication.topics[0] &&
              e.blockNumber <= blockNumber
          )
          .slice(-16);
        return posts[Number(args[0])]?.topics[1]
          ? BigInt(posts[Number(args[0])].topics[1])
          : 0n;
      }
      if (functionName === "aspPostman") {
        const roles = f.events.filter(
          e => e.topics[0] === role.topics[0] && e.blockNumber <= blockNumber
        );
        return roles.length
          ? "0x" + roles[roles.length - 1].topics[1].slice(-40)
          : record.aspPostman;
      }
      throw Error("Unexpected fixture read");
    }),
  };
  return f;
}
async function signed(f = fixture(), signer = recipient) {
  const payload = await readOriginPayload(f.client, txHash);
  const unsigned = unsignedOriginCertificate(payload, challenge());
  return attachOriginSignature(
    unsigned,
    await signer.signTypedData(originTypedData(unsigned))
  );
}
const ledger = () => {
  const used = new Set();
  return {
    consume: vi.fn(async (c: any) => {
      const k = c.verifierId + c.nonce;
      if (used.has(k)) return false;
      used.add(k);
      return true;
    }),
  };
};
beforeEach(() => vi.spyOn(Date, "now").mockReturnValue(NOW * 1000));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Level-1 certificate historical verification", () => {
  it.each([
    ["full", 100_000_000n],
    ["partial", 60_000_000n],
    ["change note", 40_000_000n],
  ])(
    "accepts a signed %s withdrawal without exporting private note classification",
    async (_name, gross) => {
      const f = fixture(gross),
        c = await signed(f),
        steps: any[] = [];
      await expect(
        verifyOriginCertificate({
          certificate: serializeOriginCertificate(c),
          expectedChallenge: challenge(),
          client: f.client,
          ledger: ledger(),
          now: () => NOW,
          onStep: s => steps.push(s),
        })
      ).resolves.toEqual(c);
      const json = serializeOriginCertificate(c);
      expect(c.payload.action).toBe("private-withdrawal");
      for (const field of [
        "seed",
        "secret",
        "nullifier",
        "commitment",
        "label",
        "hop",
        "recoveryNonce",
        "stateIndex",
        "ASPIndex",
        "depositTx",
        "partial",
        "from-change",
      ])
        expect(json.toLowerCase()).not.toContain(field.toLowerCase());
      expect(
        steps.some(s => s.label === "Root membership recipe matches")
      ).toBe(true);
    }
  );
  it("rejects changed fields before requesting chain data", async () => {
    const f = fixture(),
      c = await signed(f);
    f.client.getChainId.mockClear();
    c.payload.withdrawal.grossBaseUnits = "70000000";
    await expect(
      verifyOriginCertificate({
        certificate: c,
        expectedChallenge: challenge(),
        client: f.client,
        ledger: ledger(),
        now: () => NOW,
      })
    ).rejects.toThrow("Signature");
    expect(f.client.getChainId).not.toHaveBeenCalled();
  });
  it("also rejects a tampered field even when the recipient signs it again", async () => {
    const f = fixture(),
      c = await signed(f);
    c.payload.withdrawal.blockNumber = String(at + 1n);
    const unsigned = unsignedOriginCertificate(c.payload, challenge()),
      resigned = attachOriginSignature(
        unsigned,
        await recipient.signTypedData(originTypedData(unsigned))
      );
    await expect(
      verifyOriginCertificate({
        certificate: resigned,
        expectedChallenge: challenge(),
        client: f.client,
        ledger: ledger(),
        now: () => NOW,
      })
    ).rejects.toThrow("differ from canonical");
  });
  it("rejects another recipient signature, nonce or verifier", async () => {
    const c = await signed(fixture(), other);
    await expect(verifyOriginAttestation(c, challenge(), NOW)).rejects.toThrow(
      "not from the withdrawal recipient"
    );
    const valid = await signed();
    for (const expected of [
      { ...challenge(), nonce: hash("different") },
      { ...challenge(), verifierId: "https://other.example" },
    ])
      await expect(
        verifyOriginAttestation(valid, expected, NOW)
      ).rejects.toThrow("does not match");
  });
  it("rejects expired and non-canonical signatures and consumes a nonce only once", async () => {
    const f = fixture(),
      c = await signed(f),
      local = ledger();
    await expect(
      verifyOriginAttestation(c, challenge(), NOW + 901)
    ).rejects.toThrow("expired");
    const bad = structuredClone(c);
    bad.attestation.signature = (bad.attestation.signature.slice(0, -2) +
      "00") as Hex;
    await expect(
      verifyOriginAttestation(bad, challenge(), NOW)
    ).rejects.toThrow("non-canonical");
    const opts = {
      certificate: c,
      expectedChallenge: challenge(),
      client: f.client,
      ledger: local,
      now: () => NOW,
    };
    await verifyOriginCertificate(opts);
    await expect(verifyOriginCertificate(opts)).rejects.toThrow(
      "already been accepted"
    );
  });
  it.each([
    "chain",
    "pool",
    "reverted",
    "deposit",
    "ragequit",
    "runtime",
    "context",
    "recipient code",
    "unfinalized",
  ])("rejects invalid/unsupported %s evidence", async problem => {
    const f = fixture();
    if (problem === "chain") f.client.getChainId.mockResolvedValue(4663);
    if (problem === "pool") f.tx.to = other.address.toLowerCase() as any;
    if (problem === "reverted") f.receipt.status = "reverted";
    if (problem === "deposit")
      f.tx.input = encodeFunctionData({
        abi,
        functionName: "deposit",
        args: [50_000_000n, 123n, 456n],
      });
    if (problem === "ragequit")
      f.tx.input = encodeFunctionData({
        abi,
        functionName: "ragequit",
        args: [proof, [1n, 2n, 3n, 4n]],
      });
    if (problem === "runtime") f.identityCode = "0x9999";
    if (problem === "context")
      f.tx.input = (f.tx.input.slice(0, -64) + "0".repeat(64)) as Hex;
    if (problem === "recipient code") f.recipientCode = "0xef0100";
    if (problem === "unfinalized") {
      const original = f.client.getBlock.getMockImplementation();
      f.client.getBlock.mockImplementation((args: any) =>
        args.blockTag
          ? Promise.resolve({
              number: at - 1n,
              hash: hash("head"),
              timestamp: BigInt(NOW),
            })
          : original(args)
      );
    }
    await expect(readOriginPayload(f.client, txHash)).rejects.toBeInstanceOf(
      Error
    );
  });
  it.each([
    "missing",
    "evicted",
    "bad recipe",
    "missing role",
    "wrong publisher",
    "receipt record",
  ])("rejects %s history", async problem => {
    const f = fixture();
    if (problem === "missing")
      f.events = f.events.filter(e => e.transactionHash !== pubHash);
    if (problem === "evicted")
      for (let i = 0; i < 16; i++)
        f.events.push(
          log(
            "ASPRootUpdated",
            { root: BigInt(200 + i), cid: cid() },
            pub + 1n,
            hash(`evict${i}`),
            i,
            i
          )
        );
    if (problem === "bad recipe") {
      const changed = log(
        "ASPRootUpdated",
        { root, cid: cid().replace("n=1", "n=0") },
        pub,
        pubHash
      );
      f.events[2] = changed;
      f.pubReceipt.logs = [changed];
    }
    if (problem === "missing role") f.events.shift();
    if (problem === "wrong publisher") {
      const original = f.client.readContract.getMockImplementation();
      f.client.readContract.mockImplementation((args: any) =>
        args.functionName === "aspPostman"
          ? Promise.resolve(other.address)
          : original(args)
      );
    }
    if (problem === "receipt record")
      f.pubReceipt.logs = [
        log("ASPRootUpdated", { root, cid: "different" }, pub, pubHash),
      ];
    await expect(readOriginPayload(f.client, txHash)).rejects.toBeInstanceOf(
      Error
    );
  });
  it("uses a higher-log-order publisher change in the publication block, not today's role", async () => {
    const f = fixture();
    f.events.splice(
      2,
      0,
      log(
        "ASPPostmanUpdated",
        { postman: other.address },
        pub,
        hash("role change"),
        0,
        0
      )
    );
    const publication = log(
      "ASPRootUpdated",
      { root, cid: cid() },
      pub,
      pubHash,
      1,
      2
    );
    f.events[3] = publication;
    f.pubReceipt.transactionIndex = 1;
    f.pubReceipt.logs = [publication];
    const result = await readOriginPayload(f.client, txHash);
    expect(result.asp.publication.publisher).toBe(other.address.toLowerCase());
  });
  it("uses a publication earlier in the same block and excludes later transactions", async () => {
    const f = fixture();
    const earlier = log(
      "ASPRootUpdated",
      { root, cid: cid() },
      at,
      pubHash,
      0,
      0
    );
    f.events[2] = earlier;
    f.pubReceipt.blockNumber = at;
    f.pubReceipt.blockHash = hash(`block ${at}`);
    f.pubReceipt.logs = [earlier];
    f.events.push(
      log(
        "ASPRootUpdated",
        { root: 123n, cid: cid() },
        at,
        hash("after withdrawal"),
        2,
        4
      )
    );
    expect((await readOriginPayload(f.client, txHash)).asp.root).toBe(
      String(root)
    );
    f.events[2] = log(
      "ASPRootUpdated",
      { root, cid: cid() },
      at,
      pubHash,
      3,
      5
    );
    await expect(readOriginPayload(f.client, txHash)).rejects.toThrow(
      "historical 16-publication ring"
    );
  });
  it("duplicate posts consume ring slots and the latest matching pre-withdrawal record wins", async () => {
    const f = fixture();
    for (let i = 0; i < 15; i++)
      f.events.push(
        log(
          "ASPRootUpdated",
          { root: 222n, cid: cid() },
          pub + 1n,
          hash(`duplicate${i}`),
          i,
          i
        )
      );
    expect(
      (await readOriginPayload(f.client, txHash)).asp.publication
        .transactionHash
    ).toBe(pubHash);
    f.events.push(
      log(
        "ASPRootUpdated",
        { root: 222n, cid: cid() },
        pub + 1n,
        hash("duplicate16"),
        16,
        16
      )
    );
    await expect(readOriginPayload(f.client, txHash)).rejects.toThrow(
      "historical 16-publication ring"
    );
  });
  it("rejects a mismatching newest cid for the same root instead of selecting an older valid record", async () => {
    const f = fixture(),
      latest = log(
        "ASPRootUpdated",
        { root, cid: cid().replace("n=1", "n=0") },
        pub + 1n,
        hash("newest root")
      );
    f.events.push(latest);
    f.pubReceipt = {
      ...f.pubReceipt,
      transactionHash: latest.transactionHash,
      blockNumber: latest.blockNumber,
      blockHash: latest.blockHash,
      logs: [latest],
    };
    await expect(readOriginPayload(f.client, txHash)).rejects.toThrow(
      "does not rebuild"
    );
  });
  it("fails incomplete on archival errors without exposing provider URL or payload", async () => {
    const f = fixture();
    f.client.getCode.mockRejectedValue(
      Error("https://secret.example/API_KEY private calldata")
    );
    try {
      await readOriginPayload(f.client, txHash);
      throw Error("expected failure");
    } catch (e: any) {
      expect(e.status).toBe("incomplete");
      expect(e.message).not.toMatch(/API_KEY|calldata|secret.example/);
    }
  });
});

describe("strict certificate format and privacy", () => {
  it.each([
    '{"a":1,"a":2}',
    '{"a":1,"\\u0061":2}',
    '{"__proto__":{}}',
    '{"constructor":0}',
    '{"a":NaN}',
    '{"a":1} trailing',
    "[1,]",
    '{"x":"unterminated}',
  ])("rejects malformed or ambiguous JSON %s", text =>
    expect(() => parseOriginJSON(text)).toThrow()
  );
  it("allows escaped strings while bounding bytes and depth", () => {
    expect(parseOriginJSON('{"x":"a\\\"b","y":[true,null,3]}')).toEqual({
      x: 'a"b',
      y: [true, null, 3],
    });
    expect(() => parseOriginJSON(" ".repeat(65_537))).toThrow("64 KiB");
    expect(() =>
      parseOriginJSON("[".repeat(10) + "0" + "]".repeat(10))
    ).toThrow();
  });
  it("rejects private and unknown fields at every nested level and wrong pool/chain", async () => {
    const c = await signed();
    for (const mutate of [
      (v: any) => (v.seed = "secret"),
      (v: any) => (v.payload.label = "101"),
      (v: any) => (v.payload.withdrawal.commitment = "11"),
      (v: any) => (v.attestation.challenge.nullifier = "secret"),
      (v: any) => (v.payload.chainId = 4663),
      (v: any) => (v.payload.pool = other.address),
    ]) {
      const copy = structuredClone(c);
      mutate(copy);
      expect(() => parseOriginCertificate(copy)).toThrow();
    }
    const invalid = structuredClone(c);
    invalid.payload.withdrawal.recipient =
      "0x5636835544d9D49f43dfDA695a51dcB398dDE6cf" as any;
    expect(() => parseOriginCertificate(invalid)).toThrow();
  });
  it("constructs a random challenge locally with a bounded lifetime", () => {
    const a = createOriginChallenge("https://verifier.example", NOW),
      b = createOriginChallenge("https://verifier.example", NOW);
    expect(a.nonce).not.toBe(b.nonce);
    expect(BigInt(a.expiresAt) - BigInt(a.issuedAt)).toBe(900n);
    expect(() => parseOriginChallenge({ ...a, unknown: "private" })).toThrow();
  });
  it("never contacts Hylsia while creating and verifying, or sends raw certificate/challenge/signature to the RPC", async () => {
    const requests: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        requests.push({ url: String(url), init });
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: JSON.parse(init.body).id,
            result: "0x1",
          }),
          { headers: { "content-type": "application/json" } }
        );
      })
    );
    const reader = originRpc("https://rpc.example");
    await reader.getChainId();
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://rpc.example/");
    expect(requests[0].init.credentials).toBe("omit");
    expect(requests[0].init.redirect).toBe("error");
    expect(requests[0].init.referrerPolicy).toBe("no-referrer");
    const body = requests[0].init.body;
    expect(body).not.toMatch(/certificate|nonce|signature|challenge|recipient/);
    await expect(
      reader.request({
        method: "eth_sendRawTransaction" as any,
        params: ["0xdead"],
      })
    ).rejects.toThrow();
    expect(requests).toHaveLength(1);
    for (const url of [
      "https://hylsiapools.tech/rpc",
      "https://www.hylsiapools.tech/rpc",
      "https://rpc.example/api/trpc",
    ])
      expect(() => originRpc(url)).toThrow();
    const f = fixture(),
      c = await signed(f);
    await verifyOriginCertificate({
      certificate: c,
      expectedChallenge: challenge(),
      client: f.client,
      ledger: ledger(),
      now: () => NOW,
    });
    expect(requests).toHaveLength(1); // Core uses only its injected chain reader, never global fetch/tRPC.
  });
  it("requests only chain/account access and typed-data signing from the selected recipient provider", async () => {
    const c = await signed(),
      unsigned = unsignedOriginCertificate(c.payload, challenge());
    const methods: string[] = [];
    const provider = {
      request: vi.fn(async ({ method, params }: any) => {
        methods.push(method);
        if (method === "eth_chainId") return "0x1";
        if (method === "eth_requestAccounts") return [recipient.address];
        if (method === "eth_signTypedData_v4") {
          const data = JSON.parse(params[1]);
          return recipient.signTypedData(data);
        }
        throw Error("Unexpected wallet operation");
      }),
    } as any;
    await expect(
      signOriginCertificate(unsigned, provider)
    ).resolves.toMatchObject({ payload: c.payload });
    expect(methods).toEqual([
      "eth_chainId",
      "eth_requestAccounts",
      "eth_signTypedData_v4",
    ]);
  });
  it("atomically rejects a nonce reused across two concurrent browser tabs and persists only hashes/expiry", async () => {
    const saved = new Map<string, string>();
    let queue = Promise.resolve();
    vi.stubGlobal("navigator", {
      locks: {
        request: (_key: string, fn: () => any) => {
          const next = queue.then(fn);
          queue = next.then(() => undefined);
          return next;
        },
      },
    });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => saved.set(k, v),
    });
    const results = await Promise.all([
      browserOriginLedger().consume(challenge()),
      browserOriginLedger().consume(challenge()),
    ]);
    expect(results).toEqual([true, false]);
    const stored = [...saved.values()].join("");
    expect(stored).not.toContain(challenge().nonce);
    expect(stored).not.toMatch(
      /signature|recipient|transactionHash|verifier.example/
    );
  });
  it("reuses a connected recipient account without requesting permissions and refuses another active account", async () => {
    const c = await signed(), unsigned = unsignedOriginCertificate(c.payload, challenge());
    const methods: string[] = [];
    let accounts = [recipient.address];
    const provider = { request: vi.fn(async ({ method, params }: any) => {
      methods.push(method);
      if (method === "eth_chainId") return "0x1";
      if (method === "eth_accounts") return accounts;
      if (method === "eth_signTypedData_v4") return recipient.signTypedData(JSON.parse(params[1]));
      throw new Error("Unexpected wallet permission request");
    }) } as any;
    await expect(signOriginCertificate(unsigned, provider, { connectedAddress: recipient.address })).resolves.toMatchObject({ payload: c.payload });
    expect(methods).toEqual(["eth_chainId", "eth_accounts", "eth_signTypedData_v4"]);
    methods.length = 0; accounts = ["0x" + "12".repeat(20), recipient.address] as typeof accounts;
    await expect(signOriginCertificate(unsigned, provider, { connectedAddress: accounts[0] })).rejects.toThrow("Select the withdrawal recipient");
    expect(methods).toEqual(["eth_chainId", "eth_accounts"]);
  });
  it("refuses to accept when durable coordination is unavailable", async () => {
    vi.stubGlobal("navigator", {});
    await expect(browserOriginLedger().consume(challenge())).rejects.toThrow(
      "Web Locks"
    );
  });
});

describe("vault entry and isolated verifier UI", () => {
  it("ships dedicated unindexed certificate documents without adding them to the public sitemap", () => {
    const hosting = JSON.parse(readFileSync("vercel.json", "utf8"));
    for (const page of CERTIFICATE_PAGES) {
      expect(metadataForPath(page.path)).toMatchObject({ path: page.path, index: false });
      expect(page.title).toContain("Funds Origin");
      expect(sitemapText()).not.toContain(page.path);
      expect(hosting.rewrites).toContainEqual({ source: page.path, destination: `${page.path}/index.html` });
    }
  });
  it("finds only this vault's confirmed USDC withdrawals, including rediscovered change spends", () => {
    const input: any = {
      activity: [
        {
          kind: "withdraw",
          status: "confirmed",
          chainId: 1,
          pool: ORIGIN_POOL,
          txHash,
        },
        {
          kind: "ragequit",
          status: "confirmed",
          chainId: 1,
          pool: ORIGIN_POOL,
          txHash: hash("ragequit"),
        },
        {
          kind: "withdraw",
          status: "confirmed",
          chainId: 4663,
          pool: ORIGIN_POOL,
          txHash: hash("other chain"),
        },
      ],
      pools: [
        {
          ref: { chainId: 1, pool: ORIGIN_POOL },
          notes: { list: [{ spent: true, nullifierHash: 999n, secret: 123n }] },
          state: {
            events: [
              {
                kind: "withdraw",
                spentNullifier: 999n,
                txHash: hash("rediscovered change"),
              },
            ],
          },
        },
      ],
    };
    const found = collectOriginCandidates(input);
    expect(found).toHaveLength(2);
    expect(JSON.stringify(found)).not.toMatch(
      /secret|nullifier|label|commitment|amount/
    );
  });
  it("renders the verifier in the shared dashboard without vault/API providers or initial network requests", async () => {
    const fetch = vi.fn(() => {
      throw Error("No request on render");
    });
    vi.stubGlobal("fetch", fetch);
    const html = renderOrigin(ORIGIN_VERIFY_PATH);
    expect(html).toContain("Verify a funds origin certificate");
    expect(html).toContain("Expected challenge JSON");
    expect(html).toContain("Ethereum Mainnet RPC URL");
    expect(html).toContain("Verify certificate");
    expect(html).toContain("dashboard-shell");
    expect(html).toContain('aria-label="Dashboard"');
    expect(html).toContain('aria-label="Open navigation"');
    expect(html).toContain('aria-label="Search pools and pages"');
    expect(html).toContain('aria-label="Connect wallet"');
    expect(html).toContain(
      'aria-label="Certificate network: Ethereum Mainnet"'
    );
    expect(html).toContain('aria-label="Certificate asset: USDC"');
    expect(html).toMatch(/aria-label="Funds origin" aria-current="page"/);
    expect(html).toContain("My notes");
    expect(html).toContain("Screening policy");
    expect(html).not.toContain("Hylsia / Back to USDC vault");
    expect(fetch).not.toHaveBeenCalled();
    for (const path of [
      ORIGIN_VERIFY_PATH,
      `${ORIGIN_VERIFY_PATH}/`,
      ORIGIN_CREATE_PATH,
      `${ORIGIN_CREATE_PATH}/`,
      "/verify-origin",
      "/create-origin",
    ])
      expect(isOriginArea(path) && isPrivacyArea(path)).toBe(true);
    expect(isOriginArea("/pools/funds-origin/unknown")).toBe(false);
    expect(isOriginCreateArea(ORIGIN_CREATE_PATH)).toBe(true);
    expect(isOriginCreateArea(ORIGIN_VERIFY_PATH)).toBe(false);
    const app = readFileSync("client/src/App.tsx", "utf8");
    expect(app).toContain(
      "if (isOriginArea(location)) return <OriginCertificatePage key={location} />;"
    );
    for (const file of [
      "vite.config.ts",
      "client/public/__manus__/debug-collector.js",
    ])
      expect(readFileSync(file, "utf8")).toContain(
        "docs|verify-origin|create-origin"
      );
    expect(readFileSync("client/index.html", "utf8")).not.toContain(
      "fonts.googleapis.com"
    );
    expect(app).not.toContain("fonts.googleapis.com");
    for (const font of ["inter", "space-grotesk", "jetbrains-mono"]) {
      expect(readFileSync("client/src/index.css", "utf8")).toContain(
        `/fonts/${font}-latin.woff2`
      );
      expect(
        readFileSync(`client/public/fonts/${font}-latin.woff2`)
          .subarray(0, 4)
          .toString()
      ).toBe("wOF2");
    }
    expect(readFileSync("client/src/index.css", "utf8")).not.toMatch(
      /@import url/
    );
    expect(readFileSync("vite.config.ts", "utf8")).not.toContain(
      "vitePluginManusRuntime"
    );
  });
  it("renders a creator populated only from the in-memory vault selection", () => {
    stageOriginCandidates([{ txHash, source: "Encrypted activity" }]);
    const html = renderOrigin(ORIGIN_CREATE_PATH);
    expect(html).toContain("Create a funds origin certificate");
    expect(html).toContain(txHash);
    expect(html).toContain("Read chain and prepare draft");
    expect(html).toContain("Sign with MetaMask");
    expect(html).toContain("Sign with Rabby");
    expect(html).toContain("dashboard-shell");
    expect(html).toMatch(/aria-label="Funds origin" aria-current="page"/);
    expect(html).toContain(
      'href="/pools/vault?environment=ethereum-mainnet&amp;asset=usdc"'
    );
    expect(html).not.toContain("Verify certificate");
    const reloaded = renderOrigin(ORIGIN_CREATE_PATH);
    expect(reloaded).toContain("Reloading this workspace clears");
    expect(reloaded).not.toContain(txHash);
  });
  it("keeps existing public links in the same dashboard with the correct creator/verifier mode", () => {
    expect(renderOrigin("/verify-origin")).toContain("Verify certificate");
    const creator = renderOrigin("/create-origin");
    expect(creator).toContain("Read chain and prepare draft");
    expect(creator).toMatch(/aria-label="Funds origin" aria-current="page"/);
    expect(creator).not.toContain("Verify certificate");
  });
});
