import Link from "next/link";

/** The two tabs on an owner's listing pages: their own listings, or what other owners charge (read only). */
export default function OwnerTabs({ active }: { active: "mine" | "similar" }) {
  const base = "flex-1 rounded-full px-4 py-2.5 text-center text-sm font-bold transition";
  const on = "bg-brand-600 text-white shadow-sm";
  const off = "text-slate-600 hover:bg-white";
  return (
    <div className="flex max-w-md gap-1 rounded-full bg-slate-100 p-1" role="tablist" aria-label="Listings">
      <Link href="/dashboard" role="tab" aria-selected={active === "mine"} className={`${base} ${active === "mine" ? on : off}`}>
        Your listings
      </Link>
      <Link href="/market" role="tab" aria-selected={active === "similar"} className={`${base} ${active === "similar" ? on : off}`}>
        Similar listings
      </Link>
    </div>
  );
}
