import { Role, type SessionUser } from '@bis/shared'
import type { Server as HttpServer } from 'node:http'
import type { Server as HttpsServer } from 'node:https'
import { Server } from 'socket.io'
import { Presence, type Hub } from './hub.ts'

export const SESSION_COOKIE = 'bis_session'

const STAFF_ROLES: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

// Rooms: every connection is in "public"; a signed-in one is also in "signedin", staff roles in "staff", "me:<id>" and "role:<role>"
export function createSocketHub(server: HttpServer | HttpsServer, verify: (token: string) => SessionUser | null): Hub {
  const io = new Server(server, { serveClient: false })
  const presence = new Presence()

  io.on('connection', (socket) => {
    const token = cookieValue(socket.handshake.headers.cookie, SESSION_COOKIE)
    const user = token ? verify(token) : null
    socket.join('public')
    if (user) {
      socket.join('signedin')
      if (STAFF_ROLES.includes(user.role)) socket.join('staff')
      socket.join(`me:${user.id}`)
      socket.join(`role:${user.role}`)
      if (user.role === 'adjudicator') presence.seen(user.id)
      socket.on('picks', (message?: { roundId?: unknown; picks?: unknown }) => {
        if (user.role !== 'adjudicator' || typeof message?.roundId !== 'string' || typeof message.picks !== 'object' || message.picks === null) return
        const picks: Record<string, string[]> = {}
        for (const [dance, ids] of Object.entries(message.picks).slice(0, 12)) {
          if (Array.isArray(ids)) picks[dance] = ids.filter((id): id is string => typeof id === 'string').slice(0, 60)
        }
        presence.setPicks(user.id, message.roundId, picks)
        // Only the people who watch the marking hear of it; everyone else's screens stay quiet
        io.to('role:scrutineer').to('role:chairperson').emit('picks', { roundId: message.roundId })
      })
      socket.on('heartbeat', (message?: { holding?: string | null }) => {
        if (user.role === 'adjudicator') presence.seen(user.id, typeof message?.holding === 'string' ? message.holding : null)
      })
    }
  })

  return {
    changed: (scope) => void io.to('signedin').emit('changed', { scope: scope ?? null }),
    submissions: (roundId, snapshot) => void io.to('staff').emit('submissions', { roundId, snapshot }),
    // Guests get no round id, only a nudge to refetch the running order
    floor: (roundId) => {
      io.to('signedin').emit('floor', { roundId })
      io.to('public').emit('program', {})
    },
    published: (info) => void io.to('public').emit('published', info),
    rankings: () => void io.to('public').emit('rankings', {}),
    alert: (roles, note) => void roles.forEach((role) => io.to(`role:${role}`).emit('alert', note)),
    notify: (athleteId) => void io.to(`me:${athleteId}`).emit('notification', {}),
    program: () => void io.to('public').emit('program', {}),
    seen: (id, holding) => presence.seen(id, holding ?? null),
    lastSeen: (id) => presence.lastSeen(id),
    setPicks: (id, roundId, picks) => presence.setPicks(id, roundId, picks),
    picksOf: (id) => presence.picksOf(id),
    holding: (id) => presence.holding(id),
    close: () =>
      new Promise<void>((resolve) => {
        io.close(() => resolve())
      }),
  }
}
