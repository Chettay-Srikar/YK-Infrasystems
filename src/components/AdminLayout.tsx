import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { NotificationBell } from './NotificationBell'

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
  { to: '/admin/settings', label: 'Settings', end: false },
]

export function AdminLayout() {
  const { profile, user, signOut } = useAuth()
  const { unreadCount } = useNotifications()

  return (
    <div className="min-h-screen flex bg-slate-50 print:block print:bg-white">
      <aside className="no-print w-60 shrink-0 bg-white border-r border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200">
          <h1 className="text-base font-semibold text-slate-900">YK Infra Systems</h1>
          <p className="text-xs text-slate-500">AMC Admin Portal</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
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
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print bg-white border-b border-slate-200 px-6 lg:px-8 py-3 flex items-center justify-end gap-3">
          <span className="text-xs text-slate-500 mr-auto hidden sm:inline">
            YK Infra Systems · AMC Management
          </span>
          <NotificationBell align="right" />
        </header>

        <main className="flex-1 min-w-0 p-6 lg:p-8 print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
