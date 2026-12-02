"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

// False when no key is set (for example on your own computer): the check is skipped.
export const TURNSTILE_ENABLED = SITE_KEY !== "";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SCRIPT_TRIES = 4; // download attempts, 1 to 3 seconds apart
const CHECK_TRIES = 3; // times the check is retried after an error or a stall
const STUCK_MS = 15000; // no answer after this long counts as a stall

let pending: Promise<void> | null = null;

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function addScript(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error("turnstile script failed to download"));
    };
    document.head.appendChild(s);
  });
}

// Downloads Cloudflare's script, trying again by itself if the network hiccups.
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!pending) {
    pending = (async () => {
      for (let i = 0; i < SCRIPT_TRIES; i++) {
        try {
          await addScript();
          if (window.turnstile) return;
        } catch {
          // wait, then try again
        }
        if (i < SCRIPT_TRIES - 1) await wait(1000 * (i + 1));
      }
      throw new Error("turnstile script could not be downloaded");
    })();
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}

export default function TurnstileBox({
  onToken,
  resetKey,
}: {
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const callback = useRef(onToken);
  const rearm = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callback.current = onToken;
  });

  useEffect(() => {
    if (!TURNSTILE_ENABLED) return;
    let cancelled = false;
    let tries = 0;
    let stuckTimer: number | undefined;
    let retryTimer: number | undefined;

    function armStuckTimer() {
      window.clearTimeout(stuckTimer);
      stuckTimer = window.setTimeout(problem, STUCK_MS);
    }

    // The check errored or stalled: ask again after a short pause. Show an error only
    // when every try has failed.
    function problem() {
      if (cancelled) return;
      window.clearTimeout(stuckTimer);
      callback.current("");
      tries += 1;
      if (tries >= CHECK_TRIES) {
        setFailed(true);
        return;
      }
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => {
        if (cancelled || !widget.current || !window.turnstile) return;
        window.turnstile.reset(widget.current);
        armStuckTimer();
      }, 1500 * tries);
    }

    rearm.current = armStuckTimer;

    loadScript()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        try {
          widget.current = window.turnstile.render(box.current, {
            sitekey: SITE_KEY,
            appearance: "interaction-only",
            retry: "never", // our own retries above take over
            "refresh-expired": "auto",
            callback: (token: string) => {
              window.clearTimeout(stuckTimer);
              window.clearTimeout(retryTimer);
              tries = 0;
              setFailed(false);
              callback.current(token);
            },
            "expired-callback": () => callback.current(""),
            "error-callback": () => problem(),
            "timeout-callback": () => problem(),
            // A tick box is showing: give the person time to use it.
            "before-interactive-callback": () => window.clearTimeout(stuckTimer),
          });
          armStuckTimer();
        } catch {
          problem();
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(stuckTimer);
      window.clearTimeout(retryTimer);
      if (widget.current && window.turnstile) {
        window.turnstile.remove(widget.current);
      }
      widget.current = null;
    };
  }, [attempt]);

  // A token works once. Bumping resetKey asks Cloudflare for a fresh one.
  useEffect(() => {
    if (resetKey === 0) return;
    if (widget.current && window.turnstile) {
      window.turnstile.reset(widget.current);
      rearm.current();
    }
  }, [resetKey]);

  function tryAgain() {
    setFailed(false);
    setAttempt((a) => a + 1);
  }

  if (!TURNSTILE_ENABLED) return null;

  return (
    <div>
      <div ref={box} />
      {failed && (
        <div className="flex flex-col gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <p>The security check could not load. Please check your connection and try again.</p>
          <button
            type="button"
            onClick={tryAgain}
            className="self-start rounded-lg border border-red-300 px-3 py-1.5 font-semibold hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}