import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import type { Ctx } from '../core/context.ts'
import type { Db } from '../db/client.ts'
import * as t from '../db/schema.ts'
import { freezeRound } from './shared.ts'

// A posted result keeps the officials it was approved with, so later account changes leave it alone

const staff = (db: Db) => db.select().from(t.staffUsers).orderBy(asc(t.staffUsers.name)).all()
type Staff = ReturnType<typeof staff>[number]

const keep = (u: Staff | undefined): t.KeptSigner | null => (u ? { id: u.id, name: u.name, signature: u.signature ?? null } : null)

// The scrutineer who sent the final, else one who sent an earlier round, else the only Scrutineer account there is
export function scrutineerOf(db: Db, rounds: Array<{ recallNumber: number | null; approvalRequestedBy: string | null }>): Staff | undefined {
  const scrutineers = staff(db).filter((u) => u.role === 'scrutineer')
  const senders = [...rounds].sort((a, b) => Number(b.recallNumber === null) - Number(a.recallNumber === null)).map((r) => r.approvalRequestedBy)
  for (const id of senders) {
    const sender = scrutineers.find((u) => u.id === id)
    if (sender) return sender
  }
  const active = scrutineers.filter((u) => !u.disabled)
  return active.length === 1 ? active[0] : undefined
}

// Who confirmed the final's tie, else who approved, else the first active chairperson with a signature saved
function chairpersonOf(db: Db, roundId: string, approverId?: string): Staff | undefined {
  const accounts = staff(db)
  const confirmedBy = db.select().from(t.finalTieDecisions).where(eq(t.finalTieDecisions.roundId, roundId)).get()?.confirmedBy
  const chair = (id: string | null | undefined) => accounts.find((u) => u.id === id && u.role === 'chairperson')
  const active = accounts.filter((u) => u.role === 'chairperson' && !u.disabled)
  return chair(confirmedBy) ?? chair(approverId) ?? active.find((u) => u.signature) ?? active[0]
}

// The name picked on the competition wins, with the signature of the account that has it
export function pickedSigner(db: Db, name: string, role: 'scrutineer' | 'chairperson', before?: t.KeptSigner | null): t.KeptSigner {
  const account = staff(db).find((u) => u.role === role && u.name === name)
  return keep(account) ?? (before?.name === name ? before : { id: '', name, signature: null })
}

export function picksOf(db: Db, eventId: string) {
  return db
    .select({ scrutineer: t.competitions.scrutineer, chairperson: t.competitions.chiefOfAdjudicator })
    .from(t.events)
    .innerJoin(t.competitions, eq(t.competitions.id, t.events.competitionId))
    .where(eq(t.events.id, eventId))
    .get()
}

export function keepOfficials(db: Db, roundId: string, approverId?: string): void {
  const round = db.select().from(t.rounds).where(eq(t.rounds.id, roundId)).get()
  if (!round) return
  const others = db.select().from(t.rounds).where(eq(t.rounds.eventId, round.eventId)).all().filter((r) => r.id !== roundId)
  const picks = picksOf(db, round.eventId)
  const officials = {
    scrutineer: picks?.scrutineer ? pickedSigner(db, picks.scrutineer, 'scrutineer', round.officials?.scrutineer) : keep(scrutineerOf(db, [round]) ?? scrutineerOf(db, others)),
    chairperson: picks?.chairperson ? pickedSigner(db, picks.chairperson, 'chairperson', round.officials?.chairperson) : keep(chairpersonOf(db, roundId, approverId)),
  }
  db.update(t.rounds).set({ officials }).where(eq(t.rounds.id, roundId)).run()
}

// After the picks on a competition change, its approved rounds take the new ones
export function keepCompetitionOfficials(db: Db, competitionId: string): void {
  const rounds = db
    .select({ id: t.rounds.id })
    .from(t.rounds)
    .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
    .where(and(eq(t.events.competitionId, competitionId), inArray(t.rounds.status, ['approved', 'published'])))
    .all()
  for (const r of rounds) keepOfficials(db, r.id)
}

// Rounds approved before this was kept, or brought in from elsewhere, take what they show now
export function keepMissingOfficials(db: Db): void {
  const decided = inArray(t.rounds.status, ['approved', 'published'])
  for (const r of db.select().from(t.rounds).where(and(decided, isNull(t.rounds.officials))).all()) keepOfficials(db, r.id)
  for (const r of db.select().from(t.rounds).where(decided).all()) {
    if (!db.select().from(t.roundAdjudicators).where(eq(t.roundAdjudicators.roundId, r.id)).get()) freezeRound({ db } as Ctx, r)
  }
}
