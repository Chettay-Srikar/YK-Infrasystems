import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { NotificationBell } from './NotificationBell'
import { ErrorBoundary } from './ErrorBoundary'
import { RouteLoader } from './RouteLoader'

const navItems = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/customers', label: 'Customers', end: false },
  { to: '/admin/generators', label: 'Generators', end: false },
  { to: '/admin/contracts', label: 'AMC Contracts', end: false },
  { to: '/admin/service-operations', label: 'Service Operations', end: false },
  { to: '/admin/visits', label: 'Visits', end: false },
  { to: '/admin/quotations', label: 'Quotations', end: false },
  { to: '/admin/workers', label: 'Workers', end: false },
  { to: '/admin/repair-invoices', label: 'Repair Invoices', end: false },
  { to: '/admin/payments', label: 'Payments', end: false },
  { to: '/admin/reports', label: 'Reports', end: false },
  { to: '/admin/notifications', label: 'Notifications', end: false },
  { to: '/admin/audit-logs', label: 'Audit Logs', end: false },
  { to: '/admin/settings', label: 'Settings', end: false },
]

export function AdminLayout() {
  const { profile, user, signOut } = useAuth()
  const { unreadCount } = useNotifications()
  const location = useLocation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Close mobile drawer when route changes
  useEffect(() => {
    setMobileNavOpen(false)
  }, [location.pathname])

  // Close mobile drawer on Escape key
  useEffect(() => {
    if (!mobileNavOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileNavOpen])

  const sidebarContent = (
    <>
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold text-slate-900">YK Infra Systems</h1>
          <p className="text-xs text-slate-500">AMC Admin Portal</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          Close
        </button>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <span>{item.label}</span>
            {item.to === '/admin/notifications' && unreadCount > 0 && (
              <span className="inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200">
        <div className="mb-3">
          <p className="text-sm font-medium text-slate-900 truncate">
            {profile?.full_name || user?.email || 'Admin'}
          </p>
          <p className="text-xs text-slate-500 capitalize">{profile?.role}</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    </>
  )

  return (
    <div className="min-h-screen flex bg-slate-50 print:block print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex w-60 shrink-0 bg-white border-r border-slate-200 flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-over Sidebar */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col h-full shadow-lg">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="lg:hidden rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Menu
            </button>
            <span className="text-xs text-slate-500 truncate">
              YK Infra Systems · AMC Management
            </span>
          </div>
          <NotificationBell align="right" />
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 print:p-0">
          <ErrorBoundary scope="route" resetKey={location.pathname}>
            <Suspense fallback={<RouteLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
