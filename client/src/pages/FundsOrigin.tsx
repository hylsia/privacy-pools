/** Public education/demo route. Selected before wallet, vault and API providers. */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { HylsiaMark } from "@/components/brand/HylsiaLogo";
import { FileCheck2, Lock, Eye } from "@/components/icons";
import {
  createOriginChallenge,
  type OriginChallenge,
} from "@shared/privacy/originCertificate";
import {
  checkDemoReceipt,
  createDemoReceipt,
  ORIGIN_DEMO_NOTICE,
} from "@shared/privacy/originDemo";
import { ORIGIN_VERIFY_PATH } from "@/areas";
import "@/components/landing/landing.css";

const action = "home-button home-button-primary";
export default function FundsOrigin() {
  const [challenge, setChallenge] = useState<OriginChallenge | null>(null);
  const [receipt, setReceipt] = useState<ReturnType<
    typeof createDemoReceipt
  > | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    document.title =
      "Funds Origin: Explain a Withdrawal, Keep Note Secrets Private | Hylsia";
  }, []);
  const generate = () => {
    setChallenge(createOriginChallenge("hylsia-educational-demo"));
    setReceipt(null);
    setMessage(
      "Challenge created locally. Keep this copy and share it directly with the recipient."
    );
  };
  return (
    <div className="landing-root origin-public dark min-h-screen">
      <a href="#origin-main" className="home-skip-link">
        Skip to content
      </a>
      <header className="home-header">
        <nav className="home-container origin-nav" aria-label="Main navigation">
          <Link href="/" className="home-brand">
            <HylsiaMark size={36} />
            <span>
              hylsia<span className="home-brand-period">.</span>
            </span>
          </Link>
          <div className="origin-nav-links">
            <Link href="/docs/funds-origin">Documentation</Link>
            <Link href={ORIGIN_VERIFY_PATH} className={action}>
              Open verifier
            </Link>
          </div>
        </nav>
      </header>
      <main
        id="origin-main"
        className="home-container origin-main"
        tabIndex={-1}
      >
        <header className="origin-hero">
          <p className="origin-eyebrow">Funds origin · Ethereum USDC</p>
          <h1>
            Explain a withdrawal.
            <br />
            <span>Keep note secrets private.</span>
          </h1>
          <p className="origin-hero-description">
            Think of it as a receipt for a private withdrawal. A verifier checks
            the public withdrawal, its historical association-set acceptance and
            the recipient’s signature, without receiving the selected deposit or
            your note secrets.
          </p>
          <div className="origin-actions">
            <a href="#demo" className={action}>
              Try the wallet-free example
            </a>
            <Link href="/docs/funds-origin" className="home-text-link">
              Read the guide
            </Link>
          </div>
        </header>
        <section className="origin-facts" aria-label="What a certificate means">
          {[
            {
              Icon: FileCheck2,
              title: "What it establishes",
              text: "A real certificate checks a historical Hylsia Ethereum USDC private withdrawal and ASP acceptance, plus a recipient EOA signature bound to the verifier’s fresh challenge.",
            },
            {
              Icon: Lock,
              title: "What stays hidden",
              text: "The certificate does not export the selected deposit, seed, note secrets or change path. Public amounts, timing and small pools may still suggest a connection.",
            },
            {
              Icon: Eye,
              title: "What stays public",
              text: "Recipient, amount, fee and transaction time remain public. This is not a guarantee of clean or legal funds, proof of salary, or a certificate of external income.",
            },
          ].map(({ Icon, title, text }) => (
            <article key={title} className="origin-fact">
              <span className="origin-fact-icon">
                <Icon aria-hidden />
              </span>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </section>
        <section id="demo" className="origin-demo" aria-labelledby="demo-title">
          <p className="origin-eyebrow">
            Interactive educational example · no wallet needed
          </p>
          <h2 id="demo-title">
            Create a challenge. Share it. Check the receipt.
          </h2>
          <p className="origin-demo-description">
            {ORIGIN_DEMO_NOTICE} Everything in this example runs locally. The
            real verifier requires a genuine certificate and explicit RPC reads.
          </p>
          <ol className="origin-demo-steps">
            <li className="origin-demo-step">
              <h3>1. Create a challenge</h3>
              <p>
                The verifier creates a random, single-use request valid for 15
                minutes.
              </p>
              <div className="origin-step-actions">
                <button type="button" className={action} onClick={generate}>
                  {challenge
                    ? "Create a fresh challenge"
                    : "Create demo challenge"}
                </button>
              </div>
            </li>
            <li className="origin-demo-step">
              <h3>2. Share with the recipient</h3>
              <p>
                In real use, share the challenge through a trusted channel. The
                recipient returns a signed certificate.
              </p>
              <div className="origin-step-actions">
                <button
                  type="button"
                  className="home-button home-button-secondary"
                  disabled={!challenge}
                  onClick={async () => {
                    if (!challenge) return;
                    try {
                      await navigator.clipboard.writeText(
                        JSON.stringify(challenge, null, 2)
                      );
                      setMessage(
                        "Demo challenge copied. Retain your own copy independently."
                      );
                    } catch {
                      setMessage(
                        "Copy unavailable. Select the challenge text below to share it."
                      );
                    }
                  }}
                >
                  Copy challenge
                </button>
                <button
                  type="button"
                  className="home-button home-button-secondary"
                  disabled={!challenge}
                  onClick={() => {
                    if (challenge) {
                      setReceipt(createDemoReceipt(challenge));
                      setMessage(
                        "Fictional receipt loaded. It has no recipient signature or chain evidence."
                      );
                    }
                  }}
                >
                  Load sample receipt
                </button>
              </div>
            </li>
            <li className="origin-demo-step">
              <h3>3. Check the sample</h3>
              <p>
                Compare the sample with your retained challenge. This
                demonstrates matching and expiry only.
              </p>
              <div className="origin-step-actions">
                <button
                  type="button"
                  className={action}
                  disabled={!receipt || !challenge}
                  onClick={() => {
                    try {
                      checkDemoReceipt(
                        receipt,
                        challenge!,
                        Math.floor(Date.now() / 1000)
                      );
                      setMessage(
                        "Walkthrough complete: the fictional receipt matches your unexpired challenge. No signature or on-chain evidence was verified."
                      );
                    } catch (error) {
                      setMessage((error as Error).message);
                    }
                  }}
                >
                  Check demo receipt
                </button>
              </div>
            </li>
          </ol>
          {challenge && (
            <details className="origin-demo-challenge">
              <summary className="cursor-pointer font-medium">
                Your locally generated challenge
              </summary>
              <pre>{JSON.stringify(challenge, null, 2)}</pre>
            </details>
          )}
          {receipt && (
            <div className="origin-receipt">
              <p className="font-semibold">Sample receipt · fictional</p>
              <dl className="origin-receipt-fields">
                <div>
                  <dt className="text-muted-foreground">Withdrawal</dt>
                  <dd>100.00 USDC</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Recipient</dt>
                  <dd>Example recipient</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    Chain / signature evidence
                  </dt>
                  <dd>Illustrated only</dd>
                </div>
              </dl>
              <p className="origin-receipt-note">
                This example cannot be used as a real Funds Origin certificate.
              </p>
            </div>
          )}
          <p className="origin-message" role="status">
            {message}
          </p>
        </section>
        <section className="origin-next">
          <h2>Use a real certificate</h2>
          <p>
            The verifier creates and retains a fresh challenge. The recipient
            creates the certificate from a confirmed withdrawal in My vault and
            signs the off-chain message. The verifier imports the returned JSON
            and independently checks it using an archival Ethereum RPC. No token
            approval or transaction is needed for the attestation.
          </p>
          <div className="origin-actions">
            <Link href={ORIGIN_VERIFY_PATH} className={action}>
              Open real verifier
            </Link>
            <Link
              href="/docs/funds-origin"
              className="home-button home-button-secondary"
            >
              Read the full guide
            </Link>
          </div>
        </section>
      </main>
      <footer className="home-container origin-footer">
        <Link href="/">Hylsia home</Link>
        <p>
          Transactions stay public. Note secrets stay local. Not independently
          audited.
        </p>
      </footer>
    </div>
  );
}
