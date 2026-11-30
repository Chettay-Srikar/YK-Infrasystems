import { useAuth } from '../../context/AuthContext'

export function WorkerHomePage() {
  const { profile, user, loading } = useAuth()

  if (loading) {
    return <p className="text-sm text-slate-600">Loading...</p>
  }

  if (!profile) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Unable to load your profile information.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Welcome, {profile.full_name || user?.email || 'Worker'}
        </h2>
        <p className="mt-1 text-sm text-slate-600 capitalize">Role: {profile.role}</p>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Worker visits and reports — Coming soon</p>
      </div>
    </div>
  )
}
