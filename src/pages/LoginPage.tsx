import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  YK_LOGO_NATURAL_HEIGHT,
  YK_LOGO_NATURAL_WIDTH,
  YK_LOGO_PATH,
} from '../lib/branding'

export function LoginPage() {
  const { session, profile, loading, authError, clearAuthError, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-600">Checking session...</p>
      </div>
    )
  }

  if (session && profile) {
    return <Navigate to={profile.role === 'admin' ? '/admin' : '/worker'} replace />
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    clearAuthError()

    if (!email.trim() || !password) {
      setLocalError('Please enter both email and password.')
      return
    }

    setSubmitting(true)
    const { error } = await signIn(email, password)
    setSubmitting(false)

    if (error && !authError) {
      setLocalError(error)
    }
  }

  const displayError = authError || localError

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4 py-8">
      <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl px-6 py-8 sm:px-9 sm:py-10 shadow-lg shadow-slate-900/5">
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src={YK_LOGO_PATH}
            alt="YK Infra Systems Logo"
            width={YK_LOGO_NATURAL_WIDTH}
            height={YK_LOGO_NATURAL_HEIGHT}
            className="h-16 sm:h-20 w-auto object-contain select-none"
          />
          <h1 className="mt-4 text-xl sm:text-2xl font-bold tracking-[0.08em] text-slate-900 uppercase">
            YK INFRA SYSTEMS
          </h1>
          <p className="mt-1.5 text-[11px] sm:text-xs font-semibold tracking-[0.2em] text-[#2f6f5e] uppercase">
            AMC MANAGEMENT PORTAL
          </p>
          <div className="mt-4 h-0.5 w-12 rounded-full bg-[#2f6f5e]/40" aria-hidden="true" />
        </div>

        {displayError && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {displayError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              placeholder="name@company.com"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2f6f5e] focus:ring-2 focus:ring-[#2f6f5e]/15 focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2f6f5e] focus:ring-2 focus:ring-[#2f6f5e]/15 focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:opacity-50 cursor-pointer transition-colors"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}
