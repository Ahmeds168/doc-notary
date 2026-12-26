import "./Examples.css";

/**
 * Illustrative stories (not real customers) showing when a timestamp helps, and what it does and
 * doesn't prove. Keep the "examples" label visible: these must never read as testimonials.
 */
export const EXAMPLES = [
  {
    who: "Researcher",
    title: "The draft that came first",
    story: [
      "Sara spent two years on a new way to spot crop disease from drone images. She sent her manuscript to a journal in March. In August, before her paper came out, a similar method appeared from another lab, and a reviewer asked whether she had borrowed the idea.",
      "Sara had recorded her manuscript on Doc Notary the day she submitted it, and her earlier drafts months before that. She shared the certificates. Anyone could drop her original file on the verify page and see it existed, byte for byte, by 14 March. The question ended there.",
    ],
    proves: "Her exact manuscript existed by that date. Not that the other lab copied her: people do reach the same idea independently.",
  },
  {
    who: "Freelance designer",
    title: "The logo the client “designed themselves”",
    story: [
      "Bilal pitched three logo concepts to a café owner, who said no thanks. Six weeks later, one of his designs was on the café's sign and cups. When Bilal objected, the owner said his nephew had designed it.",
      "Bilal had fingerprinted his concept files on Doc Notary before sending the pitch. The certificate showed his exact file existed weeks before the café's launch. Together with his pitch email, “my word against yours” became evidence. The owner paid the original fee.",
    ],
    proves: "Bilal had that exact design first. With the email trail, it made a strong case.",
  },
  {
    who: "Eyewitness",
    title: "Which video is the real one?",
    story: [
      "Ayesha filmed a protest on her phone. Within hours the clip was everywhere: cropped, slowed down, captioned with claims she never made. One version was edited to make it look as though the crowd attacked first.",
      "Before posting anything, Ayesha had recorded her original with fingerprint-only mode, so the video never left her phone. When a news desk asked for proof, she sent the untouched file and the verify link. Their copy matched the record exactly; the viral edit didn't.",
    ],
    proves: "Her file was unchanged since that time, and every edit looks different. Not where or by whom it was filmed.",
  },
  {
    who: "Small business",
    title: "“That's not the contract I signed”",
    story: [
      "Hamza agreed a supply contract by email, with signed PDFs swapped back and forth. Months later, during a dispute, the other side produced a version with a different payment clause and insisted it was the final one.",
      "Hamza had notarized the signed PDF on the day both sides signed. His file matched the recorded fingerprint; theirs didn't, so theirs had been changed after that day. Their lawyer dropped the argument.",
    ],
    proves: "Which exact version existed on signing day. It isn't a legal notarization of the signatures.",
  },
  {
    who: "Student",
    title: "The thesis “written by AI”",
    story: [
      "Zainab's final-year thesis was flagged by an AI detector, and her supervisor called a meeting. She had written every word herself, over months.",
      "She had recorded each chapter's draft on Doc Notary as she finished it, so she showed the timeline: a rough first chapter in January, a rewrite in February, the literature review in March, each a different file on a different date. Nobody writes a whole thesis in one sitting with months of dated drafts behind it. The flag was withdrawn.",
    ],
    proves: "The work grew version by version over time. AI detectors make mistakes; dated drafts are hard to argue with.",
  },
  {
    who: "Tutor",
    title: "The worksheets an academy “made”",
    story: [
      "Imran had written his own O-Level maths worksheets over three years. Then a new academy in town began handing out the same sheets with its own logo.",
      "Imran's worksheets were recorded on Doc Notary long before the academy opened. He didn't need a court. He showed the owner the certificates and the verify page, and the sheets quietly disappeared.",
    ],
    proves: "Imran had those exact files years earlier. Often that's all it takes to stop a copier.",
  },
];

export function Examples({ items = EXAMPLES }) {
  return (
    <section className="examples" aria-labelledby="examples-heading">
      <p className="examples__eyebrow">WHEN IT MATTERS</p>
      <h2 id="examples-heading" className="examples__heading">
        Examples
      </h2>
      <p className="examples__intro">
        Illustrative stories, not real customers, showing when a timestamp helps and what it can and can't prove.
      </p>
      <ul className="examples__grid">
        {items.map((ex) => (
          <li key={ex.title} className="examples__card">
            <p className="examples__who">{ex.who}</p>
            <h3 className="examples__title">{ex.title}</h3>
            {ex.story.map((para, i) => (
              <p key={i} className="examples__story">
                {para}
              </p>
            ))}
            <p className="examples__proves">
              <span>What it proved:</span> {ex.proves}
            </p>
          </li>
        ))}
      </ul>
      <p className="examples__moral">
        In every story, the file was recorded <strong>before</strong> anything went wrong. You can't go back and
        timestamp something after a dispute starts, so record it the day you finish your work.{" "}
        <a href="/guides/how-to-timestamp-a-document">How to timestamp a document</a>
      </p>
    </section>
  );
}
