import type { SheetSignatures, SheetSigner } from '@bis/shared'
import { and, asc, eq } from 'drizzle-orm'
import { record } from '../core/audit.ts'
import { actor, fail, found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import { pickedSigner, picksOf } from './officials.ts'
import { MAX_SIGNATURE, PNG_PREFIX } from './shared.ts'

const mine = (ctx: Ctx) => found(ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.id, actor(ctx).id)).get(), 'Account')

const signer = (row: Pick<typeof t.staffUsers.$inferSelect, 'name' | 'signature'> | undefined): SheetSigner | null =>
  row ? { name: row.name, signature: row.signature ?? null } : null

// A staff member keeps one signature on their account. It is printed on the final results and the certificates of the
// events they approved or confirmed, so nobody has to draw it again for every sheet.
export const signatures = {
  getMySignature(ctx: Ctx): string | null {
    return mine(ctx).signature ?? null
  },

  saveMyStaffSignature(ctx: Ctx, signature: string | null): string | null {
    const row = mine(ctx)
    if (signature !== null && (typeof signature !== 'string' || !signature.startsWith(PNG_PREFIX) || signature.length > MAX_SIGNATURE)) {
      return fail('Send the signature as a PNG picture under 150 KB.')
    }
    ctx.db.update(t.staffUsers).set({ signature }).where(eq(t.staffUsers.id, row.id)).run()
    record(ctx.db, row.id, signature ? 'Saved their signature' : 'Removed their signature', row.name)
    return signature
  },

  // The names picked on the competition sign. An approved final keeps them; with none picked: the approver if a scrutineer,
  // and the chairperson who confirmed the final or else has a signature saved (first by name)
  getSheetSignatures(ctx: Ctx, eventId: string): SheetSignatures {
    found(ctx.db.select().from(t.events).where(eq(t.events.id, String(eventId))).get(), 'Event')
    const picks = picksOf(ctx.db, String(eventId))
    const picked = (name: string, role: 'scrutineer' | 'chairperson'): SheetSigner => ({ name, signature: pickedSigner(ctx.db, name, role).signature })
    const approvedBy = ctx.db.select({ by: t.results.approvedBy }).from(t.results).where(eq(t.results.eventId, eventId)).get()?.by
    const approver = approvedBy ? ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.id, approvedBy)).get() : undefined
    const finalRound = ctx.db.select().from(t.rounds).where(and(eq(t.rounds.eventId, eventId), eq(t.rounds.type, 'final'))).get()
    if (finalRound?.officials && (finalRound.status === 'approved' || finalRound.status === 'published')) {
      // A signature drawn after the approval still appears, from the same account
      const kept = (s: t.KeptSigner | null): SheetSigner => ({
        name: s?.name ?? '',
        signature: s?.signature ?? (s ? (ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.id, s.id)).get()?.signature ?? null) : null),
      })
      // A round kept under another name than the pick follows the pick
      const signs = (s: t.KeptSigner | null, pick: string | undefined, role: 'scrutineer' | 'chairperson') => (pick && s?.name !== pick ? picked(pick, role) : kept(s))
      return {
        scrutineer: signs(finalRound.officials.scrutineer, picks?.scrutineer, 'scrutineer'),
        chairperson: signs(finalRound.officials.chairperson, picks?.chairperson, 'chairperson'),
      }
    }
    const decision = finalRound ? ctx.db.select().from(t.finalTieDecisions).where(eq(t.finalTieDecisions.roundId, finalRound.id)).get() : undefined
    const confirmer = decision?.confirmedBy ? ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.id, decision.confirmedBy)).get() : undefined
    const chairs = ctx.db.select().from(t.staffUsers).where(and(eq(t.staffUsers.role, 'chairperson'), eq(t.staffUsers.disabled, false))).orderBy(asc(t.staffUsers.name)).all()
    const chair = confirmer?.role === 'chairperson' ? confirmer : (chairs.find((c) => c.signature) ?? chairs[0])
    return {
      scrutineer: picks?.scrutineer ? picked(picks.scrutineer, 'scrutineer') : signer(approver?.role === 'scrutineer' ? approver : undefined),
      chairperson: picks?.chairperson ? picked(picks.chairperson, 'chairperson') : signer(chair),
    }
  },
}
