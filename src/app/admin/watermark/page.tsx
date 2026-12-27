import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import WatermarkRunner from "./WatermarkRunner";

// Adds the faint VerifiedRoomie mark to apartment photos that were uploaded before the mark existed.
export default async function AdminWatermarkPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  return (
    <main className="mx-auto max-w-xl px-5 pb-12 pt-8">
      <Link href="/admin" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Mark old apartment photos</h1>
      <p className="mt-1 text-slate-600">
        New apartment photos get the faint VerifiedRoomie mark automatically. This tool adds it to the photos uploaded
        earlier. Before a photo is changed, its original is copied to a private backup.
      </p>
      <WatermarkRunner />
    </main>
  );
}
