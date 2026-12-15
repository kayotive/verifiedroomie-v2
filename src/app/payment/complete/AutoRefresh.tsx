"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// While a payment is still being confirmed, ask the page again every few seconds (up to about
// a minute) so the person sees the result without having to refresh.
export default function AutoRefresh({ tries = 10, everyMs = 6000 }: { tries?: number; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      router.refresh();
      if (n >= tries) clearInterval(id);
    }, everyMs);
    return () => clearInterval(id);
  }, [router, tries, everyMs]);
  return null;
}
