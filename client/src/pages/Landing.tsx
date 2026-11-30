import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { HylsiaMark } from "@/components/brand/HylsiaLogo";
import { FLAGSHIP_ASSET, FLAGSHIP_PROFILE } from "@shared/privacy/applicationPolicy";
import { NetworkMark } from "@/components/brand/NetworkMark";
import { NETWORK_TRADEMARK_LINE } from "@/components/brand/NetworkAttribution";
import {
  Check,
  ChevronDown,
  Cpu,
  Fingerprint,
  KeyRound,
  Layers,
  Lock,
  Menu,
  Wallet,
  X,
  Eye,
} from "@/components/icons";
import { SectionLink, useHashLanding } from "@/components/landing/system";
import { X_URL } from "@/components/landing/links";
import { HYL_TOKEN, PROJECT_REPOSITORY } from "@shared/projectIdentity";
import { BETA_POOL_CONTRACTS } from "@shared/privacy/publicPoolContracts";
import { profileHref } from "@/privacy/applicationProfile";
import { DUPLICATE_NOTE_RISK } from "@/privacy/safetyCopy";
import {
  APPLICATION_PROFILES,
  applicationProfileAvailable,
  applicationProfileHref,
} from "@shared/privacy/applicationProfiles";
import {
  POOL_ASSETS,
  POOL_ASSET_IDS,
  type PoolAssetId,
} from "@shared/privacy/assets";
import { networkById } from "@shared/privacy/networks";
import { SITE_DESCRIPTION, SITE_TITLE } from "@shared/siteMetadata";
import "@/components/landing/landing.css";

const NAV = [
  { id: "how-it-works", label: "How it works" },
  { id: "privacy", label: "Privacy" },
  { id: "network", label: "Networks" },
  { id: "faq", label: "FAQ" },
] as const;
const MAINNET_PROFILES = ["ethereum-mainnet", "robinhood-mainnet"] as const;
const HERO_ASSETS = ["usdc", "usdt", "usdg"] as const;

function AssetIcon({
  asset,
  size = 24,
}: {
  asset: PoolAssetId;
  size?: number;
}) {
  return (
    <img
      src={POOL_ASSETS[asset].logo}
      width={size}
      height={size}
      alt=""
      loading="lazy"
    />
  );
}

function LandingNav() {
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !nav.current?.contains(event.target))
        setOpen(false);
    };
    const wide = window.matchMedia("(min-width: 960px)");
    const resize = () => {
      if (wide.matches) setOpen(false);
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    wide.addEventListener("change", resize);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
      wide.removeEventListener("change", resize);
    };
  }, [open]);

  return (
    <header className="home-header">
      <nav
        ref={nav}
        className="home-container home-nav"
        aria-label="Main navigation"
      >
        <SectionLink
          to="top"
          className="home-brand"
          aria-label="Hylsia home"
          onNavigate={() => setOpen(false)}
        >
          <HylsiaMark size={36} />
          <span>
            hylsia<span className="home-brand-period">.</span>
          </span>
        </SectionLink>
        <div className="home-desktop-nav">
          {NAV.map(item => (
            <SectionLink key={item.id} to={item.id}>
              {item.label}
            </SectionLink>
          ))}
          <Link href="/funds-origin">Funds origin</Link>
          <Link href="/docs">Docs</Link>
          <a href={PROJECT_REPOSITORY} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </div>
        <div className="home-nav-actions">
          <Link
            href={profileHref("/pools")}
            className="home-button home-button-primary home-nav-cta"
          >
            Open app
          </Link>
          <button
            ref={trigger}
            type="button"
            className="home-menu-trigger"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="home-mobile-nav"
            onClick={() => setOpen(value => !value)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <div id="home-mobile-nav" className="home-mobile-nav" hidden={!open}>
          {NAV.map(item => (
            <SectionLink
              key={item.id}
              to={item.id}
              onNavigate={() => setOpen(false)}
            >
              {item.label}
            </SectionLink>
          ))}
          <Link href="/funds-origin" onClick={() => setOpen(false)}>
            Funds origin
          </Link>
          <Link href="/docs" onClick={() => setOpen(false)}>
            Documentation
          </Link>
          <a
            href={PROJECT_REPOSITORY}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            GitHub
          </a>
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="home-hero home-container" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <SectionLink to="network" className="home-release-label">
          <Layers />
          Ethereum USDC beta
        </SectionLink>
        <h1 id="home-title">
          Privacy for your
          <br />
          <span>next move.</span>
        </h1>
        <p className="home-hero-description">
          Deposit USDC on Ethereum. Prove a withdrawal on your device, without
          revealing which deposit it spends.
        </p>
        <div className="home-actions">
          <Link
            href={profileHref("/pools")}
            className="home-button home-button-primary"
          >
            Explore the pools
          </Link>
          <SectionLink
            to="how-it-works"
            className="home-button home-button-secondary"
          >
            How it works
          </SectionLink>
        </div>
        <p className="home-hero-note">
          Your note secrets stay local. Transactions stay public.
        </p>
        <div
          className="home-hero-assets"
          aria-label="Stablecoin logos: USDC, USDT, and USDG"
        >
          <div className="home-asset-stack">
            {HERO_ASSETS.map(asset => (
              <AssetIcon key={asset} asset={asset} size={28} />
            ))}
          </div>
          <span>USDC, USDT &amp; USDG</span>
        </div>
      </div>
      <div className="home-hero-art" aria-hidden="true">
        <div className="home-orbit home-orbit-outer" />
        <div className="home-orbit home-orbit-inner" />
        <div className="home-moon" />
        <span className="home-star home-star-one" />
        <span className="home-star home-star-two" />
        <span className="home-star home-star-three" />
        <div className="home-art-label">
          <Lock />
          <span>
            A little space
            <br />
            for your assets.
          </span>
        </div>
        <img
          className="home-fox"
          src="/hypechan/fox-full.webp"
          alt=""
          width={1233}
          height={1236}
          fetchPriority="high"
        />
        <div className="home-proof-label">
          <span className="home-proof-icon">
            <Fingerprint />
          </span>
          <span>
            <strong>Proven on your device</strong>
            <span>Verified on the chain</span>
          </span>
          <span className="home-proof-check">
            <Check />
          </span>
        </div>
      </div>
    </section>
  );
}

function NetworkStrip() {
  return (
    <div className="home-network-strip">
      <div className="home-container home-network-strip-inner">
        <p>
          Built for the assets
          <br />
          <strong>you already use.</strong>
        </p>
        <div className="home-network-strip-marks">
          {MAINNET_PROFILES.map(profile => {
            const network = networkById(APPLICATION_PROFILES[profile].chainId)!;
            return (
              <span key={profile}>
                <NetworkMark network={network} size={28} />
                {network.name.replace(" Mainnet", "")}
              </span>
            );
          })}
        </div>
        <SectionLink to="network" className="home-text-link">
          Explore networks
        </SectionLink>
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="home-section home-container"
      aria-labelledby="home-how-title"
    >
      <span id="pool" className="home-anchor" />
      <div className="home-section-heading">
        <div>
          <p className="home-eyebrow">A simpler flow</p>
          <h2 id="home-how-title">
            Your wallet is the start.
            <br />
            Your vault is the key.
          </h2>
        </div>
        <p>
          A private withdrawal starts with a note you control. Hylsia brings the
          backup, deposit and proof into one place.
        </p>
      </div>
      <ol className="home-steps">
        <li>
          <span className="home-step-icon">
            <KeyRound />
          </span>
          <h3>Create your vault</h3>
          <p>
            Set a password, save your encrypted backup and test that you can
            restore it before depositing.
          </p>
          <Link href="/docs/recovery" className="home-text-link">
            Understand recovery
          </Link>
        </li>
        <li>
          <span className="home-step-icon">
            <Layers />
          </span>
          <h3>Make a deposit</h3>
          <p>
            The beta supports Ethereum USDC and Robinhood Chain USDG. Your deposit must meet the pool’s
            confirmation and screening requirements.
          </p>
          <Link href="/docs/screening" className="home-text-link">
            Read the screening policy
          </Link>
        </li>
        <li>
          <span className="home-step-icon">
            <Fingerprint />
          </span>
          <h3>Prove and withdraw</h3>
          <p>
            Generate a proof locally and send a withdrawal to your chosen
            address. Keep any remaining balance in a change note.
          </p>
          <Link href="/docs/withdraw" className="home-text-link">
            See the withdrawal flow
          </Link>
        </li>
      </ol>
    </section>
  );
}

function Features() {
  return (
    <section
      id="proof"
      className="home-feature-section home-container"
      aria-labelledby="home-feature-title"
    >
      <div className="home-feature-intro">
        <p className="home-eyebrow">Built around your control</p>
        <h2 id="home-feature-title">
          Private by design.
          <br />
          <span>Practical by default.</span>
        </h2>
      </div>
      <div className="home-feature-grid">
        <article className="home-feature-split">
          <span className="home-feature-kicker">Flexible withdrawals</span>
          <h3>
            Take what you need.
            <br />
            Keep the rest in your vault.
          </h3>
          <p>
            Withdraw part of a note. A new change note holds the remaining
            balance, ready for a later withdrawal.
          </p>
          <div
            className="home-split-diagram"
            role="img"
            aria-label="One deposit note splits into a withdrawal to your recipient and a new change note in your vault."
          >
            <div className="home-diagram-note">
              <span className="home-diagram-icon">
                <Wallet />
              </span>
              <span>
                Your deposit note<strong>One balance. Your control.</strong>
              </span>
            </div>
            <div className="home-split-branches">
              <span />
              <span />
            </div>
            <div className="home-split-results">
              <div>
                <span className="home-diagram-caption">Withdraw</span>
                <strong>Your recipient</strong>
                <span>Public transaction</span>
              </div>
              <div>
                <span className="home-diagram-caption">Keep</span>
                <strong>New change note</strong>
                <span>Saved in your vault</span>
              </div>
            </div>
          </div>
          <Link href="/docs/withdraw" className="home-text-link">
            Explore partial withdrawals
          </Link>
        </article>
        <div className="home-feature-stack">
          <article>
            <span className="home-feature-icon">
              <Cpu />
            </span>
            <div>
              <h3>The proof happens here.</h3>
              <p>
                A dedicated browser worker builds your proof on your device.
                Your seed and note secrets stay local.
              </p>
              <div className="home-local-caption">
                <Lock />
                Local proving · Onchain verification
              </div>
            </div>
          </article>
          <article>
            <span className="home-feature-icon">
              <KeyRound />
            </span>
            <div>
              <h3>A backup with a purpose.</h3>
              <p>
                Your encrypted backup and public chain events let you rebuild
                access on another device. Test recovery before your first
                deposit.
              </p>
              <Link href="/docs/recovery" className="home-text-link">
                Get to know your vault
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section
      id="privacy"
      className="home-section home-container home-privacy"
      aria-labelledby="home-privacy-title"
    >
      <span id="visibility" className="home-anchor" />
      <div className="home-privacy-copy">
        <p className="home-eyebrow">Clear boundaries</p>
        <h2 id="home-privacy-title">
          Know what’s private.
          <br />
          <span>Know what isn’t.</span>
        </h2>
        <p>
          The proof hides which deposit a withdrawal spends. It doesn’t make the
          blockchain invisible.
        </p>
        <p>
          Privacy depends on the pool’s activity and how you use it. Timing,
          amounts or funding a recipient’s gas can still reveal connections.
        </p>
        <Link href="/docs/privacy" className="home-text-link">
          Understand the privacy model
        </Link>
      </div>
      <div className="home-privacy-panel">
        <div className="home-private-list">
          <h3>
            <Lock />
            Kept private
          </h3>
          <ul>
            <li>
              <Check />
              Your seed and note secrets
            </li>
            <li>
              <Check />
              The proof’s private witness
            </li>
            <li>
              <Check />
              Which deposit the proof spends
            </li>
          </ul>
        </div>
        <div className="home-public-list">
          <h3>
            <Eye />
            Still public
          </h3>
          <ul>
            <li>Deposit and withdrawal amounts</li>
            <li>Transaction addresses and timing</li>
            <li>Gas payments and relayer fees</li>
          </ul>
        </div>
        <p>
          Small or quiet pools offer less cover. Check privacy health in the
          app.
        </p>
      </div>
    </section>
  );
}

function FundsOriginPreview() {
  return (
    <section
      className="home-container home-section home-origin-preview"
      aria-labelledby="funds-origin-preview"
    >
      <div className="home-origin-card">
        <div className="home-origin-copy">
          <p className="home-eyebrow">
            Funds origin · Ethereum USDC
          </p>
          <h2 id="funds-origin-preview">
            A receipt for your withdrawal.
          </h2>
          <p className="home-origin-description">
            Show a verifier the public withdrawal, historical ASP acceptance and
            your recipient signature, without exporting the selected deposit or
            note secrets.
          </p>
          <p className="home-origin-note">
            Public amounts and timing can still suggest a link. This does not
            certify clean funds or prove external income.
          </p>
        </div>
        <div className="home-origin-overview">
          <ol className="home-origin-steps" aria-label="Funds origin workflow">
            {[
              ["Create a challenge", "The verifier creates a fresh request."],
              ["Share with the recipient", "The recipient returns a signed certificate."],
              ["Verify the certificate", "Check the withdrawal evidence and signature."],
            ].map(([title, description], index) => (
              <li key={title}>
                <span className="home-origin-step-number" aria-hidden>{index + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/funds-origin" className="home-button home-button-primary">
            Explore funds origin
          </Link>
          <p className="home-origin-demo-caption">Try the educational example without a wallet.</p>
        </div>
      </div>
    </section>
  );
}

function Networks() {
  return (
    <section
      id="network"
      className="home-section home-networks"
      aria-labelledby="home-network-title"
    >
      <span id="design" className="home-anchor" />
      <span id="guarantees" className="home-anchor" />
      <div className="home-container">
        <div className="home-section-heading">
          <div>
            <p className="home-eyebrow">Choose your pool</p>
            <h2 id="home-network-title">
              Familiar assets.
              <br />A little more privacy.
            </h2>
          </div>
          <p>
            Pools, balances and backups are separate for each network and asset.
            Hylsia does not bridge funds between them.
          </p>
        </div>
        <div id="status" className="home-network-grid">
          {MAINNET_PROFILES.map(profile => {
            const definition = APPLICATION_PROFILES[profile];
            const network = networkById(definition.chainId)!;
            const assets = POOL_ASSET_IDS.filter(asset =>
              applicationProfileAvailable(profile, asset)
            );
            return (
              <article className="home-network-card" key={profile}>
                <div className="home-network-card-heading">
                  <NetworkMark network={network} size={36} />
                  <div>
                    <h3>{network.name.replace(" Mainnet", "")}</h3>
                    <span>Mainnet</span>
                  </div>
                </div>
                <div
                  className="home-network-assets"
                  aria-label={`${definition.label} pool assets`}
                >
                  {assets.map(asset => (
                    <a
                      key={asset}
                      href={applicationProfileHref("/pools", profile, asset)}
                      aria-label={`Explore ${POOL_ASSETS[asset].symbol} pools on ${definition.label}`}
                    >
                      <AssetIcon asset={asset} size={28} />
                      <span>
                        <strong>{POOL_ASSETS[asset].symbol}</strong>
                        <span>{POOL_ASSETS[asset].name}</span>
                      </span>
                      <span className="home-asset-action">{profile === FLAGSHIP_PROFILE && asset === FLAGSHIP_ASSET ? "Beta pool" : "Maintenance"}</span>
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
        <div className="home-network-footnote">
          <span>Have notes in the legacy v1 pool?</span>
          <a href={applicationProfileHref("/pools", "robinhood-testnet")}>
            Recover Robinhood Testnet notes
          </a>
          <Link href="/docs/deployment">View deployment records</Link>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section
      id="faq"
      className="home-section home-container home-faq"
      aria-labelledby="home-faq-title"
    >
      <div>
        <p className="home-eyebrow">A few things to know</p>
        <h2 id="home-faq-title">
          Good questions.
          <br />
          <span>Clear answers.</span>
        </h2>
        <p>Get the full picture before your first deposit.</p>
        <Link href="/docs" className="home-text-link">
          Browse the documentation
        </Link>
      </div>
      <div className="home-faq-items">
        <details>
          <summary>
            Which networks and assets can I use?
            <ChevronDown />
          </summary>
          <div>
            <p>
              New beta deposits support USDC on Ethereum and USDG on Robinhood Chain. Other pools
              are in maintenance for new deposits. Their existing notes,
              withdrawals and public exit remain accessible under the normal
              conditions. Legacy v1 deposits are disabled because of H-01.
            </p>
            <p>
              Mainnet uses a single-operator trusted setup and is not
              independently audited.
            </p>
          </div>
        </details>
        <details>
          <summary>
            Does Hylsia make every transaction private?
            <ChevronDown />
          </summary>
          <div>
            <p>
              No. The proof hides which deposit a withdrawal spends, while
              transaction amounts, addresses and timing remain public. Pool
              size, reused wallets and gas funding can weaken privacy.
            </p>
            <Link href="/docs/privacy">Read the privacy model</Link>
          </div>
        </details>
        <details>
          <summary>
            Do I need a relayer to withdraw?
            <ChevronDown />
          </summary>
          <div>
            <p>
              Mainnet defaults to submitting with your own wallet and paying gas
              in ETH. A compatible relayer is optional when one is available.
              Funding the recipient’s gas from your depositing wallet can reveal
              a connection.
            </p>
            <p>
              Mainnet association-set publication is a manual wallet action,
              subject to the screening delay and required confirmations.
            </p>
            <Link href="/docs/withdraw">Read withdrawal requirements</Link>
          </div>
        </details>
        <details>
          <summary>
            Can I restore my vault on another device?
            <ChevronDown />
          </summary>
          <div>
            <p>
              Yes, with your encrypted backup and its password. Hylsia uses the
              backup and public chain events to rebuild notes and recoverable
              balances. Your wallet signature alone cannot restore the vault.
              Keep the correct backup for each network and asset.
            </p>
            <Link href="/docs/recovery">Follow the recovery guide</Link>
          </div>
        </details>
        <details>
          <summary>
            What risks should I understand first?
            <ChevronDown />
          </summary>
          <div>
            <p>
              The pools have not been independently audited. Screening can delay
              or exclude deposits. A public exit needs an unspent note, a valid
              proof, the original depositor wallet and gas. Stablecoin issuer
              controls can also affect transfers.
            </p>
            <p>
              The known H-01 issue applies to legacy testnet v1:{" "}
              {DUPLICATE_NOTE_RISK} Mainnet v2 uses a different note and
              nullifier design.
            </p>
            <Link href="/docs/security">Read the complete security status</Link>
          </div>
        </details>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section
      id="start"
      className="home-container home-closing"
      aria-labelledby="home-start-title"
    >
      <div className="home-closing-inner">
        <HylsiaMark size={64} />
        <p className="home-eyebrow">Your next move starts here</p>
        <h2 id="home-start-title">Make room for privacy.</h2>
        <p>
          Explore the pools. Understand the tradeoffs.
          <br />
          Keep control of your notes.
        </p>
        <div className="home-actions">
          <Link
            href={profileHref("/pools")}
            className="home-button home-button-primary"
          >
            Open the app
          </Link>
          <Link href="/docs" className="home-button home-button-secondary">
            Read the docs
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="home-footer home-container">
      <div className="home-footer-main">
        <div className="home-footer-brand">
          <SectionLink to="top" className="home-brand">
            <HylsiaMark size={32} />
            <span>
              hylsia<span className="home-brand-period">.</span>
            </span>
          </SectionLink>
          <p>
            A little more privacy.
            <br />A little more control.
          </p>
        </div>
        <nav aria-label="Product links">
          <h3>Product</h3>
          <Link href={profileHref("/pools")}>Explore pools</Link>
          <SectionLink to="how-it-works">How it works</SectionLink>
          <SectionLink to="network">Networks &amp; assets</SectionLink>
          <Link href="/funds-origin">Funds origin</Link>
        </nav>
        <nav aria-label="Resource links">
          <h3>Resources</h3>
          <Link href="/docs">Documentation</Link>
          <Link href="/docs/privacy">Privacy model</Link>
          <Link href="/docs/security">Security &amp; status</Link>
          <Link href="/docs/deployment">Contracts &amp; deployments</Link>
          <a
            href={PROJECT_REPOSITORY}
            target="_blank"
            rel="noopener noreferrer"
          >
            Source code on GitHub
          </a>
        </nav>
        <nav aria-label="Community links">
          <h3>Stay in the loop</h3>
          <a href={X_URL} target="_blank" rel="noopener noreferrer">
            Hylsia on X
          </a>
          <Link href="/docs/manifesto">Our manifesto</Link>
        </nav>
      </div>
      <div className="home-project-identity">
        <div>
          <strong>Privacy Pool contracts</strong>
          <ul className="home-pool-contracts">
            {BETA_POOL_CONTRACTS.map(({ network, asset, contractUrl }) => (
              <li key={contractUrl}>
                <a href={contractUrl} target="_blank" rel="noopener noreferrer">
                  {network.name} · {asset.symbol}
                </a>
              </li>
            ))}
            <li>
              <Link href="/docs/deployment">All deployments</Link>
            </li>
          </ul>
        </div>
        <div>
          <p>
            <strong>$HYL contract address</strong> · {HYL_TOKEN.network} · Chain{" "}
            {HYL_TOKEN.chainId}
          </p>
          <a
            href={HYL_TOKEN.explorer}
            target="_blank"
            rel="noopener noreferrer"
          >
            <code>{HYL_TOKEN.address}</code>
          </a>
          <p>
            The $HYL token address is separate from the privacy pool contracts.
          </p>
        </div>
      </div>
      <div className="home-footer-bottom">
        <span>© {new Date().getFullYear()} Hylsia</span>
        <span>Privacy pools. Not independently audited.</span>
        <SectionLink to="top">Back to top</SectionLink>
      </div>
      <p className="home-attribution">{NETWORK_TRADEMARK_LINE}</p>
    </footer>
  );
}

export default function Landing() {
  useHashLanding();
  useEffect(() => {
    const previousTitle = document.title;
    const description = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]'
    );
    const previousDescription = description?.content;
    document.title = SITE_TITLE;
    if (description) description.content = SITE_DESCRIPTION;
    return () => {
      document.title = previousTitle;
      if (description && previousDescription !== undefined)
        description.content = previousDescription;
    };
  }, []);

  return (
    <div id="top" className="landing-root landing-home dark">
      <a href="#main" className="home-skip-link">
        Skip to content
      </a>
      <LandingNav />
      <main id="main" tabIndex={-1}>
        <Hero />
        <NetworkStrip />
        <HowItWorks />
        <Features />
        <Privacy />
        <FundsOriginPreview />
        <Networks />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
