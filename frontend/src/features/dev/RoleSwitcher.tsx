import { Role, type SessionUser } from '@bis/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import * as api from '../../api/index.ts'
import { roleHome } from '../../app/nav.ts'
import { Button, Dialog, toast } from '../../components/ui/index.ts'
import { ROLE_LABEL } from '../../lib/format.ts'
import { useAuth } from '../../stores/auth.ts'

// Ctrl+Shift+D signs in as any role with no password. The server offers this only when BIS_DEV_SIGN_IN is on; elsewhere
// the shortcut does nothing outside a development build.
export function RoleSwitcher() {
  const [accounts, setAccounts] = useState<SessionUser[] | null>(null)
  const [off, setOff] = useState(false)
  const user = useAuth((s) => s.user)
  const signIn = useAuth((s) => s.signIn)
  const signOut = useAuth((s) => s.signOut)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const open = accounts !== null || off

  useEffect(() => {
    async function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd')) return
      e.preventDefault()
      if (open) return close()
      try {
        setAccounts(await api.getDevAccounts())
      } catch {
        if (import.meta.env.DEV) setOff(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function close() {
    setAccounts(null)
    setOff(false)
  }

  async function choose(role: Role) {
    try {
      if (role === Role.Public) {
        await api.signOut().catch(() => {})
        signOut()
      } else {
        signIn(await api.signInDev(role))
      }
      queryClient.clear()
      close()
      navigate(roleHome[role])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not switch role.')
    }
  }

  const current = user?.role ?? Role.Public
  const choices = [...(accounts ?? []), { id: 'public', name: 'Signed out', role: Role.Public }]

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Switch role"
      description={off ? undefined : 'Development only. Signs in as the first account of that role, with no password.'}
      actions={
        <Button variant="ghost" onClick={close}>
          Close
        </Button>
      }
    >
      {off ? (
        <p className="text-sm text-neutral-700">
          Dev sign-in is off on this server. Set <code>BIS_DEV_SIGN_IN=true</code> in <code>backend/.env</code> and restart it.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {choices.map((choice) => (
            <li key={choice.role}>
              <Button
                variant="secondary"
                className="w-full justify-between"
                aria-current={choice.role === current ? 'true' : undefined}
                title={choice.name}
                onClick={() => choose(choice.role)}
              >
                {ROLE_LABEL[choice.role]}
                {choice.role === current && <span className="size-1.5 rounded-full bg-gold-500" aria-label="current" />}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
