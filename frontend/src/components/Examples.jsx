import "./Examples.css";

/**
 * Illustrative scenarios (not real customers) showing when a timestamp helps, and what it does
 * and doesn't prove. Keep the "examples" label visible: these must never read as testimonials.
 */
export const EXAMPLES = [
  {
    who: "Researcher",
    title: "The draft that came first",
    story:
      "A similar method is published by another lab before her paper comes out, and a reviewer asks if she borrowed the idea. She recorded her manuscript the day she submitted it, so anyone can check that her exact file existed months earlier.",
    proves: "Her manuscript existed by that date. Not that the other lab copied her.",
  },
  {
    who: "Freelance designer",
    title: "The logo the client “designed themselves”",
    story:
      "A café turns down his logo pitch, then puts one of his concepts on its cups. He had fingerprinted the files before sending the pitch, so with his email trail it's evidence, not his word against theirs.",
    proves: "He had that exact design weeks before the café used it.",
  },
  {
    who: "Eyewitness",
    title: "Which video is the real one?",
    story:
      "Her protest clip goes viral in cropped, re-captioned and edited versions. She recorded the original in fingerprint-only mode, so it never left her phone. A news desk's copy matches the record; the edited version doesn't.",
    proves: "Her file is unchanged since that time. Not where or by whom it was filmed.",
  },
  {
    who: "Small business",
    title: "“That's not the contract I signed”",
    story:
      "In a dispute, the other side produces a version of the signed PDF with a different payment clause. His copy, recorded on signing day, matches the fingerprint; theirs doesn't.",
    proves: "Which exact version existed on signing day. It isn't a legal notarization.",
  },
  {
    who: "Student",
    title: "The thesis “written by AI”",
    story:
      "An AI detector flags her thesis. She had recorded each chapter's draft as she finished it, so she can show different versions at different dates across five months.",
    proves: "The work grew version by version over time.",
  },
  {
    who: "Tutor",
    title: "The worksheets an academy “made”",
    story:
      "A new academy hands out his worksheets with its own logo. His files were recorded years before the academy opened, and the verify page shows it in seconds.",
    proves: "He had those exact files years earlier.",
  },
];

export function Examples() {
  return (
    <section className="examples" aria-labelledby="examples-heading">
      <p className="examples__eyebrow">WHEN IT MATTERS</p>
      <h2 id="examples-heading" className="examples__heading">
        Examples
      </h2>
      <p className="examples__intro">
        Illustrative scenarios, not real customers, showing when a timestamp helps and what it can and can't prove.
      </p>
      <ul className="examples__grid">
        {EXAMPLES.map((ex) => (
          <li key={ex.title} className="examples__card">
            <p className="examples__who">{ex.who}</p>
            <h3 className="examples__title">{ex.title}</h3>
            <p className="examples__story">{ex.story}</p>
            <p className="examples__proves">
              <span>Proves:</span> {ex.proves}
            </p>
          </li>
        ))}
      </ul>
      <p className="examples__moral">
        In every case, the file was recorded <strong>before</strong> anything went wrong. You can't timestamp something
        after a dispute starts, so record it the day you finish. <a href="/guides/how-to-timestamp-a-document">How to timestamp a document</a>
      </p>
    </section>
  );
}
