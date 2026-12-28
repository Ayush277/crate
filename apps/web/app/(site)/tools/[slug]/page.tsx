import { getFormat } from "@crate/file-core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Btn, Frame, INK, INK2, OPEN_HREF, SitePageLight } from "@/components/marketing/site/ui";
import { OpenHere } from "@/components/marketing/open-here";
import { everydayTools, fileTools, SITE_URL, TOOLS, toolBySlug } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = toolBySlug((await params).slug);
  if (!t) return {};
  const url = `/tools/${t.slug}/`;
  return {
    title: t.title,
    description: t.description,
    alternates: { canonical: url },
    openGraph: { title: `${t.title} · Crate`, description: t.description, url, type: "website", siteName: "Crate", images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: t.title }] },
    twitter: { card: "summary_large_image", title: `${t.title} · Crate`, description: t.description, images: ["/opengraph-image.png"] },
  };
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const t = toolBySlug((await params).slug);
  if (!t) notFound();
  const notes = [...(t.limits ?? []), ...t.formats.flatMap((id) => getFormat(id).limitations)].filter((n, i, all) => all.indexOf(n) === i).slice(0, 6);
  const others = (t.everyday ? everydayTools : fileTools).filter((x) => x.slug !== t.slug);
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: `Crate ${t.name}`,
      url: `${SITE_URL}/tools/${t.slug}/`,
      description: t.description,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires a modern web browser",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: t.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Crate", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Tools", item: `${SITE_URL}/tools/` },
        { "@type": "ListItem", position: 3, name: t.name, item: `${SITE_URL}/tools/${t.slug}/` },
      ],
    },
  ];

  return (
    <SitePageLight
      tag={t.tag}
      title={t.title.replace(/ KB/g, "\u00a0KB")}
      lead={t.lead}
      action={
        t.drop ? (
          <OpenHere what={t.drop} accept={t.drop.includes("photo") ? "image/*,.heic,.heif" : undefined} className="max-w-[560px]" />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Btn href={t.href ?? OPEN_HREF}>{t.cta ?? "Open Crate"}</Btn>
            <span className="text-[13px] text-white/65">Free with a free account. Nothing is uploaded.</span>
          </div>
        )
      }
      picture={
        <div className="site-lens rounded-[22px] border p-2">
          <img src={`/shots/${t.slug}.webp`} alt={`${t.name} in Crate`} width={1120} height={760} fetchPriority="low" className="block h-auto w-full rounded-[15px]" />
        </div>
      }
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <Frame label={`What you can do with the ${t.name}`}>
        <div className="grid gap-10 p-6 md:grid-cols-2 md:p-10">
          <section>
            <h2 className={`text-2xl font-semibold tracking-[-0.03em] ${INK}`}>What can you do with it?</h2>
            <ul className={`mt-4 space-y-2.5 text-[16px] ${INK2}`}>
              {t.can.map((c) => (
                <li key={c} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-white" />
                  {c}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2 className={`text-2xl font-semibold tracking-[-0.03em] ${INK}`}>How does it work?</h2>
            <ol className={`mt-4 space-y-3 text-[16px] ${INK2}`}>
              {t.steps.map((s, i) => (
                <li key={s} className="flex items-baseline gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-xs font-semibold text-[#0A0A0A]">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </Frame>
      <Frame label="Questions">
        <div className="grid gap-10 p-6 md:grid-cols-2 md:p-10">
          <section>
            <h2 className={`text-2xl font-semibold tracking-[-0.03em] ${INK}`}>Questions</h2>
            <dl className="mt-4 space-y-5">
              {t.faq.map((f) => (
                <div key={f.q}>
                  <dt className={`font-semibold ${INK}`}>{f.q}</dt>
                  <dd className={`mt-1 ${INK2}`}>{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>
          {notes.length ? (
            <section>
              <h2 className={`text-2xl font-semibold tracking-[-0.03em] ${INK}`}>Good to know</h2>
              <ul className={`mt-4 space-y-2.5 text-[15px] ${INK2}`}>
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </Frame>
      <Frame label="More free tools">
        <nav aria-label="More free tools" className="p-6 md:p-10">
          <h2 className={`text-2xl font-semibold tracking-[-0.03em] ${INK}`}>What else do you need to do?</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((o) => (
              <li key={o.slug}>
                <Link href={`/tools/${o.slug}/`} className={`block rounded-xl border crate-pane px-4 py-3 text-[15px] font-medium hover:border-white/30 ${INK}`}>
                  {o.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Frame>
    </SitePageLight>
  );
}
