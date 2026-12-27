import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react'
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

interface NavItemConfig {
  to: string
  label: string
  end: boolean
  icon: ReactNode
}

const iconClass = 'h-5 w-5 shrink-0'

const navItems: NavItemConfig[] = [
  {
    to: '/admin',
    label: 'Dashboard',
    end: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    to: '/admin/customers',
    label: 'Customers',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    to: '/admin/generators',
    label: 'Generators',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    ),
  },
  {
    to: '/admin/contracts',
    label: 'AMC Contracts',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m4-3V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z" />
      </svg>
    ),
  },
  {
    to: '/admin/service-operations',
    label: 'Service Operations',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="9" y="3" width="6" height="4" rx="1" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 13h2l1.5-3 2 6 1.5-3H16" />
      </svg>
    ),
  },
  {
    to: '/admin/non-amc-visits',
    label: 'Non-AMC Visits',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
        />
      </svg>
    ),
  },
  {
    to: '/admin/visits',
    label: 'AMC Visits',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 2v4M8 2v4M3 10h18m-11 5 2 2 4-4" />
      </svg>
    ),
  },
  {
    to: '/admin/quotations',
    label: 'Quotations',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 2v6h6M8 13h8M8 17h5" />
      </svg>
    ),
  },
  {
    to: '/admin/delivery-challans',
    label: 'Delivery Challans',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M1 3h15v13H1V3Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 8h4l3 3v5h-7V8Z" />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
      </svg>
    ),
  },
  {
    to: '/admin/repair-invoices',
    label: 'Repair Invoices',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-2.5 2-2.5-2-2.5 2L6 21V4a1 1 0 0 1 1-1Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 8h6M9 12h6M9 16h4" />
      </svg>
    ),
  },
  {
    to: '/admin/materials',
    label: 'Materials & Spare Parts',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M16.5 9.4 7.55 4.24M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"
        />
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.29 7 12 12l8.71-5M12 22V12" />
      </svg>
    ),
  },
  {
    to: '/admin/payments',
    label: 'Payments',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M2 10h20M6 15h4" />
      </svg>
    ),
  },
  {
    to: '/admin/reports',
    label: 'Reports',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18M7 16v-5m5 5V7m5 9v-3" />
      </svg>
    ),
  },
  {
    to: '/admin/workers',
    label: 'Workers',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
      </svg>
    ),
  },
  {
    to: '/admin/notifications',
    label: 'Notifications',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
        />
      </svg>
    ),
  },
  {
    to: '/admin/settings',
    label: 'Settings',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={iconClass} aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        />
      </svg>
    ),
  },
]

export function AdminLayout() {
  const { profile, user, signOut } = useAuth()
  const { unreadCount } = useNotifications()
  const location = useLocation()

  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false)
  const leaveTimerRef = useRef<number | null>(null)

  const isDesktopExpanded = isHovered || isKeyboardFocused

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

  // Cleanup hover leave timer on unmount
  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current)
      }
    }
  }, [])

  function handleDesktopMouseEnter() {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current)
      leaveTimerRef.current = null
    }
    setIsHovered(true)
  }

  function handleDesktopMouseLeave() {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current)
    }
    // Small 50ms debounce prevents edge-pixel flicker while collapsing smoothly when cursor leaves
    leaveTimerRef.current = window.setTimeout(() => {
      setIsHovered(false)
      setIsKeyboardFocused(false)
      leaveTimerRef.current = null
    }, 50)
  }

  function handleDesktopFocusCapture(e: FocusEvent<HTMLElement>) {
    const target = e.target as HTMLElement | null
    if (target && typeof target.matches === 'function' && target.matches(':focus-visible')) {
      setIsKeyboardFocused(true)
    }
  }

  function handleDesktopBlurCapture(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsKeyboardFocused(false)
    }
  }

  const displayName = profile?.full_name || user?.email || 'Admin'
  const avatarInitial = displayName.trim().charAt(0).toUpperCase() || 'A'

  function renderSidebarContent(expanded: boolean, isMobileDrawer: boolean) {
    return (
      <>
        <div
          className={`border-b border-white/15 flex items-center ${
            expanded ? 'px-4 py-4 justify-between gap-2' : 'px-1 py-4 justify-center'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`rounded-md bg-white flex items-center justify-center shrink-0 select-none ${
                expanded ? 'h-9 px-1.5 py-1' : 'h-8 px-1 py-1'
              }`}
            >
              <img
                src={YK_LOGO_PATH}
                alt="YK Infra Systems"
                width={YK_LOGO_NATURAL_WIDTH}
                height={YK_LOGO_NATURAL_HEIGHT}
                className="h-full w-auto max-w-none object-contain block"
              />
            </div>
            <div
              className={`min-w-0 overflow-hidden transition-opacity duration-150 motion-reduce:transition-none ${
                expanded ? 'opacity-100 w-auto' : 'opacity-0 w-0 pointer-events-none'
              }`}
            >
              <h1 className="text-base font-semibold text-white whitespace-nowrap truncate">
                YK Infra Systems
              </h1>
              <p className="text-xs text-blue-100/80 whitespace-nowrap truncate">
                AMC Admin Portal
              </p>
            </div>
          </div>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden rounded-md border border-white/25 px-2.5 py-1 text-xs font-medium text-blue-50 hover:bg-[#0345c4] cursor-pointer shrink-0"
            >
              Close
            </button>
          )}
        </div>

        <nav
          aria-label={isMobileDrawer ? 'Mobile admin navigation' : 'Admin navigation'}
          className="sidebar-scroll-hidden flex-1 px-2.5 py-4 space-y-1 overflow-y-auto overflow-x-hidden"
        >
          {navItems.map((item) => {
            const hasBadge = item.to === '/admin/notifications' && unreadCount > 0
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                aria-label={item.label}
                title={!expanded ? item.label : undefined}
                onClick={() => {
                  if (isMobileDrawer) setMobileNavOpen(false)
                }}
                className={({ isActive }) =>
                  `relative flex items-center rounded-md py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${
                    expanded ? 'px-3 justify-between gap-3' : 'px-0 justify-center'
                  } ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'text-blue-100 hover:bg-[#0345c4] hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="relative inline-flex items-center justify-center shrink-0">
                    {item.icon}
                    {hasBadge && !expanded && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white"
                      >
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </span>
                  <span
                    className={`whitespace-nowrap truncate transition-opacity duration-150 motion-reduce:transition-none ${
                      expanded ? 'opacity-100' : 'sr-only'
                    }`}
                  >
                    {item.label}
                  </span>
                </span>

                {hasBadge && expanded && (
                  <span className="inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white shrink-0">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>

        <div className={`border-t border-white/15 ${expanded ? 'p-4' : 'p-2.5'}`}>
          {expanded ? (
            <>
              <div className="mb-3 flex items-center gap-2.5 min-w-0">
                <div
                  className="h-8 w-8 rounded-full bg-white/20 text-white text-xs font-semibold flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {avatarInitial}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{displayName}</p>
                  <p className="text-xs text-blue-100/80 capitalize">{profile?.role}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0345c4] cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"
                  />
                </svg>
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${displayName} (${profile?.role ?? 'admin'})`}
                className="h-8 w-8 rounded-full bg-white/20 text-white text-xs font-semibold flex items-center justify-center select-none"
                aria-hidden="true"
              >
                {avatarInitial}
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Sign Out"
                title="Sign Out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/25 bg-white/10 text-white hover:bg-[#0345c4] cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"
                  />
                </svg>
              </button>
            </div>
          )}
        </div>
      </>
    )
  }

  return (
    <div className="min-h-screen flex bg-slate-50 print:block print:bg-white">
      {/* Desktop Auto-Hide / Hover Sidebar (overlays smoothly without shifting main content) */}
      <aside
        data-testid="admin-desktop-sidebar"
        data-expanded={isDesktopExpanded ? 'true' : 'false'}
        onMouseEnter={handleDesktopMouseEnter}
        onMouseLeave={handleDesktopMouseLeave}
        onFocusCapture={handleDesktopFocusCapture}
        onBlurCapture={handleDesktopBlurCapture}
        className={`no-print hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 shrink-0 bg-[#02379F] border-r border-white/15 text-white flex-col overflow-hidden transition-[width,box-shadow] duration-200 ease-in-out motion-reduce:transition-none ${
          isDesktopExpanded ? 'w-64 shadow-xl' : 'w-16'
        }`}
      >
        {renderSidebarContent(isDesktopExpanded, false)}
      </aside>

      {/* Mobile / Tablet Slide-over Sidebar */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            data-testid="mobile-sidebar-backdrop"
            className="fixed inset-0 bg-slate-900/40 transition-opacity motion-reduce:transition-none"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            data-testid="admin-mobile-sidebar"
            className="relative z-10 w-64 max-w-[85vw] bg-[#02379F] border-r border-white/15 text-white flex flex-col h-full shadow-lg"
          >
            {renderSidebarContent(true, true)}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col lg:pl-16 print:pl-0">
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              <span>Menu</span>
            </button>
            <span className="text-xs text-slate-500 truncate">
              YK Infra Systems · AMC Management
            </span>
          </div>
          <NotificationBell align="right" />
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 print:p-0">
          <div className="mx-auto w-full max-w-7xl print:max-w-none">
            <ErrorBoundary scope="route" resetKey={location.pathname}>
              <Suspense fallback={<RouteLoader />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  )
}
