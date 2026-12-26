import { useCallback, useEffect, useState } from "react";
import { pickSegment, readInterest, resetInterest, trackPersonalisation } from "./personalize.js";

/** The home page's personalised segment (or null), chosen once per page view. */
export function usePersonalisation() {
  const [choice, setChoice] = useState(() => pickSegment(readInterest()));

  useEffect(() => {
    // public/interest.js has already saved the ?for= link; drop it from the address bar so a
    // reload after "Show the usual page" doesn't pin it again. Other parameters are kept.
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("for")) {
        url.searchParams.delete("for");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      /* leave the address as it is */
    }
    if (choice) trackPersonalisation("personalised_view", { segment: choice.segment.id, source: choice.source });
    // Only for the choice made when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetPicked = useCallback(() => {
    if (choice) trackPersonalisation("personalised_reset", { segment: choice.segment.id });
    resetInterest();
    setChoice(null);
  }, [choice]);

  return { picked: choice?.segment ?? null, resetPicked };
}
