import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthContext'
import { supabase } from '../lib/supabase'
import type { NotificationRecord } from '../types/database'

interface NotificationContextValue {
  notifications: NotificationRecord[]
  unreadCount: number
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  markAsRead: (id: string) => Promise<void>
  markAllAsRead: () => Promise<void>
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth()
  const [notifications, setNotifications] = useState<NotificationRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!user?.id || !profile) {
      setNotifications([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('notifications')
      .select('id, user_id, type, title, body, link, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200)

    if (fetchError) {
      setError(fetchError.message)
      setNotifications([])
    } else {
      setNotifications((data ?? []) as NotificationRecord[])
    }

    setLoading(false)
  }, [user?.id, profile])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  )

  const markAsRead = useCallback(
    async (id: string) => {
      if (!user?.id) return
      const target = notifications.find((n) => n.id === id)
      if (!target || target.is_read) return

      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))

      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id)
        .eq('user_id', user.id)

      if (updateError) {
        // Revert optimistic update on failure
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: false } : n)))
        setError(updateError.message)
      }
    },
    [user?.id, notifications]
  )

  const markAllAsRead = useCallback(async () => {
    if (!user?.id || unreadCount === 0) return

    const prevSnapshot = notifications
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))

    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false)

    if (updateError) {
      setNotifications(prevSnapshot)
      setError(updateError.message)
    }
  }, [user?.id, unreadCount, notifications])

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        refresh,
        markAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider')
  }
  return ctx
}
