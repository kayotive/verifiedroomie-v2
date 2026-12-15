import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import BuyPackages from "./BuyPackages";

export const metadata = { title: "My Connect Points" };

const day = (d: string) =>
  new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });

export default async function PointsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, connect_points")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  // Agents never spend points, so there is nothing for them to buy
  if (me.user_type === "agent") redirect("/agent");

  const balance = me.connect_points ?? 0;

  // The person's own successful purchases (row-level security only returns their own)
  const { data: bought } = await supabase
    .from("payments")
    .select("tx_ref, points, amount_kobo, paid_at")
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(10);

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">My Connect Points</h1>

      <section className="mt-5 rounded-3xl bg-linear-to-br from-brand-600 to-brand-800 p-6 text-white shadow-card sm:p-8">
        <p className="text-sm font-semibold text-brand-100">Your balance</p>
        <p className="mt-1 text-5xl font-extrabold">
          {balance} <span className="text-2xl font-bold text-brand-100">{balance === 1 ? "point" : "points"}</span>
        </p>
        <p className="mt-3 text-sm text-brand-50">
          {balance === 0
            ? "You have no points left. Top up below whenever you are ready."
            : "You can top up any time, even if you still have points. Points never expire."}
        </p>
      </section>

      <section className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">What a point does</p>
        <ul className="mt-2 space-y-1">
          <li>• 1 point sends a connection request, asks to join a group, or invites someone to your group.</li>
          <li>• Browsing, creating a profile and starting a search group are always free.</li>
          <li>• Points are given back when a request is not answered in 3 days. See the{" "}
            <Link href="/faq" className="font-semibold text-brand-700 underline">
              FAQ
            </Link>{" "}
            for the full rules.
          </li>
        </ul>
      </section>

      <h2 className="mt-8 text-xl font-extrabold text-slate-900">Buy Connect Points</h2>
      <p className="mt-1 text-sm text-slate-600">Pay securely with Paystack. Your points are added as soon as the payment is confirmed.</p>
      <div className="mt-4">
        <BuyPackages />
      </div>

      {bought && bought.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-slate-900">Your purchases</h2>
          <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {bought.map((b) => (
              <li key={b.tx_ref} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="font-semibold text-slate-900">+{b.points} points</span>
                <span className="text-slate-600">₦{(b.amount_kobo / 100).toLocaleString("en-NG")}</span>
                <span className="text-slate-500">{b.paid_at ? day(b.paid_at) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
