import { useQueryClient } from '@tanstack/react-query'
import { Role } from '@bis/shared'
import { useEffect } from 'react'
import { onReachability, onSessionEnded } from '../api/http.ts'
import { usingMocks } from '../api/mode.ts'
import { connectRealtime } from '../api/realtime.ts'
import { useAuth } from '../stores/auth.ts'
import { useConnection } from '../stores/connection.ts'
import { useOutbox } from '../stores/outbox.ts'

// Many changes can arrive at once (ten phones submitting); refetch once they settle
const SETTLE_MS = 300

// Spectators, athletes, coaches and teams are many and sit on one venue network. A random wait spreads their refetches,
// so a change does not land as one wave that makes the staff and adjudicator screens wait.
const SPREAD_MS = 5000
const spreads = (role: Role | null) => role === null || role === Role.Public || role === Role.Athlete || role === Role.Coach || role === Role.Team

// Keeps the screens in step with the server: connects the socket, refetches when something changes,
// reports whether the server can be reached, and sends the phone's heartbeat
export function useRealtime() {
  const queryClient = useQueryClient()
  const userId = useAuth((s) => s.user?.id ?? null)
  const role = useAuth((s) => s.user?.role ?? null)
  const signOut = useAuth((s) => s.signOut)
  const setOnline = useConnection((s) => s.setOnline)

  useEffect(() => {
    if (usingMocks) return
    onReachability(setOnline)
    onSessionEnded(() => {
      signOut()
      queryClient.clear()
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = connectRealtime({
      heartbeat: role === Role.Adjudicator,
      holding: () => useOutbox.getState().pending?.roundId ?? null,
      onConnect: () => {
        setOnline(true)
        void queryClient.invalidateQueries()
      },
      onDisconnect: () => setOnline(false),
      onChange: () => {
        clearTimeout(timer)
        timer = setTimeout(() => void queryClient.invalidateQueries(), SETTLE_MS + (spreads(role) ? Math.random() * SPREAD_MS : 0))
      },
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
    // A new sign-in needs a new socket, because the server decides what to send from the cookie it opens with
  }, [userId, role, queryClient, setOnline, signOut])
}
