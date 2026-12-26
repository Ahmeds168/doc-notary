import { CoinHero } from "./CoinHero.jsx";
import "./Hero.css";

/**
 * `picked` (optional) is the personalised segment from lib/personalize.js: it swaps the sub-line,
 * suggests one guide, and offers a way back to the usual page.
 */
export function Hero({ totalNotarized, picked = null, onReset }) {
  return (
    <section className="hero">
      <div className="hero__text">
        <p className="hero__eyebrow mono">PROOF OF EXISTENCE, ON-CHAIN</p>
        <h1 className="hero__headline">
          Prove a file existed,
          <br />
          unaltered, at this moment.
        </h1>
        {picked ? (
          <>
            <p className="hero__sub" data-variant={picked.id}>
              {picked.heroSub}
            </p>
            <p className="hero__guide">
              Start here: <a href={picked.guide.href}>{picked.guide.title}</a>
            </p>
          </>
        ) : (
          <p className="hero__sub">
            Notarize a document and we seal its SHA-256 fingerprint on Sepolia, giving you a
            timestamped, publicly verifiable record — without ever putting the file itself on-chain.
            Anyone can verify a file right in their browser, no upload or account needed.
          </p>
        )}
        {picked && (
          <p className="hero__picked" role="status">
            Showing examples picked for {picked.label}.{" "}
            <button type="button" className="hero__reset" onClick={onReset}>
              Show the usual page
            </button>
          </p>
        )}
        {typeof totalNotarized === "number" && (
          <p className="hero__stat mono">{totalNotarized} documents notarized so far</p>
        )}
      </div>
      <div className="hero__seal">
        <CoinHero />
      </div>
    </section>
  );
}
