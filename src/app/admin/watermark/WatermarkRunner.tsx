"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { compressApartmentPhoto } from "@/lib/compressImage";

type Item = { table: "listing_media" | "vacant_media"; id: string; url: string; owner: string };
type Status = { waiting: number; backedUp: number; batch: Item[] };

const API = "/api/admin/watermark-existing";
const MAX_BYTES = 4_000_000;
const BTN = "inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60";

async function readJson(res: Response) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export default function WatermarkRunner() {
  const [waiting, setWaiting] = useState<number | null>(null);
  const [backedUp, setBackedUp] = useState(0);
  const [busy, setBusy] = useState<"" | "mark" | "restore" | "cleanup">("");
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [sample, setSample] = useState("");
  const { ask, dialog } = useConfirm();
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    const res = await fetch(`${API}?mode=mark&limit=1`, { cache: "no-store" });
    const j = await readJson(res);
    if (!res.ok) {
      setMessage(j.error ?? "Could not load the numbers.");
      return;
    }
    setWaiting(j.waiting);
    setBackedUp(j.backedUp);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Draws the mark in this browser, then sends the finished photo to the server, which keeps the backup
  async function markOne(item: Item) {
    const res = await fetch(item.url, { cache: "no-store" });
    if (!res.ok) throw new Error("could not download the photo");
    const blob = await res.blob();
    const src = new File([blob], "photo", { type: blob.type || "image/jpeg" });
    const out = await compressApartmentPhoto(src, item.owner);
    if (out === src || out.type !== "image/jpeg") throw new Error("this photo could not be read");
    if (out.size > MAX_BYTES) throw new Error("the marked photo is too big");
    const form = new FormData();
    form.append("table", item.table);
    form.append("id", item.id);
    form.append("file", out);
    const up = await fetch(API, { method: "POST", body: form });
    const j = await readJson(up);
    if (!up.ok) throw new Error(j.error ?? "the server refused it");
    return j as { ok?: boolean; skipped?: boolean; url?: string };
  }

  async function run(limitTotal: number) {
    if (busy) return;
    setBusy("mark");
    setMessage("");
    stopRef.current = false;
    let count = 0;
    const skip: string[] = [];
    const errors: string[] = [];
    try {
      while (!stopRef.current && count < limitTotal) {
        const q = `${API}?mode=mark&limit=10${skip.length ? `&exclude=${skip.join(",")}` : ""}`;
        const res = await fetch(q, { cache: "no-store" });
        const s: Status & { error?: string } = await readJson(res);
        if (!res.ok) throw new Error(s.error ?? "could not load the next photos");
        setWaiting(s.waiting);
        setBackedUp(s.backedUp);
        if (!s.batch || s.batch.length === 0) break;
        for (const item of s.batch) {
          if (stopRef.current || count >= limitTotal) break;
          try {
            const r = await markOne(item);
            if (r.url && limitTotal === 1) setSample(r.url);
            count += 1;
            setDone((d) => d + 1);
          } catch (e) {
            skip.push(item.id);
            errors.push(`${item.id.slice(0, 8)}: ${e instanceof Error ? e.message : "failed"}`);
            setFailed([...errors]);
          }
        }
      }
      setMessage(stopRef.current ? "Stopped." : "Finished this run.");
    } catch (e) {
      setMessage(e instanceof Error ? `Stopped: ${e.message}` : "Stopped.");
    }
    setBusy("");
    load();
  }

  async function restoreAll() {
    if (busy) return;
    if (!(await ask("The original (unmarked) photos will be put back for everything this tool marked.", { title: "Put back the originals?", confirmLabel: "Yes, put them back" }))) return;
    setBusy("restore");
    setMessage("");
    stopRef.current = false;
    let n = 0;
    const skip: string[] = [];
    try {
      while (!stopRef.current) {
        const res = await fetch(`${API}?mode=restore&limit=10${skip.length ? `&exclude=${skip.join(",")}` : ""}`, {
          cache: "no-store",
        });
        const s: Status & { error?: string } = await readJson(res);
        if (!res.ok) throw new Error(s.error ?? "could not load the photos");
        if (!s.batch || s.batch.length === 0) break;
        for (const item of s.batch) {
          if (stopRef.current) break;
          const r = await fetch(API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "restore", table: item.table, id: item.id }),
          });
          if (r.ok) n += 1;
          else skip.push(item.id);
        }
      }
      setMessage(`Put back ${n} original photo${n === 1 ? "" : "s"}.${skip.length ? ` ${skip.length} could not be restored.` : ""}`);
    } catch (e) {
      setMessage(e instanceof Error ? `Stopped: ${e.message}` : "Stopped.");
    }
    setBusy("");
    load();
  }

  async function deleteBackups() {
    if (busy) return;
    if (
      !(await ask("After this, the unmarked photos are gone for good and cannot be restored.", {
        title: "Delete the backed-up originals?",
        confirmLabel: "Yes, delete them",
        tone: "danger",
      }))
    )
      return;
    setBusy("cleanup");
    setMessage("");
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "cleanup" }),
      });
      const j = await readJson(res);
      if (!res.ok) throw new Error(j.error ?? "failed");
      setMessage(j.done ? `Backups deleted (${j.removed} files).` : `Deleted ${j.removed} files. Press the button again to finish.`);
    } catch (e) {
      setMessage(e instanceof Error ? `Could not delete: ${e.message}` : "Could not delete.");
    }
    setBusy("");
    load();
  }

  return (
    <div className="mt-6 space-y-5">
      {dialog}
      <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <p className="text-sm text-slate-600">Photos still waiting for the mark</p>
        <p className="mt-1 text-4xl font-extrabold text-slate-900">{waiting === null ? "…" : waiting}</p>
        <p className="mt-2 text-sm text-slate-600">
          Marked in this visit: <b>{done}</b> · Failed: <b>{failed.length}</b> · Backups kept: <b>{backedUp}</b>
        </p>
      </div>

      <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">Step 1: test with one photo</h2>
        <p className="mt-1 text-sm text-slate-600">
          Marks a single photo. Open it to check the mark looks right before you do the rest.
        </p>
        <button
          type="button"
          disabled={!!busy || waiting === 0}
          onClick={() => run(1)}
          className={`${BTN} mt-3 bg-slate-800 text-white hover:bg-slate-900`}
        >
          {busy === "mark" ? "Working…" : "Mark one photo"}
        </button>
        {sample && (
          <p className="mt-3 text-sm">
            <a href={sample} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
              Open the marked photo
            </a>
          </p>
        )}
      </div>

      <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">Step 2: mark all the rest</h2>
        <p className="mt-1 text-sm text-slate-600">
          Keep this page open while it works. You can stop at any time and start again later; photos already
          marked are never marked twice.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!!busy || waiting === 0}
            onClick={() => run(100000)}
            className={`${BTN} bg-brand-600 text-white hover:bg-brand-700`}
          >
            {busy === "mark" ? "Working…" : "Mark all photos"}
          </button>
          {busy === "mark" && (
            <button
              type="button"
              onClick={() => {
                stopRef.current = true;
              }}
              className={`${BTN} bg-white text-slate-700 ring-1 ring-slate-300`}
            >
              Stop
            </button>
          )}
        </div>
      </div>

      {message && <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-800">{message}</p>}
      {failed.length > 0 && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">These photos could not be marked (they are left as they were):</p>
          <ul className="mt-1 list-disc pl-5">
            {failed.slice(0, 15).map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">Safety</h2>
        <p className="mt-1 text-sm text-slate-600">
          If something looks wrong, you can put the originals back. When you are happy (after a few days), delete the
          backups, so the unmarked photos are not kept longer than needed.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!!busy || backedUp === 0}
            onClick={restoreAll}
            className={`${BTN} bg-white text-slate-700 ring-1 ring-slate-300`}
          >
            {busy === "restore" ? "Restoring…" : "Put the originals back"}
          </button>
          <button
            type="button"
            disabled={!!busy || backedUp === 0}
            onClick={deleteBackups}
            className={`${BTN} bg-red-600 text-white hover:bg-red-700`}
          >
            {busy === "cleanup" ? "Deleting…" : "Delete the backups"}
          </button>
        </div>
      </div>
    </div>
  );
}
