import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Admin only: downloads what one audit tab shows (for the dates chosen) as a CSV file.
// The database function checks that the caller is an admin, so anyone else gets nothing.
// The money tab keeps its own, more detailed download (/api/admin/audit/purchases).

const TABS = ["overview", "points", "roles", "activity", "business", "flags", "documents", "checks"] as const;
type Tab = (typeof TABS)[number];

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// A cell that starts with = + - @ could run as a formula in Excel, so it is prefixed with a quote.
function cell(v: string | number | boolean | null | undefined) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

type Cell = string | number | boolean | null | undefined;
type Series = { grain?: string; rows?: { label: string; day: string; n: number }[] };
type Counts = Record<string, number>;

const lagos = (d: string) => new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos" });

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const tab = (TABS as readonly string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as Tab) : null;
  if (!tab) return NextResponse.json({ error: "Unknown tab." }, { status: 400 });
  const from = isDate(sp.get("from")) ? sp.get("from") : null;
  const to = isDate(sp.get("to")) ? sp.get("to") : null;

  const { data, error } = await supabase.rpc("admin_audit", { p_section: tab, p_from: from, p_to: to });
  if (error) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (data ?? {}) as any;

  const out: string[] = [];
  const line = (cells: Cell[]) => out.push(cells.map(cell).join(","));
  const gap = () => {
    if (out.length) out.push("");
  };
  const table = (title: string, head: string[], rows: Cell[][]) => {
    gap();
    line([title]);
    line(head);
    if (rows.length === 0) line(["Nothing in these dates"]);
    rows.forEach(line);
  };
  const series = (title: string, s: Series | undefined, unit = "Count", div = 1) =>
    table(
      `${title} (per ${s?.grain ?? "day"})`,
      ["Period", "Date", unit],
      (s?.rows ?? []).map((r) => [r.label, r.day, Number(r.n) / div])
    );
  const counts = (title: string, c: Counts | undefined) =>
    table(title, ["Item", "Count"], Object.entries(c ?? {}).map(([k, n]) => [k.replace(/_/g, " "), n]));

  line([`VerifiedRoomie audit: ${tab}`, `From ${from ?? "the start"}`, `To ${to ?? "today"}`, "Lagos time"]);

  if (tab === "overview") {
    series("People joining", d.series, "People joined");
    counts("Who joined, by role", d.joined_by_role);
    counts("Who joined, by gender", d.joined_by_gender);
    table("Totals", ["Item", "Count"], [
      ["Joined in these dates", d.joined_period],
      ["Active in these dates", d.active_period],
      ["Accounts deleted in these dates", d.left_period],
      ["People on the app now", d.total_users],
    ]);
  } else if (tab === "points") {
    series("Points sold", d.sold_series, "Points");
    series("Points spent", d.spent_series, "Points");
    table(
      "Where points came from and went",
      ["Reason", "Entries", "Points"],
      (d.by_reason ?? []).map((r: { reason: string; count: number; points: number }) => [r.reason.replace(/_/g, " "), r.count, r.points])
    );
    table("Points held now", ["Item", "Points"], [["In circulation", d.in_circulation]]);
  } else if (tab === "roles") {
    table(
      "Role changes",
      ["When (Lagos)", "Name", "From", "To", "Times changed"],
      (d.rows ?? []).map((r: { at: string; name: string | null; from_type: string | null; to_type: string | null; times: number }) => [
        lagos(r.at),
        r.name,
        r.from_type,
        r.to_type,
        r.times,
      ])
    );
  } else if (tab === "activity") {
    series("Connection requests made", d.requests_series, "Requests");
    counts("Connection requests, by state", d.requests);
    counts("Looking-together groups created, by state", d.groups);
    counts("Agent apartments posted, by state", d.apartments);
    counts("Owner apartments created, by state", d.listings);
    counts("ID checks sent in, by state", d.id_checks);
    table("Other", ["Item", "Count"], [
      ["People who joined a group", d.group_members],
      ["Apartment contacts made by groups", d.vacant_contacts],
    ]);
  } else if (tab === "business") {
    table(
      "From joining to paying (people who joined in these dates)",
      ["Step", "People"],
      (d.funnel ?? []).map((f: { step: string; n: number }) => [f.step, f.n])
    );
    series("Money in", d.money_series, "Naira", 100);
    series("Points sold", d.sold_series, "Points");
    series("Points spent", d.spent_series, "Points");
    counts("Connection requests, by state", d.requests);
  } else if (tab === "flags") {
    const rows: Cell[][] = [];
    for (const f of (d.flags ?? []) as { title: string; people: { name: string | null; detail: string }[] }[]) {
      for (const p of f.people ?? []) rows.push([f.title, p.name, p.detail]);
    }
    table("Warning flags (live, the dates do not apply)", ["Flag", "Person", "Detail"], rows);
  } else if (tab === "documents") {
    table(
      "ID documents opened by admins",
      ["When (Lagos)", "Admin", "Person", "Document"],
      (d.rows ?? []).map((r: { at: string; admin_name: string | null; person_name: string | null; doc_kind: string | null }) => [
        lagos(r.at),
        r.admin_name,
        r.person_name,
        r.doc_kind,
      ])
    );
  } else if (tab === "checks") {
    table(
      "Amount mismatches",
      ["When (Lagos)", "Reference", "Expected (NGN)", "Paystack reported", "Note"],
      (d.mismatches ?? []).map((m: { at: string; tx_ref: string; expected_kobo: number; squad_amount: number; note: string | null }) => [
        lagos(m.at),
        m.tx_ref,
        Number(m.expected_kobo) / 100,
        m.squad_amount,
        m.note,
      ])
    );
    table("Live totals", ["Item", "Value"], [
      ["Points recorded in the ledger", d.ledger_total],
      ["Points held by people", d.in_circulation],
      ["Paid without a date", d.paid_without_date],
      ["Waiting over an hour", d.waiting_over_hour],
    ]);
  }

  const name = `audit-${tab}-${from ?? "start"}-to-${to ?? "today"}.csv`;
  return new NextResponse("﻿" + out.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
