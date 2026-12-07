"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Pill } from "@/components/ui";
import PhotoViewer from "@/components/PhotoViewer";
import ReviewVacant from "@/app/admin/vacant/ReviewVacant";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { VACANT_STATUS_LABELS, photoLabel, prettyPhone } from "@/lib/vacant";

type Apt = {
  id: string;
  agent_name: string;
  agent_photo: string | null;
  agent_id_verified: boolean;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  description: string;
  whatsapp: string;
  status: string;
  contact_count: number;
  media: { kind: string; category: string | null; path: string }[];
};

/** Inside a report: a button that opens the reported apartment in a pop-up. Close it and you are back on the report. */
export default function ReportedVacant({ apartmentId }: { apartmentId: string }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Apt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("admin_get_vacant", { p_id: apartmentId });
    setLoading(false);
    if (error) return setError(error.message);
    if (!data) return setError("This apartment could not be found. The agent may have deleted it.");
    setD(data as Apt);
  }, [apartmentId]);

  useEffect(() => {
    if (open && !d) load();
  }, [open, d, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const url = (p: string) => createClient().storage.from("listing-media").getPublicUrl(p).data.publicUrl;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 w-full rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700"
      >
        🏠 View the reported apartment
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reported apartment"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-extrabold text-slate-900">Reported apartment</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-full p-2 text-xl leading-none text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            {loading && !d && <p className="mt-4 text-sm text-slate-500">Loading...</p>}
            {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            {d && (
              <div className="mt-3 flex flex-col gap-4 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Pill tone={d.status === "published" ? "green" : d.status === "pending" ? "amber" : "slate"}>
                    {VACANT_STATUS_LABELS[d.status] ?? d.status}
                  </Pill>
                  <Pill tone="brand">{GROUP_TYPE_LABELS[d.apartment_type] ?? d.apartment_type}</Pill>
                  <Pill>📍 {groupPlace(d.state, d.area)}</Pill>
                </div>
                <p className="text-xl font-extrabold text-slate-900">
                  {naira(d.yearly_rent)} <span className="text-sm font-semibold text-slate-500">/ year</span>
                </p>
                <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                  <Avatar src={d.agent_photo} name={d.agent_name} size={56} />
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-slate-900">{d.agent_name}</p>
                    <p className="text-slate-600">
                      {d.agent_id_verified ? "🪪 ID verified" : "ID not verified"} · WhatsApp {prettyPhone(d.whatsapp)} ·{" "}
                      {d.contact_count} contact{d.contact_count === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <p className="whitespace-pre-line text-slate-700">{d.description}</p>
                <PhotoViewer
                  photos={d.media
                    .filter((m) => m.kind === "photo")
                    .map((m) => ({ url: url(m.path), label: photoLabel(m.category) }))}
                />
                <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                  Rejecting a live apartment takes it down and tells the agent. To stop the agent completely, suspend
                  them on the report card.
                </p>
                {(d.status === "pending" || d.status === "published") && <ReviewVacant id={d.id} status={d.status} />}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
