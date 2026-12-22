import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Record "last active" at most once every 10 minutes per person
const ACTIVE_REFRESH_MS = 10 * 60 * 1000;

// If the person has been away longer than this (same 5 minutes as the idle logout,
// plus 1 minute of safety for phone clocks), they are signed out when they come back.
const AWAY_MS = 5 * 60 * 1000 + 60 * 1000;
const LAST_ACTIVE_COOKIE = "vr_last_active";

export async function proxy(request: NextRequest) {
  // The email webhook is called by Supabase, not by a logged-in person
  if (request.nextUrl.pathname.startsWith("/api/notify-email")) return NextResponse.next();
  // The payment webhook is called by Squad, not by a logged-in person (it checks its own signature)
  if (request.nextUrl.pathname === "/api/payments/webhook") return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user: foundUser },
  } = await supabase.auth.getUser();
  let user = foundUser;

  // Closed the browser without logging out? If they were away too long, sign them out now,
  // before any page is shown.
  if (user) {
    const cookieTime = Number(request.cookies.get(LAST_ACTIVE_COOKIE)?.value);
    const signedInAt = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : 0;
    const lastSeen = Math.max(Number.isFinite(cookieTime) ? cookieTime : 0, signedInAt);
    if (lastSeen > 0 && Date.now() - lastSeen > AWAY_MS) {
      await supabase.auth.signOut({ scope: "local" });
      response.cookies.set(LAST_ACTIVE_COOKIE, "", { path: "/", maxAge: 0 });
      user = null;
    }
  }

  const path = request.nextUrl.pathname;
  const isPublic =
    path === "/" ||
    path === "/login" ||
    path === "/register" ||
    path === "/forgot-password" ||
    path === "/safety" ||
    path === "/faq" ||
    path === "/contact" ||
    path === "/links" ||
    path === "/terms" ||
    path === "/privacy" ||
    path === "/community-guidelines" ||
    path === "/robots.txt" ||
    path === "/sitemap.xml" ||
    path === "/api/contact" ||
    path === "/api/account/delete" ||
    path.startsWith("/auth/");

  // The homepage, login, sign-up and forgot-password pages are only for people who are NOT
  // logged in. A logged-in person who lands there (for example with the browser's Back button)
  // is sent straight to their own landing page instead.
  // "/?home=1" lets a logged-in person open the homepage on purpose (not used yet).
  const authOnly =
    path === "/login" ||
    path === "/register" ||
    path === "/forgot-password" ||
    (path === "/" && request.nextUrl.searchParams.get("home") !== "1");
  if (user && authOnly) {
    const { data: me } = await supabase
      .from("profiles")
      .select("user_type, is_suspended")
      .eq("id", user.id)
      .single();
    const url = request.nextUrl.clone();
    url.search = "";
    url.pathname = me?.is_suspended
      ? "/suspended"
      : me?.user_type === "owner"
        ? "/dashboard"
        : me?.user_type === "seeker"
          ? "/feed"
          : me?.user_type === "agent"
            ? "/agent"
            : "/onboarding";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  // Do not let the browser keep these pages in its "back" memory for logged-out visitors,
  // so pressing Back always asks the server again.
  if (authOnly) response.headers.set("Cache-Control", "no-store");

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    const redirect = NextResponse.redirect(url);
    // keep the "signed out" cookie changes on the redirect too
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  if (user && !isPublic && path !== "/suspended") {
    // Two-step login: anyone who has set up an authenticator app (admins) must give the 6-digit
    // code before using the app. The database also refuses admin work without the code.
    const hasFactor = (user.factors ?? []).some((f) => f.status === "verified");
    if (hasFactor && path !== "/mfa") {
      try {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
          if (path.startsWith("/api/")) {
            return NextResponse.json({ error: "Enter your two-step code first." }, { status: 401 });
          }
          const url = request.nextUrl.clone();
          url.pathname = "/mfa";
          url.search = "";
          if (request.method === "GET") url.searchParams.set("next", path + request.nextUrl.search);
          const redirect = NextResponse.redirect(url);
          response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
          return redirect;
        }
      } catch {
        // If the check cannot run, carry on: the database still refuses admin work without the code.
      }
    }

    const { data: me } = await supabase
      .from("profiles")
      .select("is_suspended, last_active_at, is_admin")
      .eq("id", user.id)
      .single();

    // Once the owner switches two-step on for all admins, an admin without it is taken to set it up.
    if (me?.is_admin && !hasFactor && path !== "/admin/security" && !path.startsWith("/api/")) {
      const { data: required } = await supabase.rpc("admin_mfa_required");
      if (required === true) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/security";
        url.search = "";
        const redirect = NextResponse.redirect(url);
        response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
        return redirect;
      }
    }

    // Suspended accounts can only see the /suspended page
    if (me?.is_suspended) {
      const url = request.nextUrl.clone();
      url.pathname = "/suspended";
      return NextResponse.redirect(url);
    }

    // Heartbeat: keep "last active" fresh without writing on every click
    const last = me?.last_active_at ? new Date(me.last_active_at).getTime() : 0;
    if (Date.now() - last > ACTIVE_REFRESH_MS) {
      await supabase.rpc("touch_last_active");
    }
  }

  return response;
}

export const config = {
  matcher: [
    // webmanifest added so the installable-app file is reachable without logging in
    "/((?!_next/static|_next/image|favicon.ico|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};