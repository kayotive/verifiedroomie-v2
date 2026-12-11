import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { IdReviewActions } from "./IdReviewActions";
import EnlargeImage from "./EnlargeImage";

const docLabels: Record<string, string> = {
  nin: "NIN",
  passport: "International Passport",
  drivers_licence: "Driver's Licence",
  voters_card: "Voter's Card",
};

type PendingId = {
  id: string;
  document_type: string;
  document_path: string;
  user_id: string;
  created_at: string;
  profiles: { full_name: string; avatar_url: string | null };
};

export default async function AdminIdentityPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data: idRows } = await supabase
    .from("id_verifications")
    .select("id, user_id, document_type, document_path, created_at, profiles(full_name, avatar_url)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  const pending = (idRows ?? []) as unknown as PendingId[];

  // Short-lived private links (5 minutes) so documents are never public
  const docs = await Promise.all(
    pending.map(async (r) => {
      const { data } = await supabase.storage
        .from("id-documents")
        .createSignedUrl(r.document_path, 300);
      return { ...r, url: data?.signedUrl ?? null };
    })
  );

  // Write down that this admin opened these documents (shown in Admin: audit > Documents)
  if (docs.some((d) => d.url)) {
    await supabase.rpc("log_document_views", {
      p_items: docs.filter((d) => d.url).map((d) => ({ person_id: d.user_id, kind: "id_document" })),
    });
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold text-gray-900">Admin: identity verification</h1>
      <p className="mb-5 text-sm text-gray-500">
        Owners, seekers and agents upload an ID document to get the ID verified badge (agents need it before they can post). Check that the name and the face match their
        profile, then approve it, or reject it with a note they will read. Only admins can see these documents.
      </p>

      <h2 className="mb-2 font-semibold text-gray-900">Waiting for your check ({docs.length})</h2>
      {docs.length === 0 ? (
        <p className="mb-6 text-sm text-gray-500">Nothing waiting for review.</p>
      ) : (
        <ul className="mb-6 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {docs.map((d) => (
            <li key={d.id} className="rounded-2xl border border-gray-200 p-3">
              <div className="flex flex-col items-start gap-1">
  <EnlargeImage
    src={d.profiles.avatar_url}
    alt="Profile photo"
    className="h-14 w-14 rounded-full border border-gray-200 object-cover"
    placeholder={
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-[10px] text-gray-400">
        No photo
      </div>
    }
  />
  <p className="font-semibold text-gray-900">{d.profiles.full_name || "New user"}</p>
</div>
              <p className="text-sm text-gray-600">{docLabels[d.document_type]}</p>
              {d.url ? (
                d.document_path.toLowerCase().endsWith(".pdf") ? (
                  <a href={d.url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-emerald-700">
                    Open PDF →
                  </a>
                ) : (
                  <div className="mt-2">
                    <EnlargeImage src={d.url} alt="Submitted ID document" className="w-full rounded-xl border border-gray-200" />
                  </div>
                )
              ) : (
                <p className="mt-2 text-sm text-red-700">Could not load the document.</p>
              )}
              <IdReviewActions id={d.id} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}