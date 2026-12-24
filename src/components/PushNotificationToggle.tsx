import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import {
  disableDevicePushNotifications,
  enableDevicePushNotifications,
  getCurrentDevicePushState,
  sendTestPushNotification,
  type PushEnvironmentStatus,
} from '../lib/pushNotifications'

interface PushNotificationToggleProps {
  variant?: 'compact' | 'bar'
}

export function PushNotificationToggle({ variant = 'bar' }: PushNotificationToggleProps) {
  const { user } = useAuth()
  const [environment, setEnvironment] = useState<PushEnvironmentStatus | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const syncState = useCallback(async () => {
    if (!user?.id) {
      setLoading(false)
      return
    }
    setLoading(true)
    const state = await getCurrentDevicePushState(user.id)
    setEnvironment(state.environment)
    setEnabled(state.enabled)
    setLoading(false)
  }, [user?.id])

  useEffect(() => {
    void syncState()
  }, [syncState])

  if (!user?.id || loading || !environment) {
    return null
  }

  async function handleEnable() {
    if (!user?.id || busy) return
    setBusy(true)
    setStatusMessage(null)
    setErrorMessage(null)
    const res = await enableDevicePushNotifications(user.id)
    setBusy(false)
    if (res.ok) {
      setEnabled(Boolean(res.enabled))
      setStatusMessage(res.message)
      setEnvironment((prev) => (prev ? { ...prev, permission: 'granted' } : prev))
    } else {
      setErrorMessage(res.message)
      await syncState()
    }
  }

  async function handleDisable() {
    if (!user?.id || busy) return
    setBusy(true)
    setStatusMessage(null)
    setErrorMessage(null)
    const res = await disableDevicePushNotifications(user.id)
    setBusy(false)
    if (res.ok) {
      setEnabled(false)
      setStatusMessage(res.message)
    } else {
      setErrorMessage(res.message)
    }
  }

  async function handleSendTest() {
    if (testing) return
    setTesting(true)
    setStatusMessage(null)
    setErrorMessage(null)
    const res = await sendTestPushNotification()
    setTesting(false)
    if (res.ok) {
      setStatusMessage(res.message)
    } else {
      setErrorMessage(res.message)
    }
  }

  const isBlocked = environment.permission === 'denied'
  const canEnable =
    !enabled &&
    !isBlocked &&
    !environment.needsIosHomeScreen &&
    environment.supported &&
    !environment.missingVapidKey

  const statusText = enabled
    ? 'Enabled on this device'
    : environment.needsIosHomeScreen
      ? 'Add to Home Screen on iPhone to enable'
      : !environment.supported
        ? 'Not supported on this browser'
        : isBlocked
          ? 'Blocked in browser settings'
          : environment.missingVapidKey
            ? 'Not configured (VAPID key pending)'
            : 'Off on this device'

  if (variant === 'compact') {
    return (
      <div
        data-testid="push-toggle-compact"
        className="flex flex-col gap-1 border-b border-slate-200 pb-2 mb-2 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-800 truncate">Device Push Alerts</p>
            <p className="text-[11px] text-slate-500 truncate">{statusText}</p>
          </div>
          {enabled ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisable()}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {busy ? 'Saving...' : 'Disable'}
            </button>
          ) : canEnable ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnable()}
              className="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {busy ? 'Enabling...' : 'Enable'}
            </button>
          ) : null}
        </div>
        {errorMessage && <p className="text-[11px] text-red-600">{errorMessage}</p>}
        {statusMessage && <p className="text-[11px] text-emerald-700">{statusMessage}</p>}
      </div>
    )
  }

  return (
    <div
      data-testid="push-toggle-bar"
      className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-slate-900">Push Notifications</p>
          <span
            className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
              enabled
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {statusText}
          </span>
        </div>
        {errorMessage ? (
          <p className="mt-1 text-xs text-red-600" role="alert">
            {errorMessage}
          </p>
        ) : statusMessage ? (
          <p className="mt-1 text-xs text-emerald-700">{statusMessage}</p>
        ) : (
          <p className="mt-0.5 text-xs text-slate-500">
            Receive alerts on this phone or laptop even when the portal is in the background.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {enabled && (
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleSendTest()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {testing ? 'Sending...' : 'Send Test'}
          </button>
        )}
        {enabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDisable()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Disabling...' : 'Disable'}
          </button>
        ) : canEnable ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleEnable()}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Enabling...' : 'Enable Push Notifications'}
          </button>
        ) : null}
      </div>
    </div>
  )
}
