import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import NewApartmentForm from "./NewApartmentForm";

export default async function NewApartmentPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, id_verified")
    .eq("id", user.id)
    .single();
  if (me?.user_type !== "agent") redirect("/dashboard");
  if (!me.id_verified) redirect("/agent");

  return (
    <main className="mx-auto max-w-lg px-5 py-8">
      <Link href="/agent" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Post a vacant apartment</h1>
      <p className="mb-6 mt-1 text-slate-600">
        Add clear photos and the details. Do not write phone numbers, links or emails in the description:
        your WhatsApp number is shared safely when a group contacts you.
      </p>
      <NewApartmentForm />
    </main>
  );
}
