import { redirect } from "next/navigation";

// Roommate requests now live on the main Requests page, together with every other kind of request.
export default function RoommateRequestsRedirect() {
  redirect("/requests");
}
