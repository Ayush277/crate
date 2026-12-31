import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SitePage } from "@/components/marketing/site-chrome";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy/" } };

const UPDATED = "29 December 2026";
const ISSUES = "https://github.com/Ayush277/crate/issues";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink-2 [&_a]:underline [&_a]:underline-offset-2 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <SitePage title="Privacy policy" lead={`What Crate keeps about you, and what it doesn't. Last updated ${UPDATED}.`}>
      <div className="max-w-[720px]">
        <Section title="Your files">
          <p>
            Crate opens your files on your own device. It doesn&apos;t upload them, and the account service never receives them. Signing in doesn&apos;t change this.
          </p>
          <p>
            In the Mac app, copy history is off until you switch it on. What you copy is then kept in memory on your Mac, for a day at most. It&apos;s never written to disk or sent
            anywhere.
          </p>
          <p>
            Crate reads the words inside your files to name them, sort them into folders and find dates in them. That happens on your device, and Settings → Search &amp; AI has a
            switch for each.
          </p>
          <p>
            The browser extension reads a page only when you save it. What you save waits in your browser until Crate takes it, and is sent nowhere else. To save a file it
            fetches it from its own site with your sign-in there, after your browser has asked you. It can list your recent downloads only if you allow it.
          </p>
          <p>Files leave your device only when you choose one of these:</p>
          <ul>
            <li>
              <b>Share links.</b> Signed in, sharing encrypts the file in your browser first and stores only the encrypted bytes; the key stays in the link, after the
              &ldquo;#&rdquo;, which browsers never send to a server, so Crate can&apos;t read them. Signed out, or if you choose to store nothing, the file travels inside the link
              itself. A password you add is never stored. Anyone with the link (and the password, if there is one) can open the file until the link&apos;s end date. Crate deletes
              the stored copy of an ended link the next time you open Crate on the device that made it, and you can delete one yourself at any time.
            </li>
            <li>
              <b>Edit links.</b> When you let people change a file with a link, the file, its name and every change are encrypted in the browser they&apos;re made in, and only the
              encrypted copies are stored, so the link always opens the latest. The key is only in the link, so Crate can&apos;t read them; it can see when a link was changed and how
              big it is, not by whom. Anyone with the link can change the file until it ends, after 7 days at most, or until you stop sharing, which deletes the stored copy straight
              away. An ended link can&apos;t be opened any more, and what was stored for it is deleted, usually within an hour. Everyone who opened it keeps their own copy.
            </li>
            <li>
              <b>Live editing.</b> Changes are encrypted in your browser before they go to the relay server named in the invite, and the relay can&apos;t read them. People in the
              same live file see your name and picture.
            </li>
            <li>
              <b>Team.</b> Shared folders, tasks and approvals are encrypted on your device before they go to the relay server named in the invite, and the relay can&apos;t read
              them. People in the team see your name, and in each shared folder its files. Taking someone out changes the keys, so they get nothing new; what they already have
              stays with them.
            </li>
            <li>
              <b>Phone to computer, and Collect files.</b> Files go straight between the two devices when they can reach each other, usually on the same Wi-Fi. Otherwise they pass
              through a relay server. Either way they&apos;re encrypted on the device that sends them, the relay can&apos;t read them, and it doesn&apos;t store them. Whoever has a link for
              collecting files can send you files until you stop it, and can&apos;t see anything of yours.
            </li>
            <li>
              <b>AI, only if you connect one.</b> Crate has no AI of its own. When you ask about a file, tell AI to change one, make a board, or use an AI job such as Bills to Excel or Check before you send, your question and the text of the
              files it&apos;s about go straight from your device to the AI you chose: OpenRouter and the company running the model, Google (Gemini), Anthropic (Claude) or OpenAI. With Ollama, nothing
              leaves your computer. Free models may keep what they&apos;re sent and learn from it, and Crate says so before you connect one. The Ask button in “Name by what&apos;s inside” sends those
              files&apos; names and first words the same way. Keys are kept in your browser only, chats too, and Crate never sees any of it.
            </li>
            <li>
              <b>Saved links.</b> When you save a YouTube video, its address goes to YouTube to get its title and picture, and playing it loads YouTube&apos;s player. Looking up a
              podcast sends its name or link to Apple. Fetching the words of a web page sends that page&apos;s address to Jina Reader, and Crate asks first. If you connect Readwise
              or Zotero, your browser reads your highlights from them with your own key, which stays on your device.
            </li>
            <li>
              <b>Voice typing.</b> When you press a microphone, your browser&apos;s own speech service turns what you say into words: Chrome and Edge use theirs, Safari uses Apple&apos;s. If you
              choose &ldquo;Listen on this device&rdquo;, the speech model is downloaded once from Hugging Face and your voice never leaves your device. Crate keeps no audio either way.
            </li>
            <li>
              <b>Google Drive sync.</b> Only if you turn it on in Profile → Sync: your files, folders and their details are copied to a &ldquo;Crate&rdquo; folder in your own
              Google Drive, straight from your browser. Crate asks only for access to files it creates there, can&apos;t see the rest of your Drive, and never sends your files to
              its own servers. Google&apos;s access is kept on your device, for your Crate account only. So that you don&apos;t have to reconnect every hour, a small service beside
              Crate&apos;s accounts can renew that access. It doesn&apos;t see your files or store the access: your device keeps it, locked so that only that service can use it. Turn sync off at any time; the copy in your Drive stays until you delete it.
            </li>
          </ul>
        </Section>

        <Section title="Your account">
          <p>An account is optional. When you continue with Google, Google gives Crate your name, email address and profile picture. Crate stores:</p>
          <ul>
            <li>Your email address. It&apos;s used only to sign you in and is never shown to other people.</li>
            <li>
              Your profile: name, picture, and the role, organisation, short bio and website you choose to add. Only you and Crate&apos;s maintainer
              can see it, unless you leave feedback: then others can see your profile too, and the website shows your name, picture, role and organisation beside the feedback.
              When you edit a file live with someone, your name and picture go to the people in that file, encrypted on the way.
            </li>
            <li>Your feedback, if you give any: stars, the features you like and an optional comment. It&apos;s shown publicly on the website unless it&apos;s hidden by moderation.</li>
            <li>The encrypted bytes of share links you make, and of the changes made through your Edit links.</li>
          </ul>
          <p>
            Crate asks Google only for your basic profile and email address. It doesn&apos;t read your Gmail, Drive, contacts or anything else in your Google account, and it
            doesn&apos;t sell, rent or share your information with anyone, or use it for advertising.
          </p>
        </Section>

        <Section title="Where it's stored">
          <p>
            Accounts are run on <a href="https://supabase.com/privacy" target="_blank" rel="noopener noreferrer">Supabase</a>, in its Sydney (Australia) region. The website is served
            by <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Vercel</a>. Sign-in uses{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google</a>. Each handles data under its own privacy policy.
          </p>
          <p>
            Crate&apos;s maintainer can see the account data above (including email addresses) in order to run the service and moderate feedback, and uses it for nothing else.
          </p>
        </Section>

        <Section title="Analytics and cookies">
          <p>
            The website counts page visits with Vercel Web Analytics, which uses no cookies. Only the page&apos;s path (such as /app/library/) is sent: never the rest of the
            address, and never anything about your files. The Mac app sends no analytics.
          </p>
          <p>Crate sets no advertising or tracking cookies. When you sign in, your session is kept in your browser&apos;s storage so you stay signed in.</p>
        </Section>

        <Section title="Deleting your data">
          <p>
            Go to Account and choose <b>Delete account</b>. Your account, email address, profile, pictures, feedback and share links are deleted straight away and can&apos;t be
            recovered. Files on your devices aren&apos;t touched. You can also sign out, edit your profile or delete your feedback at any time.
          </p>
          <p>
            To remove Crate&apos;s access from your Google account, open{" "}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Google account connections</a>.
          </p>
        </Section>

        <Section title="Changes and contact">
          <p>If this policy changes, the new version is posted on this page with a new date.</p>
          <p>
            Questions or requests: open an issue on{" "}
            <a href={ISSUES} target="_blank" rel="noopener noreferrer">Crate&apos;s GitHub</a>.
          </p>
        </Section>
      </div>
    </SitePage>
  );
}
