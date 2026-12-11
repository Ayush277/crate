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
  instagram: "https://www.instagram.com/ayushkr.27/",
  leetcode: "https://leetcode.com/u/Happy277/",
  email: "prince908ayush@gmail.com",
  tea: null as string | null,
};

export type SocialId = "github" | "portfolio" | "linkedin" | "instagram" | "leetcode" | "email";

export const socials: { id: SocialId; label: string; href: string }[] = [
  { id: "github", label: "GitHub", href: creator.github },
  { id: "portfolio", label: "Portfolio", href: creator.portfolio },
  { id: "linkedin", label: "LinkedIn", href: creator.linkedin },
  { id: "instagram", label: "Instagram", href: creator.instagram },
  { id: "leetcode", label: "LeetCode", href: creator.leetcode },
  { id: "email", label: "Email", href: `mailto:${creator.email}` },
];
