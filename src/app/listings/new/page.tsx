"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ListingFields, useListingDraft } from "@/components/ListingFields";

export default function NewListingPage() {
  const router = useRouter();
  const supabase = createClient();
  const draft = useListingDraft();
  const [loading, setLoading] = useState(false);

  // Owners can only have one listing. If they already have one, send them back.
  useEffect(() => {
    async function check() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { count } = await supabase
        .from("listings")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user.id);
      if ((count ?? 0) > 0) router.replace("/dashboard");
    }
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    draft.setError("");
    const problem = draft.validate();
    if (problem) {
      draft.setError(problem);
      return;
    }
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }
    const failed = await draft.submit(supabase, user.id);
    if (failed) {
      setLoading(false);
      draft.setError(friendlyError(failed));
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-bold text-gray-900">Add your apartment</h1>
      <p className="mb-6 mt-1 text-gray-600">Tell people about your apartment.</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <ListingFields draft={draft} />

        {draft.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{draft.error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading ? "Uploading, please wait..." : "Publish apartment"}
        </button>
      </form>
    </main>
  );
}
