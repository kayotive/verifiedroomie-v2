import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Admin only: downloads the successful purchases (for the dates chosen) as a CSV file for the accountant.
// The database function checks that the caller is an admin, so anyone else gets nothing.
type Row = {
  paid_at: string;
  tx_ref: string;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_type: string | null;
  account_left: boolean;
  plan_id: string;
  points: number;
  amount_kobo: number;
  by_hand: boolean;
  credit_note: string | null;
};

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// A cell that starts with = + - @ could run as a formula in Excel, so it is prefixed with a quote.
function cell(v: string | number | boolean | null | undefined) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const from = isDate(sp.get("from")) ? sp.get("from") : null;
  const to = isDate(sp.get("to")) ? sp.get("to") : null;

  const { data, error } = await supabase.rpc("admin_audit", { p_section: "money", p_from: from, p_to: to });
  if (error) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const rows = ((data as { rows?: Row[] } | null)?.rows ?? []) as Row[];
  const head = ["Paid at (Lagos)", "Reference", "Name", "Email", "Role", "Account left", "Package", "Points", "Amount (NGN)", "Added by hand", "Note"];
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        new Date(r.paid_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }),
        r.tx_ref,
        r.buyer_name,
        r.buyer_email,
        r.buyer_type,
        r.account_left ? "yes" : "no",
        r.plan_id,
        r.points,
        r.amount_kobo / 100,
        r.by_hand ? "yes" : "no",
        r.credit_note,
      ]
        .map(cell)
        .join(",")
    );
  }
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="verifiedroomie-purchases-${from ?? "start"}-to-${to ?? "today"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
