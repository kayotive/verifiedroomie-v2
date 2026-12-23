import { createClient } from "@/lib/supabase/server";
import HeaderClient from "./HeaderClient";
import FeedbackButton from "./FeedbackButton";
import WhatsAppHelp from "./WhatsAppHelp";

export default async function SiteHeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <>
        <HeaderClient viewer={null} />
        <WhatsAppHelp />
      </>
    );
  }

  const { data: p } = await supabase
    .from("profiles")
    .select("full_name, avatar_url, user_type, is_admin, id_verified, is_suspended, connect_points")
    .eq("id", user.id)
    .single();

  const { count } = await supabase
    .from("connections")
    .select("id", { count: "exact", head: true })
    .eq("receiver_id", user.id)
    .eq("status", "pending");

  // Roommate requests waiting for me count on the Requests badge too
  let roommatePending = 0;
  if (p?.user_type === "seeker") {
    const { data: rp } = await supabase.rpc("my_roommate_pending_count");
    roommatePending = Number(rp ?? 0) || 0;
  }

  const { count: unread } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);

  return (
    <>
      <HeaderClient
        viewer={{
          name: p?.full_name ?? "",
          avatarUrl: p?.avatar_url ?? null,
          role: p?.user_type ?? null,
          isAdmin: !!p?.is_admin,
          idVerified: !!p?.id_verified,
          isSuspended: !!p?.is_suspended,
          pendingRequests: (count ?? 0) + roommatePending,
          unreadNotifications: unread ?? 0,
          points: p?.connect_points ?? 0,
        }}
      />
      {/* Feedback button: only for members who finished setup and are not suspended */}
      {p?.user_type && !p?.is_suspended && (
        <>
          <WhatsAppHelp above />
          <FeedbackButton />
        </>
      )}
    </>
  );
}