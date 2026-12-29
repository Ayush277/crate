/**
 * The long file on the website's first screen: a made-up travel policy, three things people ask about
 * one, and the pages that answer them. The answers are written ahead, and the page says so.
 */
export const LONG_FILE = { name: "travel-policy.pdf", pages: 40 };

export interface Asked {
  q: string;
  a: string;
  page: number;
  heading: string;
  /** What the page says, in order. */
  lines: string[];
  /** Which of them is the proof. */
  proof: number;
}

export const LONG_ASKED: readonly Asked[] = [
  {
    q: "My bag is a day late. What can I buy?",
    a: "Things you need until it comes, up to 150, once the bag is more than 12 hours late. Keep every receipt.",
    page: 23,
    heading: "Section 6. Delayed baggage",
    lines: [
      "6.1  This section applies to bags you checked in, not to hand luggage.",
      "6.2  If your bags arrive more than 12 hours late, we pay up to 150 for things you need until they come. Send us every receipt.",
      "6.3  Ask the airline for a written report before you leave the airport.",
      "6.4  Money paid for a delay is taken off the amount if the bag is later declared lost.",
    ],
    proof: 1,
  },
  {
    q: "Am I covered on a scooter?",
    a: "Only up to 125 cc. On anything bigger nothing is paid, even if you were the passenger.",
    page: 31,
    heading: "Section 9. What we do not cover",
    lines: [
      "9.1  An illness you knew about before you travelled and did not tell us about.",
      "9.2  Anything left in a car overnight.",
      "9.3  Injuries on a motorcycle or scooter over 125 cc, whether you were riding it or were a passenger.",
      "9.4  Any trip that began before this policy was bought.",
    ],
    proof: 2,
  },
  {
    q: "How long do I have to claim?",
    a: "28 days from the day you come home. A claim after that isn't paid.",
    page: 37,
    heading: "Section 12. How to claim",
    lines: [
      "12.1  Fill in the claim form and attach your receipts and reports.",
      "12.2  We must receive your claim within 28 days of the day you come home. Later claims are not paid.",
      "12.3  We may ask to see the damaged item, so keep it until we answer.",
      "12.4  We answer complete claims in writing.",
    ],
    proof: 1,
  },
];
