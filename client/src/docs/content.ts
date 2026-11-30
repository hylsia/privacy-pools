/** Static documentation. Search runs on this data locally and never sends a query to a service. */
import {
  DUPLICATE_NOTE_RISK,
  PUBLIC_VALIDATION_STATUS,
} from "../privacy/safetyCopy";
import { APPLICATION_PROFILES } from "../../../shared/privacy/applicationProfiles";
import {
  PUBLIC_POOL_CONTRACTS,
  PUBLIC_POOL_PROFILES,
} from "../../../shared/privacy/publicPoolContracts";
import { networkById } from "../../../shared/privacy/networks";
import { HYL_TOKEN, PROJECT_REPOSITORY } from "../../../shared/projectIdentity";

const MAINNET_POOLS = PUBLIC_POOL_CONTRACTS.filter(
  pool => !pool.network.chain.testnet
);
const CONTRACT_SOURCES = [
  ...new Map(
    MAINNET_POOLS.flatMap(pool =>
      [
        {
          address: pool.deployment.pool,
          role: pool.asset.symbol + " privacy pool",
        },
        {
          address: pool.deployment.withdrawVerifier,
          role: "Withdrawal verifier",
        },
        {
          address: pool.deployment.commitmentVerifier,
          role: "Commitment verifier",
        },
        ...(pool.deployment.libraries ?? []).map(library => ({
          address: library.address,
          role: library.name,
        })),
      ].map(
        contract =>
          [
            `${pool.network.chainId}:${contract.address.toLowerCase()}`,
            {
              ...contract,
              chainId: pool.network.chainId,
              network: pool.label,
              explorer: pool.sourceExplorer,
            },
          ] as const
      )
    )
  ).values(),
];
const TESTNET_POOL = PUBLIC_POOL_CONTRACTS.find(
  pool => pool.profile === "robinhood-testnet"
)!;
export const DOCS_SCOPE =
  "Experimental mainnet and testnet pools. Single-operator mainnet trusted setup. Not independently audited.";

type DocCell = string | { text: string; href: string };
export type DocBlock =
  | { kind: "text"; text: string }
  | { kind: "callout"; tone: "note" | "warning"; title: string; text: string }
  | { kind: "list" | "steps"; items: { title: string; text: string }[] }
  | { kind: "table"; headings: string[]; rows: DocCell[][] }
  | {
      kind: "cards";
      items: {
        title: string;
        text: string;
        href: string;
        icon: "book" | "shield" | "key" | "pool";
      }[];
    }
  | { kind: "flow" }
  | { kind: "quote"; text: string; caption: string };
export interface DocSection {
  id: string;
  title: string;
  blocks: DocBlock[];
}
export interface DocPage {
  slug: string;
  group: string;
  title: string;
  description: string;
  readTime: number;
  reviewed?: string;
  sections: DocSection[];
}
const text = (value: string): DocBlock => ({ kind: "text", text: value });
const note = (title: string, value: string, warning = false): DocBlock => ({
  kind: "callout",
  tone: warning ? "warning" : "note",
  title,
  text: value,
});
export const DOCS_REVIEW_DATE = "29 November 2026";
const TESTNET_REVIEW_DATE = "19 November 2026";

export const DOC_PAGES: DocPage[] = [
  {
    slug: "introduction",
    group: "Start here",
    title: "Welcome to Hylsia",
    readTime: 4,
    description:
      "A shared pool. A private connection. A clear account of what you can trust.",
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
          { kind: "flow" },
        ],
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
            "Experimental pools · understand the trust model",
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
                icon: "book",
              },
              {
                title: "Understand the safety limits",
                text: "The mainnet trust model, the legacy testnet issue, and the limits of local verification.",
                href: "/docs/security",
                icon: "shield",
              },
              {
                title: "Learn the deposit flow",
                text: "A vault, a verified backup, and the wait for root inclusion.",
                href: "/docs/deposit",
                icon: "pool",
              },
              {
                title: "Explore Funds Origin",
                text: "A withdrawal receipt, its privacy boundaries, and a wallet-free educational example.",
                href: "/docs/funds-origin",
                icon: "shield",
              },
              {
                title: "Protect your recovery",
                text: "What your backup restores and how to find a change note.",
                href: "/docs/recovery",
                icon: "key",
              },
            ],
          },
        ],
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
                text: "An ordinary token or ETH transfer directly connects the sending and receiving addresses. Hylsia routes deposits through a shared pool and verifies withdrawals with a zero-knowledge proof that does not identify the deposit being spent.",
              },
              {
                title: "Gas funding can reconnect separate wallets",
                text: "Funding a fresh address from an existing wallet creates a public connection. A Hylsia relayer can submit the withdrawal and pay gas for a quoted fee, so the recipient does not need a separate gas-funding transfer. Paying your own gas makes the gas payer visible.",
              },
              {
                title: "Private withdrawals still need verifiable rules",
                text: "The pool must verify ownership, prevent double spending and check eligibility without receiving the user's note secrets. Hylsia generates proofs on the user's device and checks membership in a published association set. Its screening policy is managed by the operator; inclusion is not a certification of funds or legal clearance.",
              },
              {
                title: "Browser data loss can put private notes out of reach",
                text: "Reconnecting a wallet does not restore note secrets. Hylsia provides an encrypted seed backup and requires backup verification before depositing. With the backup and its password, the owner can reconstruct notes and change from public chain data; the backup does not preserve the complete local activity log.",
              },
            ],
          },
          text(
            "The privacy benefit depends on the pool's use. Deposit and withdrawal amounts, addresses and timestamps remain public. A pool with only one deposit offers little cover, and distinctive amounts or close timing can still suggest a connection."
          ),
        ],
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
                "Native ETH pools on Ethereum and Robinhood Chain mainnet, with a separate testnet v1 pool.",
              ],
              [
                "USDG and USDC",
                "USDG pools on Ethereum and Robinhood Chain mainnet; USDC on Ethereum. Token pools are separate from native ETH pools.",
              ],
              [
                "Robinhood Chain Testnet",
                "Chain ID 46630. Testnet ETH only; its legacy v1 notes and backup format are separate from mainnet v2.",
              ],
              [
                "Private and partial withdrawals",
                "Withdraw a full note or keep the remainder as a change note.",
              ],
              [
                "Recovery and public exit",
                "Restore notes from a seed backup, or publicly exit an unspent note with its proof and original depositor wallet.",
              ],
            ],
          },
          text(
            "Use the network and asset menus above the dashboard to choose a pool. Switching locks the open vault and reloads the application profile; it does not bridge or swap funds. Each network and asset has its own pool and anonymity set. Shielded transfers, payment links and bridging are outside the current application."
          ),
        ],
      },
    ],
  },
  {
    slug: "manifesto",
    group: "Start here",
    title: "The Hylsia manifesto",
    readTime: 3,
    description:
      "Privacy should be understandable, recoverable, and honest about its limits.",
    sections: [
      {
        id: "a-private-connection",
        title: "A public ledger should leave room for privacy",
        blocks: [
          {
            kind: "quote",
            text: "You should be able to prove that a withdrawal is valid without publishing which deposit it came from.",
            caption: "The principle behind Hylsia",
          },
          text(
            "A transparent ledger makes it possible to verify transactions together. It also makes financial relationships unusually easy to trace. Hylsia explores a narrower disclosure: prove ownership, value conservation and membership in an association set, while keeping the deposit-to-withdrawal connection out of the proof."
          ),
        ],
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
                text: "Create proofs on the device. Keep the seed, note secrets and witness out of service requests. Encrypt the vault, activity log and reservations at rest.",
              },
              {
                title: "Make trust visible",
                text: "Explain who controls screening and publishing, what a relayer can observe, and how metadata can support inference. A proof does not make the surrounding system invisible.",
              },
              {
                title: "Keep an independent exit",
                text: "The public exit does not require ASP approval or a relayer. It still requires an unspent note, its proof, the original depositor wallet and gas. Known implementation issues must be disclosed when they break these assumptions.",
              },
              {
                title: "Treat recovery as part of ownership",
                text: "A verified backup should let the owner reconstruct notes and change from public chain data. Wallet access alone is not a backup for note secrets.",
              },
              {
                title: "Earn claims with evidence",
                text: "A deployed contract is not a completed user journey. Local tests are not an audit. A privacy estimate is not a guarantee or a count of independent people.",
              },
            ],
          },
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "deposit",
    group: "Using the pool",
    title: "Make a deposit",
    readTime: 4,
    description:
      "Create a vault, verify its backup, and understand when a deposit can leave privately.",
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
          ),
        ],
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
                icon: "key",
              },
            ],
          },
          {
            kind: "steps",
            items: [
              {
                title: "Create or unlock your vault",
                text: "Open My vault, choose Create vault or Unlock, and use a vault password separate from your wallet password. The vault stores an encrypted seed that derives your note secrets.",
              },
              {
                title: "Export and verify the backup",
                text: "In the Deposit tab, choose Export backup and re-import the file to verify it before depositing. Backup & recovery (Backup on compact screens) holds the recovery controls. Your wallet cannot recreate a lost seed.",
              },
              {
                title: "Choose an amount and the correct network",
                text: "Select Ethereum/USDC or Robinhood Chain/USDG. Enter a positive amount up to 100 of the selected token with up to 6 decimals, subject to the contract minimum, wallet balance and remaining beta capacity. 50 and 100 are quick choices. Each pool has its own 1,000-token soft balance cap; direct transactions and concurrent deposits can exceed it. Suggested amounts do not guarantee privacy. Switching profiles does not move your funds.",
              },
              {
                title: "Confirm in your wallet",
                text: "The app requests a finite token allowance for USDC equal to the entered amount if the existing allowance is insufficient, then requests the deposit. Token approval alone does not deposit funds. Both transactions use ETH for gas on Ethereum. Keep the tab available and check receipts if a response is interrupted.",
              },
              {
                title: "Wait for eligibility and inclusion",
                text: "A confirmed deposit becomes eligible after the policy delay. Private withdrawal becomes available only after a published root includes its deposit label and the app verifies that root.",
              },
            ],
          },
        ],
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
          ),
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "withdraw",
    group: "Using the pool",
    title: "Withdraw privately",
    readTime: 4,
    description:
      "Spend an included note, choose how to pay gas, and keep track of the change.",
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
          ),
        ],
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
                text: "Open My vault and choose Withdraw, then select an unspent note. The app checks the newest published root and holds back notes that are waiting, excluded or announced for removal.",
              },
              {
                title: "Review amount, recipient and the privacy estimate",
                text: "The amount is the total leaving the pool in the selected asset, including any relayer fee. A USDG or USDC withdrawal and its fee are token amounts; gas is paid separately in ETH. The Strong label is an estimate from the app's model, not a guarantee.",
              },
              {
                title: "Choose the relayer or pay your own gas",
                text: "Mainnet defaults to Pay your own gas (from my wallet); Via relayer is optional when a compatible service is available. Testnet labels its relayer route recommended. Select a relayer in Connection settings, not in the network menu. The choice stays fixed for the operation. Self-paid gas has no relayer fee but exposes the submitting wallet and requires ETH on that chain, including for token withdrawals.",
              },
              {
                title: "Generate the proof on this device",
                text: "Proving runs in a dedicated worker on this device. Public proving files may be reused from a persistent cache, with their size and hash checked against the selected release's manifest before use. If storage is unavailable, the app downloads and verifies the files. If a quote expires while proving, review a fresh quote and try again; the app does not silently raise your fee.",
              },
              {
                title: "Check the receipt and resync",
                text: "Verify the recipient payout, spent status and remaining note balance. A timeout is an unknown outcome until the chain confirms what happened.",
              },
            ],
          },
        ],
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
              ["Change note remains", "0.600 ETH"],
            ],
          },
          text(
            "The 0.5% fee above is illustrative, not a promise about the selected relayer. The website calculates the current fee as the greater of its percentage fee and minimum fee, and refuses an increase beyond the amount you approved."
          ),
          text(
            "The same accounting applies to USDG and USDC in their token units. A self-paid withdrawal has no relayer fee; the submitting wallet separately pays ETH gas. A stablecoin note is never converted to ETH by withdrawing it."
          ),
          text(
            "The old note is spent. The remaining value becomes a new commitment with fresh derived secrets and the same original deposit label. Its screening status and original depositor rights follow that label. Your seed backup can reconstruct the change note from the chain."
          ),
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "funds-origin",
    group: "Using the pool",
    title: "Funds Origin",
    readTime: 5,
    description:
      "Explain an Ethereum USDC private withdrawal without exporting the selected deposit or note secrets.",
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
                icon: "book",
              },
            ],
          },
        ],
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
                text: "Open Funds Origin as the verifier, enter an agreed verifier identity, and create a random challenge valid for 15 minutes. Keep an independent copy. Do not derive the expected challenge from the returned certificate.",
              },
              {
                title: "2. Share directly with the recipient",
                text: "Send the challenge over an authenticated channel. The recipient opens My vault, selects a confirmed Ethereum USDC private withdrawal, reads its chain evidence, imports your challenge and explicitly signs the off-chain EIP-712 attestation with the recipient wallet. No token approval or transaction is requested.",
              },
              {
                title: "3. Verify the returned JSON",
                text: "Retain your challenge, import the recipient-signed certificate, select an independent archival Ethereum RPC in advanced settings, acknowledge the RPC notice and verify. Historical chain checks, signature, challenge matching and expiry must pass. A PDF alone is not proof.",
              },
            ],
          },
          {
            kind: "cards",
            items: [
              {
                title: "Open the real verifier",
                text: "Create a challenge or verify a genuine certificate locally.",
                href: "/pools/funds-origin",
                icon: "shield",
              },
            ],
          },
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "recovery",
    group: "Using the pool",
    title: "Backup & recovery",
    readTime: 4,
    description:
      "Your seed restores the notes. Your wallet and your local activity history are separate things.",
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
              "Not automatically included",
            ],
            rows: [
              [
                "Notes derived from the seed",
                "The original depositing wallet's keys",
              ],
              [
                "Spent status and recoverable balance",
                "The complete local activity log",
              ],
              [
                "Change notes after partial withdrawals",
                "A wallet request whose chain outcome is still unknown",
              ],
            ],
          },
          note(
            "Both the file and its password matter",
            "Wallet access does not replace the vault seed. Keep the verified backup and its password accessible to you, without placing decrypted secrets in screenshots, browser logs or support requests.",
            true
          ),
        ],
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
                text: "Check pending deposits and transaction receipts in the original profile. A closed tab or timeout does not cancel an already submitted transaction.",
              },
              {
                title: "Import the verified backup",
                text: "Open My vault in a fresh profile, use Restore from a backup, select the file and enter its vault password, then choose Restore. On a device with an existing locked vault the form says Restore a different backup and replaces that vault. For legacy testnet v1, avoid concurrent same-backup deposits.",
              },
              {
                title: "Allow a complete chain sync",
                text: "The app reconstructs deposits, spends and change notes. When a supported checkpoint is used, it is verified against the chain; otherwise the app reads full history. V2 recovery uses public recovery nonces and complete validated events.",
              },
              {
                title: "Check the recovered value",
                text: "After a partial withdrawal, the original note should be spent and a change note should hold the remainder. Compare the balance and transactions before taking another action.",
              },
            ],
          },
        ],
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
          ),
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "ragequit",
    group: "Using the pool",
    title: "Ragequit: the public exit",
    readTime: 3,
    description:
      "An exit independent of screening approval, with an explicit privacy tradeoff.",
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
                text: "You need the note secrets recovered from the vault seed. A note already consumed by a full or partial withdrawal cannot be exited again.",
              },
              {
                title: "The original depositor wallet",
                text: "The caller must control the wallet that deposited under the note's original label. A new receiving wallet cannot claim that right.",
              },
              {
                title: "ETH on the note's network for gas",
                text: "The depositor pays gas in ETH on the original chain. Use testnet ETH only for a testnet note. A token pool returns its selected token; it still requires ETH for gas. A relayer is not used for this path.",
              },
            ],
          },
        ],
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
          ),
        ],
      },
      {
        id: "known-exception",
        title: "Legacy testnet v1: the reuse exception",
        blocks: [
          text(
            `In legacy testnet v1, ${DUPLICATE_NOTE_RISK} A valid ownership proof cannot bypass that spent-nullifier check. Mainnet v2 binds spend nullifiers to deposit labels, so the v1 shared-nullifier failure is not its spend rule. This distinction does not remove the setup, issuer, or operational risks of v2.`
          ),
        ],
      },
    ],
  },
  {
    slug: "screening",
    group: "Understanding privacy",
    title: "Screening & root inclusion",
    readTime: 4,
    description:
      "Eligibility, inclusion and exclusion are different states. The contract's history matters too.",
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
            "On mainnet, the designated ASP publisher connects its own wallet and uses ASP publisher → Publish eligibility root in My vault. The app checks the proposed set and simulates the operation before requesting a signature. The depositor does not gain publisher rights by connecting a wallet, and an elapsed delay cannot publish a root by itself."
          ),
        ],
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
                text: "The deposit is visible on-chain, with its block time and label.",
              },
              {
                title: "Eligible after the delay",
                text: "The registered pools use a one-hour delay from block time, with 12 confirmations on Ethereum and 1 on Robinhood mainnet or testnet. Check the live policy for configured values. An excluded deposit is not admitted merely because time passed.",
              },
              {
                title: "Included in a published root",
                text: "The publisher must post a root containing the deposit. Mainnet uses wallet-approved publication by the ASP publisher, without a promised periodic schedule. A configured testnet periodic publisher can provide an estimate, but never a withdrawal deadline guarantee.",
              },
              {
                title: "Verified by the app",
                text: "The app checks the root and note membership before starting private withdrawal. Eligibility alone is not enough.",
              },
            ],
          },
        ],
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
                "The newest association set does not contain the deposit label.",
              ],
              [
                "Refused by the app or relayer",
                "Hylsia's app holds the note back; its relayer refuses older offending roots. Announced removal can hold the app even before the new root is mined.",
              ],
              [
                "Evicted from every accepted root",
                "The contract no longer accepts any old root that still contains the label.",
              ],
            ],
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
                icon: "book",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "privacy",
    group: "Understanding privacy",
    title: "Privacy & trust",
    readTime: 4,
    description:
      "What is hidden by the proof, what stays public, and which parties you rely on.",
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
                "Public on the chain.",
              ],
              [
                "The original note spent by a private withdrawal",
                "Not explicitly identified by the proof. Correlation and inference remain possible.",
              ],
              [
                "Seed, note secrets and witness",
                "Used locally for proof generation; not sent explicitly to services by the app.",
              ],
              [
                "A ragequit's original deposit label",
                "Public; can also connect earlier partial withdrawals.",
              ],
              [
                "IP, RPC access and retry behavior",
                "Visible to the services involved; can narrow the plausible set.",
              ],
            ],
          },
        ],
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
          ),
        ],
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
                text: "The owner controls administrative parameters and can stop new deposits. The publisher controls association roots. Neither role is designed to redirect a proof-authorized payout. Screening still affects private-path access.",
              },
              {
                title: "Relayer",
                text: "It sees the submitted proof and public withdrawal parameters, along with request metadata. It can delay or refuse a request; payout terms are bound to the proof.",
              },
              {
                title: "RPC and website",
                text: "The RPC supplies public events and chain state. The website serves the application and proving files. Manifest integrity checks do not replace trusting the application code you load.",
              },
              {
                title: "Trusted setup",
                text: "Mainnet v2 uses final keys from a single operator under exact owner-authorized release packages. It is not an independently contributed ceremony or an independent audit. Legacy testnet v1 retains its frozen development setup. Artifact integrity confirms a package's identity, not its security.",
              },
              {
                title: "Stablecoin issuer",
                text: "A USDG or USDC issuer may freeze addresses, pause transfers or upgrade its token. These controls are outside the pool and can prevent both private payouts and public exits. The pool rejects transfers that do not move the exact intended amount.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: "security",
    group: "Project",
    title: "Security & status",
    readTime: 5,
    description:
      "The deployed protocols, their trust assumptions, and the difference between verification and a public user journey.",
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
                "Deployed on Ethereum and Robinhood Chain mainnet. Final keys from one operator; wallet-approved ASP publication; self-paid withdrawals by default.",
              ],
              [
                "ERC-20 v2",
                "USDG on both mainnets and USDC on Ethereum. Same single-operator setup model, with additional token issuer and transfer risks.",
              ],
              [
                "Legacy testnet v1",
                "Robinhood Chain Testnet, using its frozen development setup. The H-01 shared-nullifier issue remains open for this protocol.",
              ],
            ],
          },
          note(
            "H-01 applies to legacy testnet v1",
            `Two v1 deposits that reuse a note precommitment can share a spend nullifier. ${DUPLICATE_NOTE_RISK} This was reproduced with real proofs. Use one depositing profile per backup and close old-build tabs for controlled v1 testing; that mitigation does not fix the protocol.`,
            true
          ),
          text(
            "Mainnet v2 uses random public recovery nonces and binds each spend nullifier to its deposit label. Reusing secrets across distinct labels therefore does not invoke the v1 shared-nullifier rule. Reusing a nonce or precommitment can still link deposits publicly, and the v2 design still needs independent review."
          ),
        ],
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
          ),
        ],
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
                "516 application tests, 40 contract regressions and a two-network local Anvil flow were recorded. That same review reproduced H-01; passing tests did not close it.",
              ],
              [
                "Native ETH v2 acceptance",
                "Local real-proof checks cover deposits, partial and full spends, label-bound nullifiers, recovery and public exits. The final packages and deployed contracts have separate recorded identities.",
              ],
              [
                "Stablecoin v2 acceptance, 23 November",
                "Token accounting, final-key proofs, malformed public inputs, authenticated recovery and local issuer-token fork tests were recorded. Fork tests do not broadcast mainnet user transactions.",
              ],
              [
                "Artifact and runtime checks",
                "Release records bind pool, chain, token, verifiers and manifest hashes. Matching a package establishes identity and consistency, not an independent security assessment.",
              ],
            ],
          },
        ],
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
                text: "The mainnet setup has one operator. Local proof and contract tests do not establish independent ceremony participation or an independent audit.",
              },
              {
                title: "Public wallet and recovery journeys",
                text: "A deployment receipt is not evidence of a completed public deposit, inclusion, withdrawal and recovery journey. Check actual receipts and balances on the selected network; do not infer these outcomes from local Anvil tests.",
              },
              {
                title: "Hosted app and operator availability",
                text: "The deployed website must serve a matching client, server and proving package. Root publication, relayer availability and RPC history remain operational requirements; a local build does not verify a live host.",
              },
              {
                title: "Browser and mobile behavior",
                text: "Proof performance, wallet interruptions, encrypted storage and RPC failures require validation on targeted devices. A refreshed UI does not establish that validation.",
              },
            ],
          },
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "deployment",
    group: "Project",
    title: "Networks, assets & deployments",
    readTime: 5,
    reviewed: "30 November 2026",
    description:
      "The pools available in the application, drawn from the same release records and asset checks as its selectors.",
    sections: [
      {
        id: "mainnet-preparation",
        title: "Recorded mainnet privacy pools",
        blocks: [
          {
            kind: "table",
            headings: [
              "Network and asset",
              "Privacy Pool contract",
              "Protocol",
              "App deposits",
            ],
            rows: MAINNET_POOLS.map(pool => [
              pool.label + " · " + pool.asset.symbol,
              { text: pool.deployment.pool, href: pool.contractUrl },
              pool.protocol,
              pool.depositPolicy.allowed
                ? "Beta deposits open"
                : "New deposits disabled",
            ]),
          },
          text(
            "These are committed deployment records for exact owner-authorized releases. They establish the recorded pool identity, not a live report of publisher or relayer readiness. Native ETH and stablecoin pools use separately identified packages and are not independently audited."
          ),
          {
            kind: "cards",
            items: MAINNET_POOLS.map(pool => ({
              title: pool.label + " · " + pool.asset.symbol,
              text: "Inspect this pool's public transactions and contract on the network explorer.",
              href:
                pool.network.explorer!.url + "/address/" + pool.deployment.pool,
              icon: "pool" as const,
            })),
          },
        ],
      },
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
              "Confirmations",
            ],
            rows: PUBLIC_POOL_PROFILES.map(profile => {
              const info = APPLICATION_PROFILES[profile];
              const network = networkById(info.chainId)!;
              return [
                info.label,
                String(info.chainId),
                PUBLIC_POOL_CONTRACTS.filter(pool => pool.profile === profile)
                  .map(pool => pool.asset.symbol)
                  .join(", "),
                String(network.aspConfirmations),
              ];
            }),
          },
          text(
            "Choose the network and asset above the dashboard before depositing or restoring. Each pool has its own note scope, balance and anonymity set. The matching address on two chains does not identify the same funds, and balances are not combined across application profiles."
          ),
          note(
            "Application selection is separate from wallet approval",
            "Switching locks the open vault and reloads the profile. Choosing an asset only offered elsewhere, such as USDC from Robinhood, opens the supported network. It does not bridge assets. Your wallet must separately approve a network change or transaction."
          ),
        ],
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
                `${HYL_TOKEN.network} mainnet · Chain ${HYL_TOKEN.chainId}`,
              ],
              ["$HYL contract address", HYL_TOKEN.address],
            ],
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
                icon: "book",
              },
              {
                title: "$HYL contract on Robinhood Chain",
                text: HYL_TOKEN.address,
                href: HYL_TOKEN.explorer,
                icon: "book",
              },
            ],
          },
        ],
      },
      {
        id: "verified-contract-source",
        title: "Contract source and explorer links",
        blocks: [
          text(
            "On 30 November 2026, Ethereum Blockscout reported full source verification for all three Ethereum Privacy Pool contracts. Robinhood Chain Blockscout reported exact source matches for its ETH and USDG Privacy Pool contracts. Sourcify also reported exact deployed runtime matches for both Robinhood Chain mainnet pools. The contract tabs below show each explorer’s current record."
          ),
          {
            kind: "cards",
            items: CONTRACT_SOURCES.map(contract => ({
              title: `${contract.network} · ${contract.role}`,
              text: contract.address,
              href: `${contract.explorer}/address/${contract.address}?tab=contract`,
              icon: "book" as const,
            })),
          },
          {
            kind: "cards",
            items: MAINNET_POOLS.map(pool => ({
              title: `${pool.label} · ${pool.asset.symbol} source on Sourcify`,
              text: "Inspect the public source verification record for this exact chain and pool address.",
              href: `https://repo.sourcify.dev/${pool.network.chainId}/${pool.deployment.pool}`,
              icon: "book" as const,
            })),
          },
        ],
      },
      {
        id: "contracts",
        title: "Issuer tokens and pool identity",
        blocks: [
          {
            kind: "table",
            headings: ["Network and token", "Issuer token address", "Decimals"],
            rows: MAINNET_POOLS.filter(pool => pool.asset.kind === "erc20").map(
              pool => [
                pool.label + " · " + pool.asset.symbol,
                pool.deployment.asset!,
                String(pool.asset.decimals),
              ]
            ),
          },
          text(
            "The issuer token address is not the privacy pool address. Each token pool holds one immutable asset, and its note scope binds the pool address, chain ID and token address. USDG and USDC use 6 decimals; native ETH uses 18. ETH is required for gas on the selected chain even when the pool holds a stablecoin."
          ),
          text(
            "Pool pages show the selected pool and its contract details. The proving package must match that pool's protocol, release identity, manifest and verifier keys. Changing a file name, token symbol or network setting cannot convert one release into another."
          ),
        ],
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
              [
                "Privacy Pool contract",
                {
                  text: TESTNET_POOL.deployment.pool,
                  href: TESTNET_POOL.contractUrl,
                },
              ],
              [
                "Pool source verification",
                "Fully verified on Robinhood Chain Testnet Blockscout on 30 November 2026.",
              ],
              [
                "App deposits",
                TESTNET_POOL.depositPolicy.allowed
                  ? "Open"
                  : "New deposits disabled",
              ],
              ["Withdraw verifier", TESTNET_POOL.deployment.withdrawVerifier],
              [
                "Commitment verifier",
                TESTNET_POOL.deployment.commitmentVerifier,
              ],
              ["Protocol", TESTNET_POOL.protocol],
            ],
          },
          note(
            "V1 keeps its existing limitations",
            "The frozen testnet setup and notes are not migrated by selecting a mainnet profile. H-01 remains open on v1. Testnet ETH and notes cannot be used as mainnet funds, and testnet backups are not mainnet v2 backups.",
            true
          ),
        ],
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
          ),
        ],
      },
    ],
  },
  {
    slug: "stealth",
    group: "Privacy tools",
    title: "Hylsia Stealth",
    description:
      "Ethereum USDC and Robinhood USDG receive links, scoped encrypted backups, local discovery and transfers.",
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
          ),
        ],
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
                text: "Select the network and token, then choose a direct HTTPS archive RPC and explicitly approve public reads. Creation verifies chain ID, finalized checkpoint, the canonical announcer's pinned runtime and token decimals before recording a scan start block.",
              },
              {
                title: "Create locally",
                text: "Use a password of at least 12 characters. A random 32-byte seed derives independent spending and viewing keys using HKDF-SHA256 with Hylsia's versioned domain. Your seed and inbox are encrypted using AES-256-GCM and PBKDF2-SHA256 with 600,000 iterations, a random salt and fresh IV for every write.",
              },
              {
                title: "Export and verify",
                text: "Download the encrypted stealth backup, then re-import it and enter the password to verify recovery. Only then does the receive link and its locally generated QR appear. Keep an updated backup in a private location; the password cannot be reset. Each network has a separate profile, checkpoint and transfer journal. Switching networks locks the old profile. Legacy Ethereum backups remain supported; Robinhood backups authenticate their scope and cannot be imported into Ethereum. Unlock an existing profile to preserve its latest journal instead of overwriting it with an older backup.",
              },
            ],
          },
          note(
            "Two independent backups",
            "A pool-note backup cannot restore stealth keys, and a stealth backup cannot restore pool notes. Losing the stealth seed or its password can permanently lose received funds. Refresh your encrypted backup after receiving payments or sending transfers. The public payment recovery file is not a seed backup.",
            true
          ),
        ],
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
          ),
        ],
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
          ),
        ],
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
          ),
        ],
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
                icon: "key",
              },
              {
                title: "ERC-5564",
                text: "Read the Ethereum stealth-address standard.",
                href: "https://eips.ethereum.org/EIPS/eip-5564",
                icon: "book",
              },
              {
                title: "ERC-6538",
                text: "Public meta-address registry standard. Registration is not required or integrated in this version.",
                href: "https://eips.ethereum.org/EIPS/eip-6538",
                icon: "book",
              },
            ],
          },
        ],
      },
    ],
  },
];

DOC_PAGES.push({
  slug: "monero", group: "Use Hylsia", title: "Monero · Native XMR", readTime: 5,
  description: "Create, restore, receive and send native XMR with a wallet in your browser.",
  sections: [{ id: "browser-wallet", title: "Your Monero wallet, in your browser", blocks: [
    text("Monero has its own chain, wallet and backup. Open /pools/monero for native XMR. Your existing Ethereum USDC stealth profile, EVM wallet and pool notes remain separate. There is no automatic conversion between XMR and ETH, USDC or USDG."),
    { kind: "steps", items: [
      { title: "Select your network and node", text: "Open /pools/monero on the HTTPS Hylsia site. Mainnet uses real XMR; stagenet and testnet require their own endpoints. Approve a trusted HTTPS daemon with browser CORS access. The selected node can observe your IP, request timing and broadcasts. No node request runs merely from opening the page." },
      { title: "Create or restore a wallet", text: "Use a password of at least 12 characters to create a software wallet in this browser. You can instead import an encrypted Hylsia Monero backup, or restore a standard recovery phrase with a block height before its first payment. Scanning from zero can take a long time. Wallet keys and signing stay on your device." },
      { title: "Export and verify your backup", text: "Download the encrypted wallet backup, save it outside this browser, then import that saved file and verify its password. Hylsia checks that its native wallet files recover the same address. Receiving and sending stay disabled until this succeeds. A lost password or deleted browser data without a backup can lose access to funds." },
      { title: "Receive XMR", text: "Create a fresh receiving subaddress. Copy it or show its locally generated QR. The wallet persists this address. Only native XMR on the displayed network belongs here." },
      { title: "Review and send", text: "Enter the full Monero address and an amount with at most 12 decimal places. Review prepares a signed transaction without broadcasting. Check the recipient, network, amount and fee, then explicitly confirm within two minutes. Ordinary synced spending wallets are supported; hardware, multisig and watch-only signing are outside this version." },
      { title: "Synchronize and recover uncertain sends", text: "Synchronize explicitly to discover payments; long scans save in batches, so continue until the wallet reaches the node height. Before broadcasting, the exact signed transaction is encrypted and committed to browser storage. A lost response or page reload retains its journal. Reconcile the hash, recipient, amount and fee with at least ten confirmations, or a proven confirmed input conflict. Explicit rebroadcast sends identical metadata." },
    ] },
    note("Keep an updated encrypted backup", "The browser stores encrypted native wallet files and its outgoing journal using AES-GCM. Export a fresh backup after payments, and retain its password separately. An old backup may omit later payment records. Existing profiles cannot be overwritten by an old file. Avoid concurrent spending in other browsers or wallet software; the tab lock protects only this origin. Hylsia pool and Stealth backups cannot recover XMR."),
    text("Lock the wallet when finished; five idle minutes also discard its unlocked worker. The public Hylsia backend holds no wallet keys or credentials. A malicious site, unlocked browser or untrusted node can still harm funds or privacy. This integration has not received an independent security audit, and real-money mainnet spending is outside its offline regtest coverage."),
    text("Advanced users can keep using the separate local Wallet RPC companion at /pools/monero/local. Configure config/monero.env.example, then run npm run build and npm run monero:local. It accepts only its own loopback origin. Full production node configuration and local companion commands are in docs/privacy-pools/monero.md in the repository."),
    { kind: "cards", items: [
      { title: "Open Monero", text: "Create or open your browser XMR wallet.", href: "/pools/monero", icon: "key" },
      { title: "Official Wallet RPC reference", text: "Read the Monero project's API and authentication documentation.", href: "https://docs.getmonero.org/rpc-library/wallet-rpc/", icon: "book" },
    ] },
  ] }],
});

export const DOC_GROUPS = [...new Set(DOC_PAGES.map(page => page.group))];
export const docHref = (slug: string) =>
  slug === "introduction" ? "/docs" : `/docs/${slug}`;
export function docForPath(path: string): DocPage | undefined {
  const clean = path.replace(/\/+$/, "");
  if (clean === "/docs") return DOC_PAGES[0];
  return DOC_PAGES.find(page => clean === `/docs/${page.slug}`);
}
function blockText(block: DocBlock): string {
  if (block.kind === "flow")
    return "Deposit Prove Withdraw zero knowledge proof";
  if (block.kind === "table")
    return [
      ...block.headings,
      ...block.rows
        .flat()
        .map(cell => (typeof cell === "string" ? cell : cell.text)),
    ].join(" ");
  if ("items" in block)
    return block.items.map(item => `${item.title} ${item.text}`).join(" ");
  return `${"title" in block ? block.title : ""} ${block.text}`;
}
export function searchDocs(
  query: string
): { page: DocPage; section?: DocSection; href: string; excerpt: string }[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length)
    return DOC_PAGES.slice(0, 6).map(page => ({
      page,
      href: docHref(page.slug),
      excerpt: page.description,
    }));
  return DOC_PAGES.flatMap(page => {
    const header = `${page.title} ${page.description}`.toLowerCase();
    if (words.every(word => header.includes(word)))
      return [{ page, href: docHref(page.slug), excerpt: page.description }];
    const section = page.sections.find(section =>
      words.every(word =>
        `${page.title} ${section.title} ${section.blocks.map(blockText).join(" ")}`
          .toLowerCase()
          .includes(word)
      )
    );
    return section
      ? [
          {
            page,
            section,
            href: `${docHref(page.slug)}#${section.id}`,
            excerpt: section.title,
          },
        ]
      : [];
  });
}
