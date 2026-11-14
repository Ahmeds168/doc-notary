import { BUSINESS, PARTNER, REFUND_WINDOW } from "../../lib/site.js";
import { BetaNotice } from "./BetaNotice.jsx";
import { LegalPage } from "./LegalPage.jsx";

export function PartnersPage() {
  return (
    <LegalPage title="Partner Programme">
      <p>
        If your readers, students, clients or followers need to prove when a file existed, you can recommend Doc
        Notary and earn a reward for every paying customer you send. These are the terms for partners.
      </p>

      <BetaNotice />

      <h2>How it works</h2>
      <ol>
        <li>
          Email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a> with your name, where you plan to share Doc
          Notary, and how you'd like to be paid. We'll reply with your personal code.
        </li>
        <li>
          Share your link: <code>https://www.doc-notary.com/?ref=yourcode</code>. You can add <code style={{ whiteSpace: "nowrap" }}>?ref=yourcode</code>{" "}
          to any Doc Notary page, such as a guide.
        </li>
        <li>
          When someone opens your link, their browser remembers your code for {PARTNER.cookieDays} days. If they create
          a new account in that time and later buy the Standard plan, the sale is credited to you.
        </li>
      </ol>

      <h2>What we pay</h2>
      <ul>
        <li>
          <strong>{PARTNER.rewardYearly}</strong> for each referred customer whose first payment is a yearly Standard plan.
        </li>
        <li>
          <strong>{PARTNER.rewardMonthly}</strong> for each referred customer whose first payment is a monthly Standard
          plan.
        </li>
        <li>One reward per customer account, for their first payment only. Renewals and upgrades aren't rewarded.</li>
      </ul>

      <h2>When and how you're paid</h2>
      <ul>
        <li>
          A reward becomes payable once the customer's payment is more than {REFUND_WINDOW} old and hasn't been
          refunded or charged back.
        </li>
        <li>
          We pay monthly, once your payable rewards reach {PARTNER.minimumPayout}. Smaller amounts carry over to the
          next month.
        </li>
        <li>Payment methods: {PARTNER.payoutMethods}. Transfer fees may be deducted from the amount sent.</li>
        <li>You're responsible for any tax on what you earn.</li>
      </ul>

      <h2>Rules</h2>
      <ul>
        <li>
          <strong>Say it's an affiliate link.</strong> Make clear, near the link, that you may earn a reward, for
          example "affiliate link" or "I earn a referral fee if you subscribe".
        </li>
        <li>
          <strong>Describe Doc Notary accurately.</strong> A proof shows that a file with exactly this content existed
          by a certain time. It doesn't prove who made the file, it isn't a legal notarization, and while Doc Notary is
          in beta, proofs are recorded on the Sepolia test network.
        </li>
        <li>
          <strong>No spam.</strong> Don't send unsolicited messages or emails, or post your link where the rules of a
          site or group don't allow it.
        </li>
        <li>
          <strong>No fake reviews or testimonials,</strong> and don't pretend to be Doc Notary or speak on its behalf.
        </li>
        <li>
          <strong>No ads on our name.</strong> Don't bid on "Doc Notary" or similar search terms, or use domain names or
          social accounts that look like ours.
        </li>
        <li>
          <strong>No self-referrals.</strong> Your own accounts, and accounts created only to earn a reward, don't
          count.
        </li>
      </ul>

      <h2>Tracking</h2>
      <p>
        A referral is recorded only when the customer opens your link and creates a new account on the same browser
        within {PARTNER.cookieDays} days. If they use another device, clear their browser data, or already had an
        account, the sale can't be credited. Our records decide which sales count.
      </p>

      <h2>Changes and ending</h2>
      <p>
        We may change the rewards or these terms. Changes apply only to sales made after we've emailed you about them.
        Either side can end the partnership at any time. If you break these rules, we may end it straight away and
        withhold rewards earned through the breach. Rewards you earned honestly before the end are still paid.
      </p>
    </LegalPage>
  );
}
