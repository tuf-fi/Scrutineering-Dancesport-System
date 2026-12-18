import { Role } from '@bis/shared'
import { useNavigate } from 'react-router'
import { Select } from '../../components/ui/index.ts'
import { ROLE_LABEL } from '../../lib/format.ts'
import { useAuth } from '../../stores/auth.ts'
import { IMITABLE } from '../imitate.ts'
import { roleHome } from '../nav.ts'

// The developer account picks a staff role and sees only what that role sees; "All screens" goes back
export function ImitateRole() {
  const dev = useAuth((s) => s.user?.dev === true)
  const imitating = useAuth((s) => s.imitating)
  const imitate = useAuth((s) => s.imitate)
  const navigate = useNavigate()
  if (!dev) return null
  return (
    <div className="mx-3 mt-1 px-3">
      <Select
        label="Imitate a role"
        value={imitating ?? ''}
        onChange={(e) => {
          const role = (e.target.value || null) as Role | null
          imitate(role)
          navigate(role ? roleHome[role] : '/admin', { replace: true })
        }}
      >
        <option value="">All screens</option>
        {IMITABLE.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABEL[role]}
          </option>
        ))}
      </Select>
    </div>
  )
}

// For the screens that have no sidebar (the announcer): says which role is imitated and goes back
export function StopImitating() {
  const imitating = useAuth((s) => s.imitating)
  const imitate = useAuth((s) => s.imitate)
  const navigate = useNavigate()
  if (!imitating) return null
  return (
    <button
      type="button"
      onClick={() => {
        imitate(null)
        navigate('/admin', { replace: true })
      }}
      className="whitespace-nowrap rounded-md border border-white/20 px-3 py-1.5 text-small text-white/80 hover:border-gold-300 hover:text-white"
    >
      Imitating {ROLE_LABEL[imitating]} · Stop
    </button>
  )
}
