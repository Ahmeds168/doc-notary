import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Examples, EXAMPLES } from "../components/Examples.jsx";

afterEach(cleanup);

describe("Examples", () => {
  it("labels the stories as illustrative, not real customers", () => {
    render(<Examples />);
    expect(screen.getByRole("heading", { name: "Examples" })).toBeTruthy();
    expect(screen.getByText(/Illustrative stories, not real customers/)).toBeTruthy();
  });

  it("tells each story in more than one paragraph and says what it proved, and never claims authorship", () => {
    render(<Examples />);
    expect(screen.getAllByText("What it proved:")).toHaveLength(EXAMPLES.length);
    for (const ex of EXAMPLES) {
      expect(ex.story.length).toBeGreaterThanOrEqual(2);
      expect(ex.proves).not.toMatch(/proves (he|she|they) (made|created|wrote)/i);
    }
  });
});
