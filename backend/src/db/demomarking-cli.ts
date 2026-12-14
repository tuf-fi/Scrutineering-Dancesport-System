import { compareLetters } from '@bis/shared'
import type { AdjudicatorState, MarkSubmission } from '@bis/shared'
import { io } from 'socket.io-client'
import { loadConfig } from '../config.ts'
import { openDatabase } from './client.ts'
import * as t from './schema.ts'

// pnpm --filter @bis/backend db:demo-marking [--url http://localhost:4000] [--submit 3] [--competition td-floor-demo]
// Plays the adjudicators' phones for the round on the floor: signs each one in by PIN and sends picks, so the Live board fills up.
// The first --submit adjudicators send their marks, one has picked half, one has picked nothing, the rest have all their picks but have not sent.
// Start the round first (Rounds page) and keep the server running. Stays connected until Ctrl+C.
const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback
}
const url = arg('url', `http://localhost:${loadConfig().port}`)
const submitCount = Number(arg('submit', '3'))
const only = arg('competition', '')

const config = loadConfig()
const { db, sqlite } = openDatabase(config.databasePath)
const pins = db.select().from(t.adjudicatorPins).all().filter((p) => !only || p.competitionId === only)
const letters = new Map(db.select().from(t.adjudicators).all().map((a) => [a.id, a.letter]))
sqlite.close()

const shuffle = <T,>(items: T[]) => items.map((v) => ({ v, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.v)

async function post(path: string, body: unknown, cookie?: string) {
  const res = await fetch(`${url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) })
  const payload = (await res.json()) as { data?: unknown; error?: string }
  if (!res.ok) throw new Error(payload.error ?? `${path}: ${res.status}`)
  return { data: payload.data, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}

const phones: Array<{ letter: string; cookie: string; state: Extract<AdjudicatorState, { status: 'marking' }> }> = []
const signedIn = new Set<string>()
for (const { pin, adjudicatorId } of pins) {
  // A second sign-in ends the first, so each adjudicator signs in once
  if (signedIn.has(adjudicatorId)) continue
  try {
    const { cookie } = await post('/api/auth/adjudicator', { pin })
    if (!cookie) continue
    signedIn.add(adjudicatorId)
    const state = (await post('/api/call/getAdjudicatorState', { args: [] }, cookie)).data as AdjudicatorState
    if (state.status === 'marking') phones.push({ letter: letters.get(adjudicatorId) ?? '?', cookie, state })
  } catch {
    // A PIN of another competition, or a retired adjudicator
  }
}
if (phones.length === 0) {
  console.error(`No adjudicator has a round to mark at ${url}. Start a round first, and check the server is running.`)
  process.exit(1)
}
phones.sort((a, b) => compareLetters(a.letter, b.letter))

const live: Array<() => void> = []
phones.forEach(({ letter, cookie, state }, i) => {
  const { task } = state
  const ids = task.competitors.map((c) => c.id)
  const full: Record<string, string[]> = {}
  for (const dance of task.dances) full[dance] = task.recallNumber === null ? shuffle(ids) : shuffle(ids).slice(0, task.recallNumber)

  const half = (picks: Record<string, string[]>) => Object.fromEntries(Object.entries(picks).map(([d, v]) => [d, v.slice(0, Math.ceil(v.length / 2))]))
  const none = i === submitCount + 1
  const picks = none ? {} : i === submitCount ? half(full) : full

  const socket = io(url, { extraHeaders: { cookie }, transports: ['websocket'] })
  socket.on('connect', () => {
    socket.emit('picks', { roundId: task.round.id, picks })
    socket.emit('heartbeat', { holding: null })
  })
  const beat = setInterval(() => socket.emit('heartbeat', { holding: null }), 5000)
  live.push(() => (clearInterval(beat), socket.close()))

  if (i < submitCount) {
    const submissions: MarkSubmission[] = task.dances.map((dance) => ({ dance, competitorIds: full[dance]! }))
    post('/api/call/submitAdjudicatorMarks', { args: [task.round.id, submissions] }, cookie).then(
      () => console.log(`${letter}: sent`),
      (error: Error) => console.log(`${letter}: could not send (${error.message})`),
    )
  } else console.log(`${letter}: ${none ? 'nothing picked' : i === submitCount ? 'half picked' : 'all picked, not sent'}`)
})

console.log(`${phones.length} adjudicators playing in ${phones[0]!.state.task.event.id}. Ctrl+C to stop.`)
process.on('SIGINT', () => (live.forEach((stop) => stop()), process.exit(0)))
