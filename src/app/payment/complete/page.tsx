import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { settlePayment } from "@/lib/payments";
import { RETURN_COOKIE, safeReturnPath } from "@/lib/returnTo";

// Where Paystack sends the person after they pay. This page only SHOWS the result.
// The points are added by settlePayment, after Paystack confirms the payment, never by the URL.
export default async function PaymentCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const { ref } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!ref) notFound();

  // Row-level security means this only finds the person's own payments
  const { data: pay } = await supabase
    .from("payments")
    .select("tx_ref, points, status")
    .eq("tx_ref", ref)
    .maybeSingle();
  if (!pay) notFound();

  let outcome: "paid" | "pending" | "failed" = pay.status === "paid" ? "paid" : "pending";
  if (outcome !== "paid") {
    try {
      const r = await settlePayment(pay.tx_ref);
      if (r === "credited" || r === "already") outcome = "paid";
      else if (r === "failed" || r === "mismatch") outcome = "failed";
    } catch {
      outcome = "pending";
    }
  }

  const returnTo = safeReturnPath((await cookies()).get(RETURN_COOKIE)?.value);

  const { data: me } = await supabase
    .from("profiles")
    .select("connect_points")
    .eq("id", user.id)
    .single();

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      {outcome === "paid" && (
        <>
          <p className="text-5xl">🎉</p>
          <h1 className="mt-4 text-2xl font-bold text-gray-900">Payment received</h1>
          <p className="mt-2 text-gray-700">
            {pay.points} Connect Points were added. You now have {me?.connect_points ?? pay.points}.
          </p>
        </>
      )}
      {outcome === "pending" && (
        <>
          <p className="text-5xl">⏳</p>
          <h1 className="mt-4 text-2xl font-bold text-gray-900">Confirming your payment</h1>
          <p className="mt-2 text-gray-700">
            We have not had confirmation from the bank yet. This can take a minute. Refresh this
            page shortly. If you were charged, your points will be added automatically.
          </p>
        </>
      )}
      {outcome === "failed" && (
        <>
          <p className="text-5xl">⚠️</p>
          <h1 className="mt-4 text-2xl font-bold text-gray-900">Payment not completed</h1>
          <p className="mt-2 text-gray-700">
            The payment did not go through, so no points were added and you were not charged. You
            can try again.
          </p>
        </>
      )}
      <Link
        href={returnTo ?? "/"}
        className="mt-6 inline-block rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700"
      >
        {returnTo
          ? outcome === "paid"
            ? "Continue where you stopped"
            : outcome === "failed"
              ? "Go back and try again"
              : "Go back"
          : "Continue"}
      </Link>
      <p className="mt-4 text-xs text-gray-500">Reference: {pay.tx_ref}</p>
    </main>
  );
}
