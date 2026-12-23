import Link from "next/link";

/** The two tabs at the top of a seeker's browsing pages: owners' rooms, or other seekers. */
export default function SeekerTabs({ active, waiting = 0 }: { active: "listings" | "roommates"; waiting?: number }) {
  const base = "flex-1 rounded-full px-4 py-2.5 text-center text-sm font-bold transition";
  const on = "bg-brand-600 text-white shadow-sm";
  const off = "text-slate-600 hover:bg-white";
  return (
    <div className="mt-5 flex max-w-md gap-1 rounded-full bg-slate-100 p-1" role="tablist" aria-label="Browse">
      <Link href="/feed" role="tab" aria-selected={active === "listings"} className={`${base} ${active === "listings" ? on : off}`}>
        Owners&apos; listings
      </Link>
      <Link href="/roommates" role="tab" aria-selected={active === "roommates"} className={`${base} ${active === "roommates" ? on : off}`}>
        Seekers
        {waiting > 0 && (
          <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{waiting}</span>
        )}
      </Link>
    </div>
  );
}
