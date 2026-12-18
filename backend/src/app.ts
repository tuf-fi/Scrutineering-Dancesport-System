import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import fastifyStatic from '@fastify/static'
import { ScoringError } from '@bis/scoring'
import { Role, type SessionUser } from '@bis/shared'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { RequestLimiter } from './auth/ratelimit.ts'
import { adjudicatorSession, athleteSession, devAccounts, memberSession, AttemptLimiter, resolveSession, staffSession, startVersion } from './auth/signin.ts'
import { createAthlete } from './services/athletes.ts'
import { requestPasswordReset, resetPassword, sendVerification, verifyEmail } from './services/emailLinks.ts'
import { createMailer, type Mailer } from './mail.ts'
import { createMember } from './services/members.ts'
import { record } from './core/audit.ts'
import { noBackups, type Backups } from './backup.ts'
import type { Config } from './config.ts'
import { HttpError, type Ctx } from './core/context.ts'
import type { Db, Sqlite } from './db/client.ts'

import { now } from './ids.ts'
import { createSocketHub, SESSION_COOKIE } from './realtime/socket.ts'
import type { Hub } from './realtime/hub.ts'
import { keepAlert } from './services/staffAlerts.ts'
import { allowed, endpoint } from './registry.ts'
import { pauseWhileOffline } from './services/offlineDay.ts'
import { registerOfflineRoutes } from './offlineRoutes.ts'
import { submissionSnapshot } from './services/rounds.ts'
import { MAX_PHOTO, floorRounds, pictureVersion } from './services/shared.ts'
import { registerSeo } from './seo.ts'
import { SITE_IMAGE_KEYS } from './services/site.ts'

// Thrown to undo what the Dev account just tried
class RolledBack extends Error {}

export interface AppDeps {
  config: Config
  sqlite: Sqlite
  db: Db
  // Tests pass a silent hub; the real server attaches Socket.IO
  hub?: Hub
  // Tests pass one that records what would be sent; the real server sends through the provider in its settings
  mailer?: Mailer
  backups?: Backups
  // How often the live board is checked for a phone that went quiet; 0 turns it off
  liveBoardMs?: number
}

const SESSION_HOURS = 12

// When the admin was last told about a wrong PIN
let lastPinAlert = 0

export async function buildApp({ config, sqlite, db, hub: givenHub, mailer = createMailer(config), backups = noBackups(), liveBoardMs = 3000 }: AppDeps) {
  const options = { logger: false, bodyLimit: 8 * 1024 * 1024, trustProxy: typeof config.trustProxy === 'number' ? (_address: string, hop: number) => hop < (config.trustProxy as number) : config.trustProxy }
  const app = Fastify(options) as unknown as FastifyInstance
  await app.register(cookie)
  await app.register(jwt, { secret: config.cookieSecret })

  type Claims = SessionUser & { sv?: number }
  const verifyToken = (token: string): Claims | null => {
    try {
      return app.jwt.verify<Claims>(token)
    } catch {
      return null
    }
  }
  // A token counts only while its account still exists and has not been signed out; sockets obey the same rule
  const resolveToken = (token: string): SessionUser | null => {
    const claims = verifyToken(token)
    return claims ? resolveSession(baseContext(null), claims) : null
  }
  const liveHub = givenHub ?? createSocketHub(app.server, resolveToken)
  // Staff alerts are kept before they are sent, so they can still be read once the pop-up is gone
  const hub: Hub = {
    ...liveHub,
    alert: (roles, note) => {
      keepAlert(db, roles, note)
      liveHub.alert(roles, note)
    },
  }
  // A backup folder that stops (or starts) working is shown on the scrutineer's screen at once
  backups.onChange(() => hub.changed('backups'))

  const baseContext = (user: SessionUser | null, deferred: Array<() => void> = []): Ctx => ({
    db,
    sqlite,
    hub,
    mailer,
    backups,
    config,
    user,
    defer: (task) => void deferred.push(task),
    afterApproval: () => void backups.run(),
  })

  const sessionOf = (request: FastifyRequest): SessionUser | null => {
    const token = request.cookies[SESSION_COOKIE]
    return token ? resolveToken(token) : null
  }

  const sendError = (reply: FastifyReply, error: unknown) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message })
    if (error instanceof ScoringError) return reply.code(409).send({ error: error.issues.join(' ') })
    console.error(error)
    return reply.code(500).send({ error: 'Something went wrong on the server.' })
  }

  const startSession = (reply: FastifyReply, user: SessionUser, version = 0) => {
    const token = app.jwt.sign({ id: user.id, name: user.name, role: user.role, letter: user.letter, sv: version }, { expiresIn: `${SESSION_HOURS}h` })
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      path: '/',
      maxAge: SESSION_HOURS * 3600,
    })
    return { data: user }
  }

  // The host's health check reads this
  app.get('/api/health', async (_request, reply) => {
    try {
      sqlite.prepare('select 1').get()
    } catch {
      return reply.code(503).send({ status: 'error', database: false, time: now() })
    }
    // mode tells a phone, a person or a script which server it reached: the online one or the venue laptop
    return { status: 'ok', database: true, mode: config.venue ? 'venue' : 'online', time: now() }
  })

  // ---- Pictures ----

  // A competition's card photo and the home page pictures are kept as data URLs; each is sent from an address of its own
  // so it can be cached, instead of inside every list that mentions it. The address carries a version, so it never goes stale.
  const sendPicture = (request: FastifyRequest, reply: FastifyReply, data: string | null | undefined, cache = 'public, max-age=31536000, immutable') => {
    const parts = data ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data) : null
    if (!data || !parts) return reply.code(404).send({ error: 'There is no picture here.' })
    const etag = `"${pictureVersion(data)}"`
    reply.header('ETag', etag).header('Cache-Control', cache)
    if (request.headers['if-none-match'] === etag) return reply.code(304).send()
    return reply.header('Content-Type', parts[1]).send(Buffer.from(parts[2]!, 'base64'))
  }
  app.get('/api/competition-image/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const row = sqlite.prepare('SELECT image FROM competitions WHERE id = ?').get(id) as { image: string | null } | undefined
    return sendPicture(request, reply, row?.image)
  })
  app.get('/api/site-image/:which', async (request, reply) => {
    const key = SITE_IMAGE_KEYS[(request.params as { which: string }).which]
    const row = key ? (sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined) : undefined
    return sendPicture(request, reply, row?.value)
  })
  // A payment screenshot is private: the admin, the secretariat and the team it belongs to see it, and browsers do not share it
  const staffRole = (user: SessionUser | null) => user?.role === Role.Admin || user?.role === Role.Secretariat
  const teamOf = (user: SessionUser | null) =>
    user?.role === Role.Team ? ((sqlite.prepare('SELECT linked_id AS teamId FROM member_accounts WHERE id = ?').get(user.id) as { teamId: string | null } | undefined)?.teamId ?? null) : null
  const notYours = (reply: FastifyReply) => reply.code(403).send({ error: 'This screenshot is not yours to see.' })
  app.get('/api/payment-receipt/:id', async (request, reply) => {
    const user = sessionOf(request)
    const row = sqlite.prepare('SELECT receipt, team_id AS teamId FROM payments WHERE id = ?').get((request.params as { id: string }).id) as { receipt: string | null; teamId: string } | undefined
    const team = teamOf(user)
    if (!staffRole(user) && !(team && row?.teamId === team)) return notYours(reply)
    return sendPicture(request, reply, row?.receipt, 'private, no-cache')
  })
  // The screenshot sent with an entry request: for the staff and for whoever sent it
  app.get('/api/entry-request-receipt/:id', async (request, reply) => {
    const user = sessionOf(request)
    const row = sqlite.prepare('SELECT receipt, requester_id AS requesterId FROM entry_requests WHERE id = ?').get((request.params as { id: string }).id) as { receipt: string; requesterId: string } | undefined
    if (!staffRole(user) && !(user && row?.requesterId === user.id)) return notYours(reply)
    return sendPicture(request, reply, row?.receipt, 'private, no-cache')
  })
  // A membership payment the secretariat decided on, from the athlete's history: for the staff, the athlete and their team
  app.get('/api/membership-receipt/:id/:index', async (request, reply) => {
    const { id, index } = request.params as { id: string; index: string }
    const user = sessionOf(request)
    const row = sqlite.prepare('SELECT membership_history AS history, team_id AS teamId FROM athletes WHERE id = ?').get(id) as { history: string; teamId: string | null } | undefined
    const mine = user?.role === Role.Athlete && user.id === id
    const team = teamOf(user)
    if (!mine && !staffRole(user) && !(team && row?.teamId === team)) return notYours(reply)
    const event = row ? (JSON.parse(row.history) as { receipt?: string }[])[Number(index)] : undefined
    return sendPicture(request, reply, event?.receipt, 'private, no-cache')
  })

  // ---- Sign-in ----

  // Wrong guesses are counted three ways: per address and name; per account from anywhere, so guessing spread over many
  // addresses still runs out; and for PINs across everyone, because a PIN has only 9,000 values and a success must not
  // reset that count (a valid PIN in the attacker's hands would otherwise buy more guesses).
  const limiter = new AttemptLimiter()
  const accounts = new AttemptLimiter(20, 15 * 60_000)
  const pins = new AttemptLimiter(25, 10 * 60_000)
  const attempt = async (request: FastifyRequest, reply: FastifyReply, identity: string, make: (ctx: Ctx) => SessionUser, kind: 'account' | 'pin' = 'account') => {
    const key = `${request.ip}|${identity.toLowerCase()}`
    const wide = kind === 'pin' ? pins : accounts
    const wideKey = kind === 'pin' ? 'pin' : identity.toLowerCase()
    try {
      limiter.check(key)
      wide.check(wideKey)
      const ctx = baseContext(null)
      const user = make(ctx)
      limiter.succeeded(key)
      if (kind === 'account') wide.succeeded(wideKey)
      else record(db, user.id, 'Adjudicator signed in', user.name)
      return startSession(reply, user, startVersion(ctx, user))
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        limiter.failed(key)
        wide.failed(wideKey)
        if (kind === 'pin') {
          record(db, 'pin-sign-in', 'Failed PIN sign-in', request.ip)
          // A wrong PIN now and then is normal; the admin hears about it at most once a minute
          if (Date.now() - lastPinAlert > 60_000) {
            lastPinAlert = Date.now()
            hub.alert([Role.Admin], { title: 'Wrong PIN tried', detail: 'Someone entered a PIN that is not registered', link: '/admin/security' })
          }
        }
      }
      return sendError(reply, error)
    }
  }
  // Nothing sent to these routes is large, unlike a payment receipt
  const small = { bodyLimit: 16 * 1024 }
  // A sign-up also carries the photo, which can be up to MAX_PHOTO characters
  const withPhoto = { bodyLimit: MAX_PHOTO + 16 * 1024 }
  const body = (request: FastifyRequest) => (request.body ?? {}) as Record<string, string>

  app.post('/api/auth/staff', small, (request, reply) =>
    attempt(request, reply, String(body(request).username ?? ''), (ctx) => staffSession(ctx, String(body(request).username ?? ''), String(body(request).password ?? ''), String(body(request).code ?? ''))),
  )
  app.post('/api/auth/adjudicator', small, (request, reply) =>
    attempt(request, reply, 'pin', (ctx) => adjudicatorSession(ctx, String(body(request).pin ?? '')), 'pin'),
  )
  app.post('/api/auth/athlete', small, (request, reply) =>
    attempt(request, reply, String(body(request).email ?? ''), (ctx) => athleteSession(ctx, String(body(request).email ?? ''), String(body(request).password ?? ''))),
  )
  // One change made without a signed-in person, its emails sent once it is saved
  const inTransaction = <T>(make: (ctx: Ctx) => T): T => {
    const deferred: Array<() => void> = []
    const result = sqlite.transaction(() => make(baseContext(null, deferred)))()
    for (const task of deferred) task()
    return result
  }
  // Anyone can make an account, so a few per address per hour keeps one visitor from filling the database
  const signUps = new RequestLimiter(5, 60 * 60_000)
  app.post('/api/auth/athlete/sign-up', withPhoto, async (request, reply) => {
    if (!signUps.take(request.ip)) return reply.code(429).header('retry-after', '3600').send({ error: 'Too many new accounts from this connection. Try again later.' })
    try {
      const input = body(request)
      const user = inTransaction((ctx) => {
        const made = createAthlete(ctx, { name: String(input.name ?? ''), email: String(input.email ?? ''), password: String(input.password ?? ''), photo: String(input.photo ?? '') })
        sendVerification(ctx, 'athlete', made.id)
        return made
      })
      return startSession(reply, { ...user, confirmEmail: mailer.enabled }, 0)
    } catch (error) {
      return sendError(reply, error)
    }
  })
  for (const role of ['coach', 'team'] as const) {
    app.post(`/api/auth/${role}`, small, (request, reply) =>
      attempt(request, reply, String(body(request).email ?? ''), (ctx) => memberSession(ctx, role, String(body(request).email ?? ''), String(body(request).password ?? ''))),
    )
    app.post(`/api/auth/${role}/sign-up`, withPhoto, async (request, reply) => {
      if (!signUps.take(request.ip)) return reply.code(429).header('retry-after', '3600').send({ error: 'Too many new accounts from this connection. Try again later.' })
      try {
        const input = body(request)
        const user = inTransaction((ctx) => {
          const made = createMember(ctx, role, { name: String(input.name ?? ''), email: String(input.email ?? ''), password: String(input.password ?? ''), photo: String(input.photo ?? '') })
          sendVerification(ctx, 'member', made.id)
          return made
        })
        return startSession(reply, { ...user, confirmEmail: mailer.enabled }, 0)
      } catch (error) {
        return sendError(reply, error)
      }
    })
  }
  // Forgot password, for athletes, coaches and teams. The answer is the same whether or not the email has an account.
  const resetsByAddress = new RequestLimiter(10, 15 * 60_000)
  const resetsByEmail = new RequestLimiter(3, 60 * 60_000)
  app.post('/api/auth/forgot', small, async (request, reply) => {
    const input = body(request)
    if (!resetsByAddress.take(request.ip) || !resetsByEmail.take(`${input.role}|${String(input.email ?? '').trim().toLowerCase()}`)) {
      return reply.code(429).header('retry-after', '3600').send({ error: 'Too many requests. Try again in a while.' })
    }
    try {
      inTransaction((ctx) => requestPasswordReset(ctx, input.role, input.email))
      return { data: null }
    } catch (error) {
      return sendError(reply, error)
    }
  })
  const links = new RequestLimiter(30, 15 * 60_000)
  app.post('/api/auth/reset', small, async (request, reply) => {
    if (!links.take(request.ip)) return reply.code(429).header('retry-after', '900').send({ error: 'Too many attempts. Try again in a few minutes.' })
    try {
      const input = body(request)
      return { data: inTransaction((ctx) => resetPassword(ctx, String(input.token ?? ''), input.password)) }
    } catch (error) {
      return sendError(reply, error)
    }
  })
  app.post('/api/auth/verify', small, async (request, reply) => {
    if (!links.take(request.ip)) return reply.code(429).header('retry-after', '900').send({ error: 'Too many attempts. Try again in a few minutes.' })
    try {
      inTransaction((ctx) => verifyEmail(ctx, String(body(request).token ?? '')))
      return { data: null }
    } catch (error) {
      return sendError(reply, error)
    }
  })
  app.post('/api/auth/sign-out', async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' })
    return { data: null }
  })
  app.get('/api/auth/me', async (request) => ({ data: sessionOf(request) }))
  // Development only: one account per role, signed in without a password, so every role's screens can be checked
  if (config.devSignIn) {
    app.post('/api/auth/dev/accounts', small, async () => ({ data: devAccounts(baseContext(null)) }))
    app.post('/api/auth/dev', small, async (request, reply) => {
      const ctx = baseContext(null)
      const user = devAccounts(ctx).find((u) => u.role === body(request).role)
      if (!user) return reply.code(404).send({ error: 'There is no account with that role yet.' })
      record(db, user.id, 'Dev sign-in', user.name)
      return startSession(reply, user, startVersion(ctx, user))
    })
  }

  registerOfflineRoutes(app, { config, sqlite, db, hub, backups, sessionOf })

  // ---- Every other call: POST /api/call/<name> with { args: [...] } ----

  // Signed-in people are not counted: they are known, and a scrutineer's screen asks often. Everyone else shares a cap
  // per address, so a visitor hammering the public pages cannot slow the competition down.
  const publicLimiter = config.publicRatePerMinute === null ? null : new RequestLimiter(config.publicRatePerMinute)

  app.post('/api/call/:name', async (request, reply) => {
    const { name } = request.params as { name: string }
    const route = endpoint(name)
    if (!route) return reply.code(404).send({ error: 'Unknown request.' })
    const deferred: Array<() => void> = []
    const ctx = baseContext(sessionOf(request), deferred)
    if (!ctx.user && publicLimiter && !publicLimiter.take(request.ip)) {
      return reply.code(429).header('retry-after', '60').send({ error: 'Too many requests. Wait a minute and try again.' })
    }
    const args = Array.isArray((request.body as { args?: unknown } | null)?.args) ? ((request.body as { args: unknown[] }).args) : []
    try {
      allowed(route.access, ctx)
      if (route.write) pauseWhileOffline(ctx, name, route.access)
      // The Dev account tries things out: the change runs and answers like any other, then is rolled back, so nothing it does is kept
      const trying = route.write && ctx.user?.dev === true
      let data: unknown
      if (trying) {
        try {
          sqlite.transaction(() => {
            data = route.run(ctx, args)
            throw new RolledBack()
          })()
        } catch (error) {
          if (!(error instanceof RolledBack)) throw error
        }
        return { data: data ?? null }
      }
      data = route.write ? sqlite.transaction(() => route.run(ctx, args))() : route.run(ctx, args)
      // Only after the change is saved do other screens hear about it
      for (const task of deferred) {
        try {
          task()
        } catch (error) {
          console.error(error)
        }
      }
      if (route.write) {
        hub.changed(name)
        // Every change is copied to the backup folders within a moment
        backups.soon()
      }
      return { data: data ?? null }
    } catch (error) {
      return sendError(reply, error)
    }
  })

  // ---- Live board: tell the scrutineer when a phone goes quiet ----

  const lastBoard = new Map<string, string>()
  let sweep: ReturnType<typeof setInterval> | undefined
  if (liveBoardMs > 0) {
    sweep = setInterval(() => {
      try {
        const ctx = baseContext(null)
        for (const { round } of floorRounds(ctx)) {
          const roundId = round.id
          const snapshot = submissionSnapshot(ctx, roundId)
          const key = JSON.stringify(snapshot)
          if (lastBoard.get(roundId) !== key) {
            lastBoard.set(roundId, key)
            hub.submissions(roundId, snapshot)
          }
        }
      } catch (error) {
        console.error(error)
      }
    }, liveBoardMs)
    sweep.unref()
  }

  // ---- The built frontend, so other devices only need a browser ----

  const frontend = config.frontendDir ? resolve(config.frontendDir) : null
  const hasFrontend = !!frontend && existsSync(resolve(frontend, 'index.html'))
  // robots.txt, sitemap.xml and the per-address tags of the page that search engines and link previews read
  const sendPage = registerSeo(app, { sqlite, origin: config.mail.publicUrl, indexPath: hasFrontend ? resolve(frontend!, 'index.html') : null })
  if (frontend && hasFrontend && sendPage) {
    await app.register(fastifyStatic, {
      root: frontend,
      wildcard: false,
      // The page itself goes through sendPage, which fills in its tags for the address asked
      index: false,
      // The page must always be checked with the server, or a phone could keep an old version for good. Files with a
      // hash in their name never change, so they are kept.
      setHeaders: (res, path) => {
        const name = path.replace(/\\/g, '/')
        res.header('cache-control', /\/assets\//.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache')
      },
    })
    app.setNotFoundHandler((request, reply) => {
      if (request.method === 'GET' && !request.url.startsWith('/api/')) return sendPage(request, reply)
      return reply.code(404).send({ error: 'Unknown request.' })
    })
  } else {
    app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'Unknown request.' }))
  }

  app.addHook('onClose', async () => {
    if (sweep) clearInterval(sweep)
    backups.stop()
    await hub.close()
  })

  return app
}
