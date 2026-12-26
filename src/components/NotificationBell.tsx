import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { formatTimestampIST } from '../lib/date'
import { getNotificationMeta, type NotificationTone } from '../lib/notifications'
import { PushNotificationToggle } from './PushNotificationToggle'
import type { NotificationRecord } from '../types/database'

const TONE_BADGE_STYLES: Record<NotificationTone, string> = {
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  info: 'bg-blue-50 text-blue-700 border-blue-200',
  financial: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

interface NotificationBellProps {
  align?: 'left' | 'right'
}

export function NotificationBell({ align = 'right' }: NotificationBellProps) {
  const { profile } = useAuth()
  const { notifications, unreadCount, loading, error, markAsRead, markAllAsRead } =
    useNotifications()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const basePath = profile?.role === 'admin' ? '/admin/notifications' : '/worker/notifications'
  const recent = notifications.slice(0, 8)

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  function handleItemClick(item: NotificationRecord) {
    setOpen(false)
    if (!item.is_read) {
      void markAsRead(item.id)
    }
    if (item.link) {
      // Enforce role prefix safety on navigation
      if (profile?.role === 'worker' && !item.link.startsWith('/worker')) {
        navigate('/worker/notifications')
        return
      }
      navigate(item.link)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications (${unreadCount} unread)`}
        className="relative inline-flex items-center justify-center rounded-md border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>

        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-2 w-80 sm:w-96 rounded-lg border border-slate-200 bg-white shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
              <p className="text-xs text-slate-500">{unreadCount} unread</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-500">Loading notifications...</p>
            ) : error ? (
              <p className="p-4 text-xs text-red-700 bg-red-50">{error}</p>
            ) : recent.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                You&apos;re all caught up — no notifications yet.
              </p>
            ) : (
              recent.map((item) => {
                const meta = getNotificationMeta(item.type)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer ${
                      item.is_read ? 'bg-white' : 'bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${TONE_BADGE_STYLES[meta.tone]}`}
                      >
                        {meta.label}
                      </span>
                      {!item.is_read && (
                        <span
                          className="h-2 w-2 rounded-full bg-slate-900 shrink-0 mt-1"
                          title="Unread"
                        />
                      )}
                    </div>
                    <p
                      className={`mt-1 text-sm text-slate-900 ${
                        item.is_read ? 'font-normal' : 'font-semibold'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.body && (
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{item.body}</p>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatTimestampIST(item.created_at)}
                    </p>
                  </button>
                )
              })
            )}
          </div>

          <div className="border-t border-slate-200 px-4 py-2.5 text-center">
            <PushNotificationToggle variant="compact" />
            <Link
              to={basePath}
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
