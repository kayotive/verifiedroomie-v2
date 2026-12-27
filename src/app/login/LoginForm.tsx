"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordInput from "@/components/PasswordInput";
import TurnstileBox, { TURNSTILE_ENABLED } from "@/components/TurnstileBox";

export default function LoginForm({ linkFailed }: { linkFailed: boolean }) {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [canResend, setCanResend] = useState(linkFailed);
  const [notice, setNotice] = useState("");
  const [badLogin, setBadLogin] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState(
    linkFailed
      ? "That verification link has expired or was already used. If you already verified, just log in below. If you have not finished setting up your profile, logging in takes you straight back to it. If you have not verified, type your email and tap “Resend verification email”."
      : ""
  );

  const waitingForCheck = TURNSTILE_ENABLED && !captchaToken;

  // Counts down the "wait before sending again" timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  function freshCheck() {
    // A check works only once, so ask for a new one after every attempt.
    setCaptchaToken("");
    setCaptchaReset((n) => n + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBadLogin(false);
    if (waitingForCheck) {
      setError("Please wait a moment for the security check to finish, then try again.");
      return;
    }
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken: captchaToken || undefined },
    });

    if (error) {
      setLoading(false);
      freshCheck();
      if (error.message === "Email not confirmed") {
        setCanResend(true);
        setError(
          "Please verify your email first. Check your inbox (and spam folder) for the verification link. The link doesn't last long, so if it has expired, tap “Resend verification email” below."
        );
      } else if (error.message === "Invalid login credentials") {
        // Kept the same for a wrong email and a wrong password, so nobody can find out
        // which email addresses have an account.
        setBadLogin(true);
      } else {
        setError(friendlyError(error.message));
      }
      return;
    }

    // Success. Keep the button busy and open the next page as a full page load, so the
    // browser shows its own loading sign on the tab and the menu picks up the login.
    window.location.assign("/dashboard");
  }

  async function resend() {
    setError("");
    setNotice("");
    setBadLogin(false);
    if (!email.trim()) {
      setError("Type your email address above first, then tap “Resend verification email”.");
      return;
    }
    if (waitingForCheck) {
      setError("Please wait a moment for the security check to finish, then try again.");
      return;
    }
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: {
        captchaToken: captchaToken || undefined,
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setResending(false);
    freshCheck();

    if (error) {
      setError(
        /rate|second|too many|limit/i.test(error.message)
          ? "Please wait a minute before asking for another email."
          : "We couldn't send the email right now. Please try again in a moment."
      );
      return;
    }
    setNotice(
      "If that address is waiting for verification, a new link is on its way. Check your inbox and spam folder, and open the link soon after it arrives."
    );
    setCooldown(60);
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-6 py-10">
      <h1 className="text-3xl font-bold text-gray-900">Login</h1>
      <p className="mb-6 mt-1 text-gray-600">Welcome back to VerifiedRoomie.</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Password</label>
          <PasswordInput
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none"
          />
          <Link href="/forgot-password" className="mt-1 inline-block text-sm font-semibold text-emerald-700">
            Forgot your password?
          </Link>
        </div>

        <TurnstileBox onToken={setCaptchaToken} resetKey={captchaReset} />

        {badLogin && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            We couldn&apos;t log you in. Check that your email and password are correct. If you&apos;re new,
            or you deleted your account before,{" "}
            <Link href="/register" className="font-semibold underline">
              create an account
            </Link>
            .
          </p>
        )}
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        {canResend && (
          <button
            type="button"
            onClick={resend}
            disabled={resending || cooldown > 0 || waitingForCheck || loading}
            className="rounded-xl border border-emerald-600 px-6 py-3 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
          >
            {resending
              ? "Sending..."
              : cooldown > 0
                ? `Send again in ${cooldown}s`
                : "Resend verification email"}
          </button>
        )}

        <button
          type="submit"
          disabled={loading || waitingForCheck}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading && (
            <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
            </svg>
          )}
          {loading ? "Logging in..." : waitingForCheck ? "Running security check..." : "Login"}
        </button>

        <p className="text-center text-sm text-gray-600">
          New here?{" "}
          <Link href="/register" className="font-semibold text-emerald-700">
            Create Account
          </Link>
          <span className="block pt-1">
            Agent with vacant apartments?{" "}
            <Link href="/register?as=agent" className="font-semibold text-emerald-700">
              Create an agent account
            </Link>
          </span>
        </p>
      </form>
    </main>
  );
}