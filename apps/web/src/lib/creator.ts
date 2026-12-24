/**
 * Who made Crate, shown on the site and in Settings → About. Links are the creator's own public
 * profiles. `tea` stays null until there's a real tip link (a UPI, Buy Me a Coffee or GitHub
 * Sponsors page): the button is hidden rather than pointing nowhere.
 */
export const creator = {
  name: "Ayush K",
  handle: "Ayush277",
  github: "https://github.com/Ayush277",
  avatar: "https://avatars.githubusercontent.com/u/131751122?v=4&s=96",
  portfolio: "https://ayushkdev.vercel.app/",
  linkedin: "https://www.linkedin.com/in/ayushkumar277",
  x: "https://x.com/Ayush277kr",
  tea: null as string | null,
};

/** Shown on the website, in Settings and in the licence. */
export const COPYRIGHT = `© 2026 ${creator.name}. All rights reserved.`;

/** Crate's code: public to read, not to copy (LICENSE). */
export const REPO_URL = "https://github.com/Ayush277/crate";

export type SocialId = "github" | "portfolio" | "linkedin" | "x";

export const socials: { id: SocialId; label: string; href: string }[] = [
  { id: "github", label: "GitHub", href: creator.github },
  { id: "portfolio", label: "Portfolio", href: creator.portfolio },
  { id: "linkedin", label: "LinkedIn", href: creator.linkedin },
  { id: "x", label: "X", href: creator.x },
];
