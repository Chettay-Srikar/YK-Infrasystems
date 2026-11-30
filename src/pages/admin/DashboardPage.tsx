import { useAuth } from '../../context/AuthContext'

export function DashboardPage() {
  const { profile, user, loading } = useAuth()

  if (loading) {
    return <p className="text-sm text-slate-600">Loading dashboard...</p>
  }

  if (!profile) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Unable to load your profile information.
      </div>
    )
  }

  return (
    <div>
      <h2 className="text-xl font-semibold text-slate-900">Dashboard</h2>
      <div className="mt-4 max-w-lg rounded-lg border border-slate-200 bg-white p-6">
        <dl className="space-y-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Signed-in User
            </dt>
            <dd className="mt-1 text-base font-medium text-slate-900">
              {profile.full_name || user?.email || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Role</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800 capitalize">{profile.role}</dd>
          </div>
        </dl>
      </div>
    </div>
  )
}
