import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill } from "@/components/ui";
import PhotoViewer from "@/components/PhotoViewer";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { photoLabel, prettyPhone, waLink } from "@/lib/vacant";
import ContactVacant from "./ContactVacant";
import ReportAgent from "./ReportAgent";

type Detail = {
  id: string;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  description: string;
  available_from: string | null;
  agent_name: string;
  agent_photo: string | null;
  agent_id_verified: boolean;
  agent_founding?: boolean;
  contacted: boolean;
  can_contact?: boolean;
  refunded?: boolean;
  whatsapp: string | null;
  media: { kind: string; category: string | null; path: string }[];
};

export default async function VacantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
  if (me.user_type === "owner") redirect("/dashboard");
  if (me.user_type === "agent") redirect("/agent");

  const { data, error } = await supabase.rpc("get_vacant", { p_id: id });
  if (error || !data) {
    return (
      <main className="mx-auto max-w-lg px-5 py-12 text-center">
        <h1 className="text-2xl font-extrabold text-slate-900">This apartment is not available</h1>
        <p className="mt-2 text-slate-600">
          {error?.message.includes("complete")
            ? "Vacant apartments open when your group is complete."
            : "It may have been rented, paused or removed."}
        </p>
        <Link
          href="/vacant"
          className="mt-6 inline-block rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Back to vacant apartments
        </Link>
      </main>
    );
  }
  const d = data as Detail;
  const url = (p: string) => supabase.storage.from("listing-media").getPublicUrl(p).data.publicUrl;
  const photos = d.media.filter((m) => m.kind === "photo");
  const video = d.media.find((m) => m.kind === "video");

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link href="/vacant" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>

      <div className="mt-4">
        <PhotoViewer
          photos={photos.map((m) => ({ url: url(m.path), label: photoLabel(m.category) }))}
          gridClass="grid gap-2 sm:grid-cols-2"
          thumbClass="h-44 w-full rounded-2xl object-cover"
          firstClass="h-72 w-full rounded-2xl object-cover"
          firstWrapClass="sm:col-span-2"
        />
        {video && (
          <div className="mt-3">
            <h2 className="mb-1 font-semibold text-slate-900">Walkthrough video</h2>
            <video controls preload="metadata" src={url(video.path)} className="w-full rounded-2xl" />
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Pill tone="brand">{GROUP_TYPE_LABELS[d.apartment_type] ?? d.apartment_type}</Pill>
        <Pill>📍 {groupPlace(d.state, d.area)}</Pill>
        {d.available_from && <Pill>Available from {new Date(d.available_from).toLocaleDateString("en-GB")}</Pill>}
      </div>

      <p className="mt-4 text-3xl font-extrabold text-slate-900">
        {naira(d.yearly_rent)}
        <span className="text-base font-semibold text-slate-500"> / year</span>
      </p>
      <p className="mt-4 whitespace-pre-line text-slate-700">{d.description}</p>

      <div className="mt-4 flex items-center gap-3">
        <Avatar src={d.agent_photo} name={d.agent_name} size={48} />
        <p className="text-sm font-medium text-slate-600">
          Posted by agent {d.agent_name}
          {d.agent_id_verified ? " · 🪪 ID verified" : ""}
          {d.agent_founding ? " · ⭐ Founding agent" : ""}
        </p>
      </div>
      {d.agent_id_verified && (
        <p className="mt-1 text-xs text-slate-500">
          ID verified means our team checked this agent&apos;s ID document. It does not mean we have seen the apartment
          or vouch for their agency. Always view the place in person first.
        </p>
      )}

      <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
        {d.contacted && d.whatsapp ? (
          <>
            <p className="font-bold text-slate-900">Agent WhatsApp: {prettyPhone(d.whatsapp)}</p>
            <a
              href={waLink(
                d.whatsapp,
                `Hello, my group found your ${GROUP_TYPE_LABELS[d.apartment_type] ?? "apartment"} in ${d.area} on VerifiedRoomie. Is it still available?`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block rounded-xl bg-green-600 px-5 py-3 font-semibold text-white shadow-sm hover:bg-green-700"
            >
              Message on WhatsApp
            </a>
          </>
        ) : d.contacted ? (
          <p className="text-slate-700">
            {d.refunded
              ? "You took your Connect Point back for this apartment, so the agent's number is hidden."
              : "This agent is no longer available."}
          </p>
        ) : d.can_contact === false ? (
          <p className="text-slate-700">
            You can look around now. Contacting this agent opens when your group is full.
          </p>
        ) : (
          <ContactVacant apartmentId={d.id} points={me.connect_points} />
        )}
      </div>

      <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Safety: always see the apartment in person before you pay anything, and never pay to someone you have
        not met. Go to the viewing with at least a friend, or with your group, and do not go alone. VerifiedRoomie
        does not collect rent.
      </p>

      <ReportAgent apartmentId={d.id} />
    </main>
  );
}
