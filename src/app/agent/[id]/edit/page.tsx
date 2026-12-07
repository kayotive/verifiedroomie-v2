import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { GROUP_TYPE_LABELS, groupPlace } from "@/lib/groups";
import EditApartmentForm, { type EditApartment } from "./EditApartmentForm";

export default async function EditApartmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("user_type, id_verified").eq("id", user.id).single();
  if (me?.user_type !== "agent") redirect("/dashboard");
  if (!me.id_verified) redirect("/agent");

  const { data, error } = await supabase.rpc("get_my_vacant", { p_id: id });
  if (error || !data) notFound();
  const apt = data as EditApartment;
  if (apt.status === "rented") redirect("/agent");

  const media = apt.media.map((m) => ({
    ...m,
    url: supabase.storage.from("listing-media").getPublicUrl(m.path).data.publicUrl,
  }));

  return (
    <main className="mx-auto max-w-lg px-5 py-8">
      <Link href="/agent" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Edit your apartment</h1>
      <p className="mt-1 text-slate-600">
        {GROUP_TYPE_LABELS[apt.apartment_type] ?? apt.apartment_type} in {groupPlace(apt.state, apt.area)}
      </p>
      <p className="mb-6 mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
        The type, city and area cannot be changed, because a house cannot move. If one of them is wrong, delete this
        apartment and post it again. When you save a change, the apartment goes off the list until our team checks it
        again.
      </p>
      {apt.status === "rejected" && apt.admin_note && (
        <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Reason it was not approved: {apt.admin_note}
        </p>
      )}
      <EditApartmentForm apt={{ ...apt, media }} userId={user.id} />
    </main>
  );
}
