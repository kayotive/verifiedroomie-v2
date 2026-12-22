"use client";

import { createClient } from "@/lib/supabase/client";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const OWNER_FLAG = "vr_push_user"; // which account turned alerts on, on this phone

export type PushState =
  | "unconfigured" // keys not set on the server yet
  | "unsupported" // this browser cannot do it
  | "ios_install" // iPhone: must be added to the Home Screen first
  | "denied" // the person blocked notifications in the browser
  | "off"
  | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export async function getPushState(): Promise<PushState> {
  if (!KEY) return "unconfigured";
  if (isIos() && !isStandalone()) return "ios_install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "off";
  }
}

async function saveSubscription(sub: PushSubscription, userId: string) {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error("Bad subscription");
  const { error } = await createClient().rpc("save_push_subscription", {
    p_endpoint: j.endpoint,
    p_p256dh: j.keys.p256dh,
    p_auth: j.keys.auth,
    p_ua: navigator.userAgent.slice(0, 200),
  });
  if (error) throw error;
  try {
    localStorage.setItem(OWNER_FLAG, userId);
  } catch {
    // private mode: alerts still work, they just are not re-linked automatically
  }
}

/** Asks permission, subscribes this phone and saves it. Returns a plain-words problem, or "" when it worked. */
export async function enablePush(): Promise<string> {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return "Please log in first.";
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return "Alerts are blocked. To turn them on, allow notifications for this site in your browser settings.";
    }
    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(KEY),
      }));
    await saveSubscription(sub, user.id);
    return "";
  } catch {
    return "We could not turn on phone alerts on this device. Please try again.";
  }
}

export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await createClient().rpc("remove_push_subscription", { p_endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    localStorage.removeItem(OWNER_FLAG);
  } catch {
    // nothing to undo
  }
}

/**
 * Runs once whenever the app opens on a phone. If alerts were turned on by THIS account, the saved
 * address is refreshed. If another account turned them on (a shared phone), the old address is removed,
 * so alerts for one person never arrive on another person's login.
 */
export async function syncPush(): Promise<void> {
  try {
    if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    const {
      data: { user },
    } = await createClient().auth.getUser();
    if (!user) return;
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    if (localStorage.getItem(OWNER_FLAG) === user.id) {
      await saveSubscription(sub, user.id);
    } else {
      await createClient().rpc("remove_push_subscription", { p_endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
  } catch {
    // never block the page
  }
}
