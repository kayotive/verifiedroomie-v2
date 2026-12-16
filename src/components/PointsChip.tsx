import Link from "next/link";

// The Connect Points balance as a tappable pill that opens the "My Connect Points" page
export default function PointsChip({ points }: { points: number }) {
  return (
    <Link
      href="/points"
      className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-brand-50 hover:text-brand-700"
    >
      <span className="h-2 w-2 rounded-full bg-brand-600" />
      {points} {points === 1 ? "Connect Point" : "Connect Points"}
      <span className="text-brand-700">· Buy more</span>
    </Link>
  );
}
