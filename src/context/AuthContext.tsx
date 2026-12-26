import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { deactivateCurrentDevicePushOnSignOut } from '../lib/pushNotifications'
import type { Profile } from '../types/database'

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  authError: string | null
  clearAuthError: () => void
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)

  const fetchAndValidateProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .eq('id', userId)
      .single()

    if (error || !data) {
      await supabase.auth.signOut()
      setSession(null)
      setProfile(null)
      setAuthError('Unable to load your user profile. Please contact an administrator.')
      return null
    }

    const userProfile = data as Profile

    if (!userProfile.is_active) {
      await supabase.auth.signOut()
      setSession(null)
      setProfile(null)
      setAuthError('Your account is inactive. Please contact an administrator.')
      return null
    }

    setProfile(userProfile)
    return userProfile
  }, [])

  useEffect(() => {
    let mounted = true

    async function initAuth() {
      try {
        const {
          data: { session: initialSession },
          error,
        } = await supabase.auth.getSession()

        if (!mounted) return

        if (error) {
          setAuthError(error.message)
          setSession(null)
          setProfile(null)
          setLoading(false)
          return
        }

        if (initialSession?.user) {
          setSession(initialSession)
          await fetchAndValidateProfile(initialSession.user.id)
        } else {
          setSession(null)
          setProfile(null)
        }
      } catch (err) {
        if (mounted) {
          setAuthError(err instanceof Error ? err.message : 'Failed to initialize authentication.')
        }
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }

    initAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return

      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        setSession(null)
        setProfile(null)
        setLoading(false)
        return
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSession(nextSession)
        // Defer profile query outside the auth callback to avoid Supabase client lock contention
        setTimeout(() => {
          if (mounted && nextSession.user) {
            fetchAndValidateProfile(nextSession.user.id).finally(() => {
              if (mounted) setLoading(false)
            })
          }
        }, 0)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [fetchAndValidateProfile])

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error: string | null }> => {
      setAuthError(null)
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) {
        setAuthError(error.message)
        return { error: error.message }
      }

      if (!data.user) {
        const msg = 'Sign in failed. Please try again.'
        setAuthError(msg)
        return { error: msg }
      }

      const validProfile = await fetchAndValidateProfile(data.user.id)
      if (!validProfile) {
        return {
          error: 'Your account is inactive or has no profile. Please contact an administrator.',
        }
      }

      setSession(data.session)
      return { error: null }
    },
    [fetchAndValidateProfile]
  )

  const signOut = useCallback(async () => {
    setAuthError(null)
    if (session?.user?.id) {
      try {
        await deactivateCurrentDevicePushOnSignOut(session.user.id)
      } catch {
        // Non-blocking: always complete sign-out even if push cleanup fails or is offline
      }
    }
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }, [session?.user?.id])

  const clearAuthError = useCallback(() => {
    setAuthError(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        authError,
        clearAuthError,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
