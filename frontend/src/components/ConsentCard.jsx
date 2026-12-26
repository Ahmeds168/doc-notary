import { CHOICES } from "../lib/personalize.js";
import "./ConsentCard.css";

/**
 * Asks a visitor what they're here for, and whether this browser may remember what they read,
 * before the home page is personalised. Nothing is stored until they answer yes.
 */
export function ConsentCard({ onChoose, onAccept, onDecline }) {
  return (
    <section className="consent-card" role="region" aria-labelledby="consent-heading">
      <h2 id="consent-heading" className="consent-card__heading">
        Show me what's relevant to me
      </h2>
      <p className="consent-card__text">
        Pick what brings you here and we'll show the most useful examples first. This browser then remembers your
        answer and the guides you read. It stays on this device only: nothing is sent to us.
      </p>
      <p className="consent-card__ask" id="consent-ask">
        I'm here for:
      </p>
      <div className="consent-card__chips" role="group" aria-labelledby="consent-ask">
        {CHOICES.map((s) => (
          <button key={s.id} type="button" className="consent-card__chip" onClick={() => onChoose(s.id)}>
            {s.chip}
          </button>
        ))}
      </div>
      <div className="consent-card__actions">
        <button type="button" className="consent-card__link" onClick={onAccept}>
          Just remember what I read
        </button>
        <button type="button" className="consent-card__link" onClick={onDecline}>
          No thanks
        </button>
        <a className="consent-card__privacy" href="/privacy#personalisation">
          Privacy
        </a>
      </div>
    </section>
  );
}
