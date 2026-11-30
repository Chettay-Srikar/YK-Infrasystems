import { Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function WorkerLayout() {
  const { profile, user, signOut } = useAuth()

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold text-slate-900">YK Infra Systems AMC</h1>
          <p className="text-xs text-slate-500">Worker Portal</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">
              {profile?.full_name || user?.email || 'Worker'}
            </p>
            <p className="text-xs text-slate-500 capitalize">{profile?.role}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 p-6 lg:p-8 max-w-5xl w-full mx-auto">
        <Outlet />
      </main>
    </div>
  )
}
