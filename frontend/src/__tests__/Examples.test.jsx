import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Examples, EXAMPLES } from "../components/Examples.jsx";

afterEach(cleanup);

describe("Examples", () => {
  it("labels the stories as illustrative, not real customers", () => {
    render(<Examples />);
    expect(screen.getByRole("heading", { name: "Examples" })).toBeTruthy();
    expect(screen.getByText(/Illustrative scenarios, not real customers/)).toBeTruthy();
  });

  it("says what each example proves, and never claims authorship", () => {
    render(<Examples />);
    expect(screen.getAllByText("Proves:")).toHaveLength(EXAMPLES.length);
    for (const ex of EXAMPLES) {
      expect(ex.proves).not.toMatch(/proves (he|she|they) (made|created|wrote)/i);
    }
  });
});
