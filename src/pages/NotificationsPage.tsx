import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { useToast } from '../context/ToastContext'
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal'
import { DeleteActionButton } from '../components/DeleteActionButton'
import { PushNotificationToggle } from '../components/PushNotificationToggle'
import { formatTimestampIST } from '../lib/date'
import {
  getNotificationMeta,
  syncSystemNotifications,
  type NotificationCategory,
  type NotificationTone,
} from '../lib/notifications'
import type { NotificationRecord } from '../types/database'

const PAGE_SIZE = 20

const TONE_BADGE_STYLES: Record<NotificationTone, string> = {
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  info: 'bg-blue-50 text-blue-700 border-blue-200',
  financial: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

type FilterKey = 'all' | 'unread' | NotificationCategory

export function NotificationsPage() {
  const { profile } = useAuth()
  const {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const isAdmin = profile?.role === 'admin'
  const [filter, setFilter] = useState<FilterKey>('all')
  const [page, setPage] = useState(1)

  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<NotificationRecord | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const filterTabs: { key: FilterKey; label: string }[] = isAdmin
    ? [
        { key: 'all', label: `All (${notifications.length})` },
        { key: 'unread', label: `Unread (${unreadCount})` },
        { key: 'amc', label: 'AMC Contracts' },
        { key: 'visits', label: 'Visits' },
        { key: 'financial', label: 'Invoices & Payments' },
        { key: 'quotations', label: 'Quotations' },
      ]
    : [
        { key: 'all', label: `All (${notifications.length})` },
        { key: 'unread', label: `Unread (${unreadCount})` },
        { key: 'visits', label: 'My Visits' },
      ]

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'all') return true
      if (filter === 'unread') return !n.is_read
      return getNotificationMeta(n.type).category === filter
    })
  }, [notifications, filter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  async function handleRunReminderSync() {
    if (!isAdmin || syncing) return
    setSyncing(true)
    setSyncMessage(null)
    setSyncError(null)

    const result = await syncSystemNotifications()
    setSyncing(false)

    if (result.error) {
      setSyncError(result.error)
      return
    }

    if (result.createdCount > 0) {
      setSyncMessage(
        `Added ${result.createdCount} new ${
          result.createdCount === 1 ? 'reminder' : 'reminders'
        } (${result.skippedCount} already up to date).`
      )
    } else {
      setSyncMessage(
        `No new reminders found (${result.skippedCount} existing reminders already logged).`
      )
    }

    await refresh()
  }

  function handleOpenNotification(item: NotificationRecord) {
    if (!item.is_read) {
      void markAsRead(item.id)
    }
    if (item.link) {
      if (!isAdmin && !item.link.startsWith('/worker')) return
      navigate(item.link)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)

    const result = await deleteNotification(deleteTarget.id)
    setDeleting(false)

    if (!result.ok) {
      setDeleteError(result.message)
      if (!result.restricted) {
        showToast(result.message, 'error')
      }
      return
    }

    setDeleteTarget(null)
    showToast(result.message, 'success')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Notifications</h2>
          <p className="text-sm text-slate-600">
            {isAdmin
              ? 'AMC expiry alerts, service visit reminders, receivables aging, and quotation updates'
              : 'Updates and reminders for your assigned maintenance visits'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleRunReminderSync()}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {syncing ? 'Checking...' : 'Check for New Reminders'}
            </button>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllAsRead()}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Mark All as Read
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      <PushNotificationToggle variant="bar" />

      {syncMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {syncError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          Failed to check reminders: {syncError}
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {filterTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setFilter(t.key)
              setPage(1)
            }}
            className={`rounded-md px-3 py-1.5 text-xs sm:text-sm font-medium border cursor-pointer ${
              filter === t.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">Loading notifications...</p>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-red-700">Failed to load notifications: {error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center space-y-2">
          <p className="text-sm text-slate-600">
            {filter === 'unread'
              ? 'No unread notifications.'
              : 'No notifications in this category yet.'}
          </p>
          {isAdmin && filter === 'all' && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleRunReminderSync()}
              className="mt-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Check for New Reminders
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="divide-y divide-slate-200">
            {paged.map((item) => {
              const meta = getNotificationMeta(item.type)
              const canOpen = Boolean(
                item.link && (isAdmin || item.link.startsWith('/worker'))
              )

              return (
                <div
                  key={item.id}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                    item.is_read ? 'bg-white' : 'bg-slate-50/80'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${TONE_BADGE_STYLES[meta.tone]}`}
                      >
                        {meta.label}
                      </span>
                      {!item.is_read && (
                        <span className="inline-flex items-center rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Unread
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        {formatTimestampIST(item.created_at)}
                      </span>
                    </div>

                    <p
                      className={`text-sm text-slate-900 ${
                        item.is_read ? 'font-medium' : 'font-semibold'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.body && <p className="text-sm text-slate-600">{item.body}</p>}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {canOpen && (
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(item)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Open Record
                      </button>
                    )}
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => void markAsRead(item.id)}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                    {isAdmin && (
                      <DeleteActionButton
                        recordLabel={item.title}
                        className="text-xs"
                        onClick={() => {
                          setDeleteError(null)
                          setDeleteTarget(item)
                        }}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {totalPages > 1 && (
            <div className="border-t border-slate-200 px-5 py-3 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages} ({filtered.length} notifications)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        recordName={deleteTarget ? deleteTarget.title : 'Notification'}
        recordDetails={deleteTarget?.body ?? null}
        error={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
