/** Stands in for the route cards while the first plan loads. */
export function ResultsSkeleton() {
  return (
    <div className="order-2 space-y-2 p-4 lg:p-5" aria-hidden>
      <div className="h-6 w-40 rounded bg-neutral-200 motion-safe:animate-pulse" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-32 rounded-xl bg-neutral-100 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}
