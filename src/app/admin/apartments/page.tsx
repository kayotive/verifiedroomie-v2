import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminListingActions from "@/app/admin/duplicates/AdminListingActions";
import EnlargeImage from "@/app/admin/identity/EnlargeImage";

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
  profiles: { full_name: string; avatar_url: string | null };
  listing_media: { kind: string; category: string | null; path: string; taken_in_app: boolean }[];
};

export default async function AdminApartmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const onlyLive = sp.live === "1";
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
    .select("id, area, place_name, apartment_type, profiles(full_name, avatar_url), listing_media(kind, category, path, taken_in_app)")
    .eq("status", "published")
    .eq("apartment_verified", false)
    .order("created_at", { ascending: true });
  const all = (listingRows ?? []) as unknown as ListingRow[];
  const roomPhotos = (l: ListingRow) => l.listing_media.filter((m) => m.kind === "photo" && m.category !== "owner_in_room");
  const selfOf = (l: ListingRow) => l.listing_media.find((m) => m.category === "owner_in_room");
  const liveOf = (l: ListingRow) => roomPhotos(l).filter((m) => m.taken_in_app).length;
  const photosOf = (l: ListingRow) => roomPhotos(l).length;
  const withSelf = all.filter((l) => !!selfOf(l)).length;
  const listings = onlyLive ? all.filter((l) => !!selfOf(l)) : all;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold text-gray-900">Admin: owner apartment verification</h1>
      <p className="mb-5 text-sm text-gray-500">
        Owners who list a room can earn the Apartment verified badge. Open the apartment, check that the photos and
        location look genuine, then mark it verified. Not sure about one? Ask the owner for proof, and remove the apartment if they cannot give it.
      </p>

      <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
        <b>🤳 Owner in the apartment</b> means the owner added a photo of themselves inside the apartment. Compare the face
        with the profile photo: it is a sign the apartment belongs to this person, even if they have not sent an ID.{" "}
        <b>📷 Taken in the app</b> means the owner snapped that photo with the in-app camera while using the app, so it
        is a good sign the photos were taken at the apartment. It is a cue, not proof: always still look at the photos
        and the location. Photos chosen from the phone&apos;s gallery do not get this mark.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold text-gray-900">Apartments not yet verified ({listings.length})</h2>
        <Link
          href={onlyLive ? "/admin/apartments" : "/admin/apartments?live=1"}
          className="rounded-full border border-emerald-600 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
        >
          {onlyLive ? "Show all" : `Only with a photo of the owner (${withSelf})`}
        </Link>
      </div>
      {listings.length === 0 ? (
        <p className="text-sm text-gray-500">No unverified apartments.</p>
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
              {selfOf(l) ? (
                <div className="mt-2 flex items-center gap-3 rounded-xl bg-emerald-50 p-2">
                  <div className="text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {l.profiles.avatar_url ? <EnlargeImage src={l.profiles.avatar_url} alt="Profile photo" className="h-20 w-20 rounded-xl object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-slate-200 text-xs text-slate-600">No profile photo</div>}
                    <p className="mt-0.5 text-[11px] font-semibold text-slate-600">Profile photo</p>
                  </div>
                  <div className="text-center">
                    <EnlargeImage src={supabase.storage.from("listing-media").getPublicUrl(selfOf(l)!.path).data.publicUrl} alt="Owner in the apartment" className="h-20 w-20 rounded-xl object-cover" />
                    <p className="mt-0.5 text-[11px] font-semibold text-emerald-800">🤳 In the apartment</p>
                  </div>
                </div>
              ) : (
                <p className="mt-1 inline-block rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                  No photo of the owner in the apartment
                </p>
              )}
              <br />
              {liveOf(l) > 0 ? (
                <p className="mt-1 inline-block rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                  📷 {liveOf(l)} of {photosOf(l)} photos taken in the app
                </p>
              ) : (
                <p className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  No photos taken in the app (all chosen from files)
                </p>
              )}
              <br />
              <Link href={`/listings/${l.id}?from=apartments`} className="mt-1 inline-block text-sm font-semibold text-emerald-700">
                Open apartment
              </Link>
              <AdminListingActions listingId={l.id} verified={false} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}