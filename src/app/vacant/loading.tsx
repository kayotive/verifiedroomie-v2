import { SkeletonGrid } from "@/components/ui";

export default function Loading() {
  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="h-9 w-64 animate-pulse rounded bg-slate-200" />
          <div className="mt-3 h-5 w-96 max-w-full animate-pulse rounded bg-slate-200" />
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <SkeletonGrid count={3} />
      </section>
    </main>
  );
}
