"use client";

import { useState } from "react";
import ConnectConfirm from "@/components/ConnectConfirm";

/** The Connect button on a seeker card. Opens the same in-app box as owner requests: cost first, then the buy window if the person has no points. */
export default function RoommateConnectButton({
  receiverId,
  points,
  name,
  summary,
  avatarUrl,
}: {
  receiverId: string;
  points: number;
  name: string;
  summary?: string;
  avatarUrl?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
      >
        Connect · 1 point
      </button>
      <ConnectConfirm
        open={open}
        onClose={() => setOpen(false)}
        receiverId={receiverId}
        points={points}
        name={name}
        summary={summary}
        avatarUrl={avatarUrl}
        rpcName="send_roommate_request"
        rpcArgs={{ p_user: receiverId }}
        days={3}
        noun="roommate request"
      />
    </>
  );
}
