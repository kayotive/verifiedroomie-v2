import Link from "next/link";

/** The two tabs on an owner's listing pages. Each has a short line under it saying what is inside. */
export default function OwnerTabs({ active }: { active: "mine" | "similar" }) {
  const base = "flex flex-1 flex-col items-center rounded-2xl px-3 py-3 text-center transition sm:px-5";
  const on = "bg-brand-600 text-white shadow-sm";
  const off = "text-slate-700 hover:bg-white";
  const sub = (isActive: boolean) =>
    `mt-0.5 text-xs font-medium leading-snug sm:text-[13px] ${isActive ? "text-white/85" : "text-slate-500"}`;
  return (
    <div className="flex max-w-2xl gap-1 rounded-3xl bg-slate-100 p-1" role="tablist" aria-label="Apartments">
      <Link href="/dashboard" role="tab" aria-selected={active === "mine"} className={`${base} ${active === "mine" ? on : off}`}>
        <span className="text-sm font-bold sm:text-base">Your apartments</span>
        <span className={sub(active === "mine")}>The rooms you posted</span>
      </Link>
      <Link href="/market" role="tab" aria-selected={active === "similar"} className={`${base} ${active === "similar" ? on : off}`}>
        <span className="text-sm font-bold sm:text-base">Similar apartments</span>
        <span className={sub(active === "similar")}>See what other owners charge</span>
      </Link>
    </div>
  );
}
