import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { sendTestPush } from "@/lib/webPush";

// "Send me a test alert": sends one alert to the phones saved for the person who is logged in
// and says what Google answered. Only ever sends to your own phones.
export async function POST() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in first." }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "Server is not set up" }, { status: 500 });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const out = await sendTestPush(admin, user.id);
  return NextResponse.json(out);
}
