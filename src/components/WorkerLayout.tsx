import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { NotificationBell } from './NotificationBell'
import { ErrorBoundary } from './ErrorBoundary'
import { RouteLoader } from './RouteLoader'
import {
  YK_LOGO_NATURAL_HEIGHT,
  YK_LOGO_NATURAL_WIDTH,
  YK_LOGO_PATH,
} from '../lib/branding'
import { formatWorkerDisplayName } from '../lib/nonAmcVisits'

const workerNavItems = [
  { to: '/worker', label: 'Dashboard', end: true },
  { to: '/worker/visits', label: 'My Visits', end: false },
  { to: '/worker/notifications', label: 'Alerts', end: false },
]

export function WorkerLayout() {
  const { profile, signOut } = useAuth()
  const { unreadCount } = useNotifications()
  const location = useLocation()

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-30 bg-[#02379F] border-b border-white/15 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 rounded-md bg-white px-1.5 py-1 flex items-center justify-center shrink-0 select-none">
              <img
                src={YK_LOGO_PATH}
                alt="YK Infra Systems"
                width={YK_LOGO_NATURAL_WIDTH}
                height={YK_LOGO_NATURAL_HEIGHT}
                className="h-full w-auto max-w-none object-contain block"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-white truncate">YK Infra Systems</h1>
              <p className="text-xs text-blue-100/80 truncate">
                Worker Portal · {formatWorkerDisplayName(profile, 'Worker')}
              </p>
            </div>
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
                        ? 'bg-white/20 text-white'
                        : 'text-blue-100 hover:bg-[#0345c4] hover:text-white'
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
              className="rounded-md border border-white/25 bg-white/10 px-3 py-2 text-sm font-medium text-white hover:bg-[#0345c4] cursor-pointer"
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
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-[#02379F] border-t border-white/15 grid grid-cols-3"
      >
        {workerNavItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `py-3.5 text-center text-sm font-semibold ${
                isActive ? 'bg-white/20 text-white' : 'text-blue-100 hover:bg-[#0345c4] hover:text-white'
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
