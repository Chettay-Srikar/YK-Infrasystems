export function RouteLoader({ label = 'Loading view...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border border-slate-200 bg-white p-8 text-center"
    >
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  )
}
