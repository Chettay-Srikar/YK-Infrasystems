import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { UserRole } from '../types/database'

interface ProtectedRouteProps {
  allowedRole: UserRole
}

export function ProtectedRoute({ allowedRole }: ProtectedRouteProps) {
  const { session, profile, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-600">Loading session...</p>
      </div>
    )
  }

  if (!session || !profile) {
    return <Navigate to="/login" replace />
  }

  if (profile.role !== allowedRole) {
    const target = profile.role === 'admin' ? '/admin' : '/worker'
    return <Navigate to={target} replace />
  }

  return <Outlet />
}
