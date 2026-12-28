"use client";

import RequestAnswer from "@/components/RequestAnswer";

// Accept or decline a connection request (owner <-> seeker). The work is done in RequestAnswer.
export default function RequestActions({
  id,
  isOwner,
  listingId,
}: {
  id: string;
  isOwner: boolean;
  listingId?: string | null;
}) {
  return <RequestAnswer kind="connection" id={id} isOwner={isOwner} listingId={listingId} />;
}
