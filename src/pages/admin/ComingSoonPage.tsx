interface ComingSoonPageProps {
  title: string
}

export function ComingSoonPage({ title }: ComingSoonPageProps) {
  return (
    <div>
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Coming soon</p>
      </div>
    </div>
  )
}
