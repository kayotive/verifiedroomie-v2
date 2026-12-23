"use client";

import { useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * A search form that applies itself: every time a choice changes, the page is searched again at once,
 * so nobody has to press a Search button. It still works like a normal GET form, so every choice lives in the address.
 * Choosing a different city or town clears the area, because the areas belong to the city.
 */
export default function AutoFilterForm({
  action,
  className,
  children,
}: {
  /** The page to search. Leave out for the current page. */
  action?: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function apply(changed?: string) {
    const form = ref.current;
    if (!form) return;
    const params = new URLSearchParams();
    new FormData(form).forEach((v, k) => {
      if (typeof v !== "string" || v === "") return;
      if (k === "page") return; // a new search starts on page 1
      if (changed === "state" && k === "area") return; // a new city or town: the old area no longer applies
      params.set(k, v);
    });
    const qs = params.toString();
    const base = action ?? window.location.pathname;
    router.push(qs ? `${base}?${qs}` : base, { scroll: false });
  }

  return (
    <form
      ref={ref}
      method="get"
      action={action}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement | HTMLSelectElement;
        // Typing in a box waits for a short pause. Choosing from a list or ticking a box applies at once.
        if (t.tagName === "INPUT" && (t.type === "text" || t.type === "number" || t.type === "search")) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(t.name), 600);
        } else {
          apply(t.name);
        }
      }}
    >
      {children}
    </form>
  );
}
