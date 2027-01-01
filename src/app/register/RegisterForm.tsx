"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import PasswordInput from "@/components/PasswordInput";
import TurnstileBox, { TURNSTILE_ENABLED } from "@/components/TurnstileBox";
import { checkBio } from "@/lib/bioCheck";
import { HEARD_FROM } from "@/lib/heardFrom";
import { checkFullName, checkEmail, tidyName, NAME_MAX } from "@/lib/validators";
import { checkPhone } from "@/lib/phoneCheck";
import { LEGAL_VERSION } from "@/lib/legal";

const inputClass =
  "w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

function isAdult(dob: string) {
  const birth = new Date(dob);
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 18);
  return birth <= cutoff;
}

export default function RegisterForm({ agent }: { agent: boolean }) {
  const supabase = createClient();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    dateOfBirth: "",
    gender: "",
    occupation: "",
    religion: "",
    smoking: "",
    heardFrom: "",
    roomiePreference: "",
    bio: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  // A simple progress bar: how many of the needed boxes are filled in
  const needed: (string | boolean)[] = [
    form.fullName.trim(),
    form.email.trim(),
    form.phone.trim(),
    form.password,
    form.dateOfBirth,
    form.gender,
    form.occupation,
    form.smoking,
    form.bio.trim(),
    ...(agent ? [] : [form.roomiePreference]),
    agreed,
  ];
  const filled = needed.filter(Boolean).length;
  const percent = Math.round((filled / needed.length) * 100);
  const progressText =
    percent >= 100
      ? "All set. Tap Create Account below."
      : percent >= 50
        ? "You're almost there…"
        : "Let's get you started…";

  function update(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!isAdult(form.dateOfBirth)) {
      setError("You must be at least 18 years old to register.");
      return;
    }
    if (!agreed) {
      setError("Please tick the box to confirm you agree to the Terms & Conditions and Privacy Policy.");
      return;
    }

    const tidyFull = tidyName(form.fullName);
    const nameCheck = checkFullName(tidyFull);
    if (!nameCheck.ok) {
      setError(friendlyError(nameCheck.message));
      return;
    }

    const emailCheck = checkEmail(form.email);
    if (!emailCheck.ok) {
      setError(friendlyError(emailCheck.message));
      return;
    }
    if (!form.bio.trim()) {
      setError(agent ? "Please write a short note about you or your agency." : "Please write a short bio about yourself.");
      return;
    }
    const bioCheck = checkBio(form.bio);
    if (!bioCheck.ok) {
      setError(friendlyError(bioCheck.message));
      return;
    }
    const phoneCheck = checkPhone(form.phone);
    if (!phoneCheck.ok) {
      setError(friendlyError(phoneCheck.message));
      return;
    }
    if (TURNSTILE_ENABLED && !captchaToken) {
      setError("Please wait a moment for the security check to finish, then try again.");
      return;
    }

    setLoading(true);
    const { data: taken, error: phoneErr } = await supabase.rpc("phone_exists", {
      p_phone: phoneCheck.phone,
    });
    if (phoneErr) {
      setLoading(false);
      setError("Could not check the phone number. Please try again.");
      return;
    }
    if (taken) {
      setLoading(false);
      setError("Phone number already exists. If this is your number, please contact support.");
      return;
    }
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim().toLowerCase(),
      password: form.password,
      options: {
        captchaToken: captchaToken || undefined,
        emailRedirectTo: `${window.location.origin}/auth/confirm`,
        data: {
          full_name: tidyFull,
          first_name: tidyFull.split(/\s+/)[0],
          phone: phoneCheck.phone,
          date_of_birth: form.dateOfBirth,
          gender: form.gender,
          occupation: form.occupation,
          ...(agent
            ? { signup_role: "agent" }
            : {
                religion: form.religion,
                smoking: form.smoking,
                roomie_gender_preference: form.roomiePreference,
              }),
          bio: form.bio.trim(),
          ...(form.heardFrom ? { heard_from: form.heardFrom } : {}),
          // A record of what they agreed to, and when
          accepted_terms_at: new Date().toISOString(),
          accepted_terms_version: LEGAL_VERSION,
        },
      },
    });
    setLoading(false);

    // A check works only once, so ask for a fresh one after every attempt.
    setCaptchaToken("");
    setCaptchaReset((n) => n + 1);

    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    if (data.user && data.user.identities?.length === 0) {
      setError("An account with this email already exists. Please log in.");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl font-bold text-gray-900">Check your email</h1>
        <p className="max-w-sm text-gray-600">
          We sent a verification link to <strong>{form.email}</strong>. Click
          it to activate your account, then log in.
        </p>
        <Link href="/login" className="font-semibold text-emerald-700">
          Go to Login
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-6 py-10">
      <h1 className="text-3xl font-bold text-gray-900">
        {agent ? "Create Agent Account" : "Create Account"}
      </h1>
      <p className="mt-1 text-gray-600">
        {agent
          ? "Post vacant apartments for groups of people who are looking together."
          : "Find Your Room. Find Your People. Feel at Home."}
      </p>
      <p className="mb-6 mt-2 text-sm text-gray-600">
        {agent ? "Looking for a room or a roommate? " : "Are you an agent with vacant apartments? "}
        <Link
          href={agent ? "/register" : "/register?as=agent"}
          className="font-semibold text-emerald-700 underline"
        >
          {agent ? "Create a roommate account" : "Create an agent account"}
        </Link>
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div aria-live="polite">
          <p className="text-sm font-medium text-gray-600">{progressText}</p>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-200">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>Full Name</label>
          <input
            name="fullName"
            required
            maxLength={NAME_MAX}
            autoCapitalize="words"
            value={form.fullName}
            onChange={update}
            onBlur={() => setForm((f) => ({ ...f, fullName: tidyName(f.fullName) }))}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-gray-500">Your real name. We start each name with a capital letter for you.</p>
        </div>

        <div>
          <label className={labelClass}>Email Address</label>
          <input name="email" type="email" required value={form.email} onChange={update} className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Phone Number</label>
          <input name="phone" type="tel" required placeholder="08012345678" value={form.phone} onChange={update} className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Password</label>
          <PasswordInput name="password" required minLength={8} value={form.password} onChange={update} className={inputClass} />
          <p className="mt-1 text-xs text-gray-500">At least 8 characters. Tap the eye to check what you typed.</p>
        </div>

        <div>
          <label className={labelClass}>Date of Birth</label>
          <input name="dateOfBirth" type="date" required value={form.dateOfBirth} onChange={update} className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Gender</label>
          <select name="gender" required value={form.gender} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>

        {!agent && (
          <>
        <div>
          <label className={labelClass}>Roomie gender preference</label>
          <select name="roomiePreference" required value={form.roomiePreference} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="any">No preference</option>
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Who you&apos;d like to live with. Anyone can still send you a request, and you choose who to accept.
          </p>
        </div>

          </>
        )}

        <div>
          <label className={labelClass}>Occupation</label>
          <select name="occupation" required value={form.occupation} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            <option value="student">Student</option>
            <option value="nysc_corper">NYSC Corper</option>
            <option value="professional">Professional</option>
            <option value="other">Others</option>
          </select>
        </div>

        {!agent && (
          <>
        <div>
          <label className={labelClass}>Religion (optional)</label>
          <select name="religion" value={form.religion} onChange={update} className={inputClass}>
            <option value="">Prefer not to say</option>
            <option value="Christian">Christian</option>
            <option value="Muslim">Muslim</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Smoking Preference</label>
          <select name="smoking" required value={form.smoking} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            <option value="non_smoker">Non-smoker</option>
            <option value="smoker">Smoker</option>
          </select>
        </div>

          </>
        )}

        <div>
          <label className="mb-2 block rounded-lg bg-gray-200 px-3 py-2 font-bold text-gray-900">
            {agent ? "About me or my agency" : "About me and what brought me here"}
          </label>
          <textarea
            name="bio"
            required
            rows={4}
            maxLength={300}
            placeholder={
              agent
                ? "Example: I'm Kunle. I manage apartments in Yaba and Surulere and I help groups find a place quickly."
                : "Example: I'm Kelvin. I'm here to look for a roommate because I already have an apartment in Abuja. I'm neat, quiet and work 9 to 5."
            }
            value={form.bio}
            onChange={update}
            className={inputClass}
          />
          <p className="mt-1 flex justify-between text-xs text-gray-500">
            <span>{agent ? "Groups read this before they contact you." : "People read this before accepting your request."}</span>
            <span>{form.bio.length}/300</span>
          </p>
        </div>

        <div>
          <label className={labelClass}>How did you hear about VerifiedRoomie? (optional)</label>
          <select name="heardFrom" value={form.heardFrom} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            {HEARD_FROM.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-start gap-3 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            required
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 accent-emerald-600"
          />
          <span>
            I am 18 or older, and I agree to the{" "}
            <Link href="/terms" target="_blank" className="font-semibold text-emerald-700 underline">
              Terms &amp; Conditions
            </Link>
            ,{" "}
            <Link href="/privacy" target="_blank" className="font-semibold text-emerald-700 underline">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link
              href="/community-guidelines"
              target="_blank"
              className="font-semibold text-emerald-700 underline"
            >
              Community Guidelines
            </Link>
            .
          </span>
        </label>

        <TurnstileBox onToken={setCaptchaToken} resetKey={captchaReset} />

        {error &&<p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={loading || !agreed || (TURNSTILE_ENABLED && !captchaToken)}
          className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading
            ? "Creating account..."
            : TURNSTILE_ENABLED && !captchaToken
              ? "Running security check..."
              : "Create Account"}
        </button>

        <p className="text-center text-sm text-gray-600">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-emerald-700">
            Login
          </Link>
        </p>
      </form>
    </main>
  );
}