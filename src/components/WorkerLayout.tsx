import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { NotificationBell } from './NotificationBell'
import { ErrorBoundary } from './ErrorBoundary'
import { RouteLoader } from './RouteLoader'

const workerNavItems = [
  { to: '/worker', label: 'Dashboard', end: true },
  { to: '/worker/visits', label: 'My Visits', end: false },
  { to: '/worker/notifications', label: 'Alerts', end: false },
]

export function WorkerLayout() {
  const { profile, user, signOut } = useAuth()
  const { unreadCount } = useNotifications()
  const location = useLocation()

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">YK Infra Systems</h1>
            <p className="text-xs text-slate-500 truncate">
              Worker Portal · {profile?.full_name || user?.email || 'Worker'}
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <nav className="hidden sm:flex items-center gap-1" aria-label="Worker navigation">
              {workerNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded-md px-3 py-2 text-sm font-medium ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <NotificationBell align="right" />

            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 pb-24 sm:pb-8">
        <ErrorBoundary scope="route" resetKey={location.pathname}>
          <Suspense fallback={<RouteLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Mobile bottom navigation for easy one-handed use on site */}
      <nav
        aria-label="Mobile worker navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-3"
      >
        {workerNavItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `py-3.5 text-center text-sm font-semibold ${
                isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
              }`
            }
          >
            {item.label}
            {item.to === '/worker/notifications' && unreadCount > 0 ? ` (${unreadCount})` : ''}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
