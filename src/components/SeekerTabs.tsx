import Link from "next/link";

/** The two tabs at the top of a seeker's browsing pages. Each has a short line under it saying what is inside. */
export default function SeekerTabs({ active, waiting = 0 }: { active: "listings" | "roommates"; waiting?: number }) {
  const base = "flex flex-1 flex-col items-center rounded-2xl px-3 py-3 text-center transition sm:px-5";
  const on = "bg-brand-600 text-white shadow-sm";
  const off = "text-slate-700 hover:bg-white";
  const sub = (isActive: boolean) =>
    `mt-0.5 text-xs font-medium leading-snug sm:text-[13px] ${isActive ? "text-white/85" : "text-slate-500"}`;
  return (
    <div className="mt-5 flex max-w-2xl gap-1 rounded-3xl bg-slate-100 p-1" role="tablist" aria-label="Browse">
      <Link href="/feed" role="tab" aria-selected={active === "listings"} className={`${base} ${active === "listings" ? on : off}`}>
        <span className="text-sm font-bold sm:text-base">Owners&apos; apartments</span>
        <span className={sub(active === "listings")}>People who already have a room, in every city</span>
      </Link>
      <Link href="/roommates" role="tab" aria-selected={active === "roommates"} className={`${base} ${active === "roommates" ? on : off}`}>
        <span className="text-sm font-bold sm:text-base">
          Seekers
          {waiting > 0 && (
            <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{waiting}</span>
          )}
        </span>
        <span className={sub(active === "roommates")}>Fellow seekers looking for a room, in every city</span>
      </Link>
    </div>
  );
}
