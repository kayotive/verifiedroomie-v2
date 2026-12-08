import { redirect } from "next/navigation";

// This page was split in two. Old links and bookmarks still land somewhere useful.
export default function OldVerificationsPage() {
  redirect("/admin/identity");
}
