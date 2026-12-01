import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const navItems = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/customers', label: 'Customers', end: false },
  { to: '/admin/generators', label: 'Generators', end: false },
  { to: '/admin/contracts', label: 'AMC Contracts', end: false },
  { to: '/admin/visits', label: 'Visits', end: false },
  { to: '/admin/quotations', label: 'Quotations', end: false },
  { to: '/admin/workers', label: 'Workers', end: false },
  { to: '/admin/repair-invoices', label: 'Repair Invoices', end: false },
  { to: '/admin/payments', label: 'Payments', end: false },
  { to: '/admin/reports', label: 'Reports', end: false },
  { to: '/admin/settings', label: 'Settings', end: false },
]

export function AdminLayout() {
  const { profile, user, signOut } = useAuth()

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
                `block rounded-md px-3 py-2 text-sm font-medium ${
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

      <main className="flex-1 min-w-0 p-6 lg:p-8 print:p-0">
        <Outlet />
      </main>
    </div>
  )
}
