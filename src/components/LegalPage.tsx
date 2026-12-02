import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { LAST_UPDATED, type LegalDoc, type LegalItem } from "@/lib/legal";

const otherPages = [
  { slug: "terms", label: "Terms & Conditions", href: "/terms" },
  { slug: "privacy", label: "Privacy Policy", href: "/privacy" },
  { slug: "community-guidelines", label: "Community Guidelines", href: "/community-guidelines" },
  { slug: "safety", label: "Safety tips", href: "/safety" },
];

function Item({ item }: { item: LegalItem }) {
  if (typeof item === "string") return <>{item}</>;
  return (
    <>
      <strong className="font-semibold text-slate-900">{item.label}:</strong> {item.text}
    </>
  );
}

export default async function LegalPage({ doc }: { doc: LegalDoc }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
      <Link href={user ? "/dashboard" : "/"} className="text-sm font-semibold text-brand-700">
        {user ? "← Back" : "← Home"}
      </Link>

      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
        {doc.title}
      </h1>
      <p className="mt-1 text-sm text-slate-500">Last updated: {LAST_UPDATED}</p>

      <div className="mt-5 space-y-3 text-slate-700">
        {doc.intro.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      <div className="mt-8 space-y-8">
        {doc.sections.map((s, i) => (
          <section key={s.heading}>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
              {i + 1}. {s.heading}
            </h2>
            {s.paragraphs && (
              <div className="mt-2 space-y-2 text-slate-700">
                {s.paragraphs.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            )}
            {s.bullets && (
              <ul className="mt-3 space-y-2 text-slate-700">
                {s.bullets.map((b, j) => (
                  <li key={j} className="flex gap-2">
                    {s.bulletStyle === "cross" ? (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-700"
                      >
                        ✕
                      </span>
                    ) : s.bulletStyle === "alert" ? (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800"
                      >
                        !
                      </span>
                    ) : (
                      <span aria-hidden="true" className="mt-1 text-brand-600">
                        •
                      </span>
                    )}
                    <span>
                      <Item item={b} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {s.after && (
              <div className="mt-3 space-y-2 text-slate-700">
                {s.after.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      <nav
        aria-label="More about our rules"
        className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-6 text-sm font-semibold"
      >
        {otherPages
          .filter((p) => p.slug !== doc.slug)
          .map((p) => (
            <Link key={p.slug} href={p.href} className="text-brand-700 hover:underline">
              {p.label}
            </Link>
          ))}
        <Link href="/contact" className="text-brand-700 hover:underline">
          Contact us
        </Link>
      </nav>
    </main>
  );
}