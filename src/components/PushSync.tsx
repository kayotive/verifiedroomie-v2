"use client";

import { useEffect } from "react";
import { syncPush } from "@/lib/pushClient";

/** Keeps a phone's alert address up to date and unlinks it from the wrong account. Renders nothing. */
export default function PushSync() {
  useEffect(() => {
    syncPush();
  }, []);
  return null;
}
