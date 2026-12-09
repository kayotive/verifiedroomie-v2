import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminListingActions from "@/app/admin/duplicates/AdminListingActions";

const typeLabels: Record<string, string> = {
  self_contained: "Self-contained",
  "1_bedroom": "1 Bedroom",
  "2_bedroom": "2 Bedroom",
  "3_bedroom": "3 Bedroom",
  other: "Other",
};

type ListingRow = {
  id: string;
  area: string | null;
  place_name: string | null;
  apartment_type: string | null;
  profiles: { full_name: string };
};

export default async function AdminApartmentsPage() {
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

  const { data: listingRows } = await supabase
    .from("listings")
    .select("id, area, place_name, apartment_type, profiles(full_name)")
    .eq("status", "published")
    .eq("apartment_verified", false)
    .order("created_at", { ascending: true });
  const listings = (listingRows ?? []) as unknown as ListingRow[];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold text-gray-900">Admin: owner apartment verification</h1>
      <p className="mb-5 text-sm text-gray-500">
        Owners who list a room can earn the Apartment verified badge. Open the listing, check that the photos, video and
        location look genuine, then mark it verified. Not sure about one? Ask the owner for proof, and remove the listing if they cannot give it.
      </p>

      <h2 className="mb-2 font-semibold text-gray-900">
        Apartments not yet verified ({listings.length})
      </h2>
      {listings.length === 0 ? (
        <p className="text-sm text-gray-500">No unverified listings.</p>
      ) : (
        <ul className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {listings.map((l) => (
            <li key={l.id} className="rounded-2xl border border-gray-200 p-3">
              <p className="font-semibold text-gray-900">
                {typeLabels[l.apartment_type ?? "other"]} · {l.area}
              </p>
              <p className="text-sm text-gray-600">
                {l.place_name} · owner: {l.profiles.full_name || "New user"}
              </p>
              <Link href={`/listings/${l.id}?from=apartments`} className="mt-1 inline-block text-sm font-semibold text-emerald-700">
                Open listing
              </Link>
              <AdminListingActions listingId={l.id} verified={false} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}