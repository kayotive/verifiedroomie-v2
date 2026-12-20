"use client";

import { useState } from "react";
import ConnectConfirm from "@/components/ConnectConfirm";

export default function ConnectButton({
  receiverId,
  listingId = null,
  points,
  name,
}: {
  receiverId: string;
  listingId?: string | null;
  points: number;
  name?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={() => setOpen(true)}
        className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700"
      >
        Send a connection request
      </button>
      <p className="text-center text-xs text-gray-500">
        {points < 1
          ? "You have no Connect Points left. Tap the button to see the packages."
          : `Uses 1 Connect Point. You have ${points} left.`}
      </p>

      <ConnectConfirm
        open={open}
        onClose={() => setOpen(false)}
        receiverId={receiverId}
        listingId={listingId}
        points={points}
        name={name}
        tone="emerald"
      />
    </div>
  );
}
