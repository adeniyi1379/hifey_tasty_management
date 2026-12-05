/** Instant feedback while the next server page resolves. */
export default function AppLoading() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-live="polite">
      <div className="h-8 w-56 rounded-lg bg-stone-200" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-24 rounded-xl bg-stone-200" />
        <div className="h-24 rounded-xl bg-stone-200" />
        <div className="h-24 rounded-xl bg-stone-200" />
      </div>
      <div className="h-72 rounded-xl bg-stone-200" />
      <span className="sr-only">Loading page…</span>
    </div>
  );
}
