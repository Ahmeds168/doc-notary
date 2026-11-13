import { useEffect, useRef, useState } from "react";
import { NotarizePanel } from "./NotarizePanel.jsx";
import { VerifyPanel } from "./VerifyPanel.jsx";
import { AuthPanel } from "./AuthPanel.jsx";
import { GuestNotarizePanel } from "./GuestNotarizePanel.jsx";
import "./AppCard.css";

export function AppCard({ session, account, onNotarized, verifyRoute = null, authMode = "signin" }) {
  const [tab, setTab] = useState(verifyRoute ? "verify" : "notarize");
  // Signed out: the free try comes first, unless they came to sign up or sign in.
  const [guestAuth, setGuestAuth] = useState(authMode === "signup" ? "signup" : null);
  const cardRef = useRef(null);

  // A shared /verify/:hash link or a "Start free" sign-up link is about this card, not the hero.
  useEffect(() => {
    if (verifyRoute || authMode === "signup") cardRef.current?.scrollIntoView?.({ block: "start" });
  }, [verifyRoute, authMode]);

  return (
    <section className="app-card" ref={cardRef}>
      <div className="app-card__tabs">
        <button
          className={tab === "notarize" ? "is-active" : ""}
          onClick={() => setTab("notarize")}
        >
          Notarize
        </button>
        <button className={tab === "verify" ? "is-active" : ""} onClick={() => setTab("verify")}>
          Verify
        </button>
      </div>

      <div className="app-card__body">
        {tab === "verify" ? (
          <VerifyPanel initialHash={verifyRoute?.hash ?? null} invalidLink={verifyRoute?.invalid ?? null} />
        ) : session ? (
          <NotarizePanel session={session} account={account} onNotarized={onNotarized} />
        ) : guestAuth ? (
          <>
            <AuthPanel
              key={guestAuth}
              initialMode={guestAuth}
              reason="Free accounts include 3 notarizations a month. A file you just recorded without an account moves into your new account automatically."
            />
            <p className="panel__muted app-card__back">
              <button type="button" className="panel__link" onClick={() => setGuestAuth(null)}>
                ← Try it without an account
              </button>
            </p>
          </>
        ) : (
          <GuestNotarizePanel onWantAccount={setGuestAuth} />
        )}
      </div>
    </section>
  );
}
