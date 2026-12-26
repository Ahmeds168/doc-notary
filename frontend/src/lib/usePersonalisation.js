import { useCallback, useEffect, useState } from "react";
import {
  SEGMENTS,
  currentInterest,
  pickSegment,
  readConsent,
  resetInterest,
  setConsent,
  trackPersonalisation,
} from "./personalize.js";

/**
 * The home page's personalised segment (or null), and the consent card's state.
 * ?personalise=1 (the footer's "Personalisation" link) shows the card again.
 */
export function usePersonalisation() {
  const [choice, setChoice] = useState(() => pickSegment(currentInterest()));
  const [askConsent, setAskConsent] = useState(() => {
    const again = new URLSearchParams(window.location.search).get("personalise") === "1";
    return again || readConsent() === null;
  });

  useEffect(() => {
    // public/interest.js has already saved the ?for= link (with consent); drop it and
    // ?personalise=1 from the address bar so a reload doesn't apply them again.
    try {
      const url = new URL(window.location.href);
      let changed = false;
      for (const key of ["for", "personalise"]) {
        if (url.searchParams.has(key)) {
          url.searchParams.delete(key);
          changed = true;
        }
      }
      if (changed) window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* leave the address as it is */
    }
    if (choice) trackPersonalisation("personalised_view", { segment: choice.segment.id, source: choice.source });
    // Only for the choice made when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetPicked = useCallback(() => {
    if (choice) trackPersonalisation("personalised_reset", { segment: choice.segment.id });
    if (readConsent() === "yes") resetInterest();
    setChoice(null);
  }, [choice]);

  /** The visitor picked what they're here for: remember it, and show that version now. */
  const choose = useCallback((segmentId) => {
    const segment = SEGMENTS.find((s) => s.id === segmentId);
    if (!segment) return;
    setConsent("yes", { segmentId });
    setChoice({ segment, source: "choice" });
    setAskConsent(false);
    trackPersonalisation("personalise_consent", { answer: "yes", segment: segmentId });
    trackPersonalisation("personalised_view", { segment: segmentId, source: "choice" });
  }, []);

  /** "Yes" without a pick: remember from now on, keep the page as it is. */
  const acceptOnly = useCallback(() => {
    setConsent("yes");
    setAskConsent(false);
    trackPersonalisation("personalise_consent", { answer: "yes", segment: "none" });
  }, []);

  const decline = useCallback(() => {
    setConsent("no");
    setChoice(null);
    setAskConsent(false);
    trackPersonalisation("personalise_consent", { answer: "no" });
  }, []);

  return { picked: choice?.segment ?? null, resetPicked, askConsent, choose, acceptOnly, decline };
}
