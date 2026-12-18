import { Role } from '@bis/shared'
import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../stores/auth.ts'
import { roleHome } from './nav.ts'

const STAFF_ROLES: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]

// Lets a signed-in user through only when their role is listed; the developer account opens every staff area
export function RequireRole({ roles, signInPath }: { roles: Role[]; signInPath: string }) {
  const user = useAuth((s) => s.user)
  const imitating = useAuth((s) => s.imitating)
  if (!user) return <Navigate to={signInPath} replace />
  if (!roles.includes(user.role) && !(user.dev && !imitating && roles.some((r) => STAFF_ROLES.includes(r)))) return <Navigate to={roleHome[user.role]} replace />
  return <Outlet />
}
