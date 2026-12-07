import { eq, inArray } from 'drizzle-orm'
import type { Db } from './client.ts'
import * as t from './schema.ts'

const OLD = { entry_approved: 'Your entry was approved', entry_rejected: 'Your entry was not approved' } as const

// Notifications about an entry request sent before they named it: each gets the wording and link of a new one. The request
// is the one decided for the same account at the moment the notification was made. Only old wording is touched, so this
// runs once.
export function upgradeEntryNotes(db: Db) {
  const notes = [
    ...db.select().from(t.memberNotifications).where(inArray(t.memberNotifications.title, Object.values(OLD))).all().map((n) => ({ ...n, owner: n.memberId, table: t.memberNotifications })),
    ...db.select().from(t.notifications).where(inArray(t.notifications.title, Object.values(OLD))).all().map((n) => ({ ...n, owner: n.athleteId, table: t.notifications })),
  ].filter((n) => n.kind === 'entry_approved' || n.kind === 'entry_rejected')
  if (notes.length === 0) return

  const competitions = new Map(db.select({ id: t.competitions.id, name: t.competitions.name }).from(t.competitions).all().map((c) => [c.id, c.name]))
  for (const note of notes) {
    const approved = note.kind === 'entry_approved'
    const at = Date.parse(note.createdAt)
    const request = db
      .select()
      .from(t.entryRequests)
      .where(eq(t.entryRequests.requesterId, note.owner))
      .all()
      .filter((r) => r.status === (approved ? 'approved' : 'rejected') && r.decidedAt && Math.abs(Date.parse(r.decidedAt) - at) < 60_000)
      .sort((a, b) => Math.abs(Date.parse(a.decidedAt!) - at) - Math.abs(Date.parse(b.decidedAt!) - at))[0]
    const title = approved ? 'Entry approved' : 'Entry not approved'
    if (!request) {
      db.update(note.table).set({ title }).where(eq(note.table.id, note.id)).run()
      continue
    }
    const names = db.select({ names: t.competitors.names }).from(t.competitors).where(eq(t.competitors.id, request.competitorId)).get()?.names ?? []
    const numbers = request.eventIds.length === 0 ? [] : db.select({ number: t.events.number }).from(t.events).where(inArray(t.events.id, request.eventIds)).all().map((e) => e.number).sort((a, b) => a - b)
    const about = `${names.join(' & ')} · ${competitions.get(request.competitionId) ?? ''} · ${numbers.map((n) => `E${n}`).join(', ')}`
    const count = `${request.eventIds.length} ${request.eventIds.length === 1 ? 'event' : 'events'}`
    const paid = /payment was received/i.test(note.detail) && request.total > 0 ? ` Payment of ₱${request.total.toLocaleString('en-PH')} received.` : ''
    const detail = approved ? `${about}. Entered in ${count}.${paid}` : `${about}. Reason: ${request.rejectedReason ?? note.detail}`
    const link = `${request.requesterRole === 'team' ? '/team' : '/athlete'}/requests?request=${request.id}`
    db.update(note.table).set({ title, detail, link }).where(eq(note.table.id, note.id)).run()
  }
}
