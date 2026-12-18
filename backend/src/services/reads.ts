import { Role, RoundType, listedInBicolAthletes, type AdjudicatorAssignment, type CompetitorHistoryLine, type MedalAward, type PaymentStatus, type RankingFilter } from '@bis/shared'
import { and, asc, desc, eq, inArray, isNull, lte, ne, notInArray, sql } from 'drizzle-orm'
import { found, type Ctx } from '../core/context.ts'
import * as t from '../db/schema.ts'
import {
  heatsOfRound,
  hiddenEventIds,
  isStaff,
  heldEventIds,
  paymentDetail,
  catalogOf,
  pointsRows,
  toTeam,
  toCompetition,
  toCompetitor,
  toEntry,
  toEvent,
  toMark,
  toPanel,
  toPin,
  toRankingPoint,
  toResult,
  toRound,
  toStaff,
  registrationsOf,
  teamNamesIn,
  byLetter,
} from './shared.ts'

export const reads = {
  getCompetitions: (ctx: Ctx) =>
    ctx.db.select().from(t.competitions).orderBy(desc(t.competitions.date)).all().map(toCompetition),

  getCompetition: (ctx: Ctx, id: string) =>
    toCompetition(found(ctx.db.select().from(t.competitions).where(eq(t.competitions.id, id)).get(), 'Competition')),

  // Events whose rounds have begun: nobody can be entered in them any more
  getStartedEventIds: (ctx: Ctx, competitionId: string): string[] => [
    ...new Set(
      ctx.db
        .select({ eventId: t.rounds.eventId })
        .from(t.rounds)
        .innerJoin(t.events, eq(t.events.id, t.rounds.eventId))
        .where(and(eq(t.events.competitionId, String(competitionId)), ne(t.rounds.status, 'pending')))
        .all()
        .map((r) => r.eventId),
    ),
  ],
  getEvents: (ctx: Ctx, competitionId?: string) =>
    ctx.db
      .select()
      .from(t.events)
      .where(competitionId ? eq(t.events.competitionId, competitionId) : undefined)
      .orderBy(asc(t.events.competitionId), asc(t.events.number))
      .all()
      .map(toEvent),

  getEvent: (ctx: Ctx, id: string) =>
    toEvent(found(ctx.db.select().from(t.events).where(eq(t.events.id, id)).get(), 'Event')),

  getEntries: (ctx: Ctx, eventId: string) =>
    ctx.db.select().from(t.entries).where(eq(t.entries.eventId, eventId)).all().map(toEntry),

  // Everyone but admin and secretariat gets names, back number and team only; birth dates and contact details stay private
  // With a competition, back numbers and teams are the ones of that competition
  getCompetitors: (ctx: Ctx, competitionId?: string) => {
    const registered = competitionId ? registrationsOf(ctx, competitionId) : null
    const teams = new Map(ctx.db.select().from(t.teams).all().map((c) => [c.id, c.name]))
    const sees = ctx.user?.role === Role.Admin || ctx.user?.role === Role.Secretariat
    return ctx.db
      .select()
      .from(t.competitors)
      .orderBy(asc(t.competitors.id))
      .all()
      .map((c) => toCompetitor(sees ? c : { ...c, details: null }, registered?.get(c.id), teams.get(c.teamId)))
  },

  getTeams: (ctx: Ctx) => ctx.db.select().from(t.teams).where(isNull(t.teams.retiredAt)).orderBy(desc(sql`rowid`)).all().map(toTeam),

  getAdjudicators: (ctx: Ctx) =>
    ctx.db
      .select({ a: t.adjudicators, added: sql<number>`rowid` })
      .from(t.adjudicators)
      .orderBy(...byLetter(t.adjudicators.letter))
      .all()
      .map(({ a, added }) => ({ id: a.id, name: a.name, letter: a.letter, photo: a.photo ?? null, counted: a.counted, added, retired: a.retiredAt !== null })),

  getAdjudicatorPins: (ctx: Ctx, competitionId: string) =>
    ctx.db.select().from(t.adjudicatorPins).where(eq(t.adjudicatorPins.competitionId, competitionId)).all().map(toPin),

  getPanel: (ctx: Ctx, eventId: string) =>
    toPanel(ctx, found(ctx.db.select().from(t.panels).where(eq(t.panels.eventId, eventId)).get(), 'Panel')),

  getPanels: (ctx: Ctx, competitionId: string) => {
    const events = ctx.db.select({ id: t.events.id }).from(t.events).where(eq(t.events.competitionId, competitionId)).all()
    if (events.length === 0) return []
    return ctx.db
      .select()
      .from(t.panels)
      .where(inArray(t.panels.eventId, events.map((e) => e.id)))
      .all()
      .map((p) => toPanel(ctx, p))
  },

  // Every event this adjudicator was on the panel of, newest competition first, with the rounds they marked
  getAdjudicatorAssignments: (ctx: Ctx, adjudicatorId: string): AdjudicatorAssignment[] => {
    found(ctx.db.select().from(t.adjudicators).where(eq(t.adjudicators.id, adjudicatorId)).get(), 'Adjudicator')
    const marked = new Map<string, number>()
    const rows = ctx.db
      .select({ round: t.rounds, submission: t.submissions })
      .from(t.submissions)
      .innerJoin(t.rounds, eq(t.rounds.id, t.submissions.roundId))
      .where(eq(t.submissions.adjudicatorId, adjudicatorId))
      .all()
    for (const { round } of rows) marked.set(round.eventId, (marked.get(round.eventId) ?? 0) + 1)
    return ctx.db
      .select({ event: t.events, competition: t.competitions })
      .from(t.panelMembers)
      .innerJoin(t.panels, eq(t.panels.id, t.panelMembers.panelId))
      .innerJoin(t.events, eq(t.events.id, t.panels.eventId))
      .innerJoin(t.competitions, eq(t.competitions.id, t.events.competitionId))
      .where(eq(t.panelMembers.adjudicatorId, adjudicatorId))
      .all()
      .map(({ event, competition }) => ({
        competitionId: competition.id,
        competitionName: competition.name,
        competitionDate: competition.date,
        eventId: event.id,
        eventNumber: event.number,
        dances: event.dances,
        ageGroup: event.ageGroup,
        class: event.class,
        discipline: event.discipline,
        roundsMarked: marked.get(event.id) ?? 0,
      }))
      .sort((a, b) => b.competitionDate.localeCompare(a.competitionDate) || a.eventNumber - b.eventNumber)
  },

  getRounds: (ctx: Ctx, eventId: string) =>
    ctx.db.select().from(t.rounds).where(eq(t.rounds.eventId, eventId)).orderBy(asc(t.rounds.position)).all().map(toRound),

  getRound: (ctx: Ctx, id: string) =>
    toRound(found(ctx.db.select().from(t.rounds).where(eq(t.rounds.id, id)).get(), 'Round')),

  getHeats: (ctx: Ctx, roundId: string) => heatsOfRound(ctx, roundId),

  getMarks: (ctx: Ctx, roundId: string) =>
    ctx.db.select().from(t.marks).where(eq(t.marks.roundId, roundId)).orderBy(asc(t.marks.submittedAt)).all().map(toMark),

  // Guests see an event's results once its final is published
  getResults: (ctx: Ctx, eventId: string) =>
    hiddenEventIds(ctx).has(eventId)
      ? []
      : ctx.db.select().from(t.results).where(eq(t.results.eventId, eventId)).orderBy(asc(t.results.place)).all().map(toResult),

  // Top three of every approved final, for the medal tally. A shared place gives each its medal
  getMedalAwards(ctx: Ctx, competitionId: string): MedalAward[] {
    const teamName = teamNamesIn(ctx, competitionId)
    return ctx.db
      .select()
      .from(t.results)
      .innerJoin(t.events, eq(t.events.id, t.results.eventId))
      .innerJoin(t.competitors, eq(t.competitors.id, t.results.competitorId))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.results.stage, RoundType.Final), lte(t.results.place, 3)))
      .orderBy(asc(t.events.number), asc(t.results.place))
      .all()
      .map(({ results, events, competitors }) => ({
        eventId: events.id,
        eventNumber: events.number,
        ageGroup: events.ageGroup,
        class: events.class,
        discipline: events.discipline,
        dances: events.dances,
        place: results.place,
        competitorId: competitors.id,
        names: competitors.names,
        teamName: teamName(competitors),
      }))
  },

  getPayments: (ctx: Ctx, status?: PaymentStatus) =>
    ctx.db
      .select()
      .from(t.payments)
      .where(status ? eq(t.payments.status, status) : undefined)
      .all()
      .map((p) => paymentDetailToPayment(ctx, p)),

  getPaymentDetails: (ctx: Ctx) => ctx.db.select().from(t.payments).orderBy(desc(sql`rowid`)).all().map((p) => paymentDetail(ctx, p)),

  getPointsTable: (ctx: Ctx) => pointsRows(ctx),

  getCatalog: (ctx: Ctx) => catalogOf(ctx),

  // Points earned in an older version of an age group count under its current version. A deleted group has none,
  // so its versions count under one of them.
  getRankingPoints: (ctx: Ctx, filter: RankingFilter = {}) => {
    const groups = catalogOf(ctx).ageGroups
    // Live versions come last, so they win
    const current = new Map([...groups].sort((a, b) => Number(!!b.retired) - Number(!!a.retired)).map((g) => [g.family ?? g.id, g.id]))
    const familyOf = new Map(groups.map((g) => [g.id, g.family ?? g.id]))
    const wanted = filter.ageGroup ? groups.filter((g) => (g.family ?? g.id) === familyOf.get(filter.ageGroup!)).map((g) => g.id) : null
    const hidden = hiddenEventIds(ctx)
    return ctx.db
      .select()
      .from(t.rankingPoints)
      .where(
        and(
          wanted ? inArray(t.rankingPoints.ageGroup, wanted.length > 0 ? wanted : [filter.ageGroup!]) : undefined,
          filter.class ? eq(t.rankingPoints.class, filter.class) : undefined,
          filter.discipline ? eq(t.rankingPoints.discipline, filter.discipline) : undefined,
        ),
      )
      .all()
      .filter((p) => !hidden.has(p.eventId))
      .map(toRankingPoint)
      .map((p) => ({ ...p, ageGroup: current.get(familyOf.get(p.ageGroup) ?? p.ageGroup) ?? p.ageGroup }))
  },

  // The competitors the public Bicol Athletes list shows; gender stays on the server
  getBicolAthleteIds: (ctx: Ctx): string[] => {
    const familyOf = new Map(catalogOf(ctx).ageGroups.map((g) => [g.id, g.family ?? g.id]))
    const people = new Map(ctx.db.select().from(t.competitors).all().map((c) => [c.id, c]))
    const listed = new Set<string>()
    const hidden = hiddenEventIds(ctx)
    for (const p of ctx.db.select({ competitorId: t.rankingPoints.competitorId, ageGroup: t.rankingPoints.ageGroup, eventId: t.rankingPoints.eventId }).from(t.rankingPoints).all()) {
      if (hidden.has(p.eventId)) continue
      const person = people.get(p.competitorId)
      if (!person || listed.has(p.competitorId)) continue
      if (listedInBicolAthletes(familyOf.get(p.ageGroup) ?? p.ageGroup, person.names.length === 1, person.details?.dancers[0]?.gender)) listed.add(p.competitorId)
    }
    return [...listed]
  },

  getCompetitorHistory: (ctx: Ctx, competitorId: string): CompetitorHistoryLine[] => {
    const hidden = hiddenEventIds(ctx)
    const rows = ctx.db
      .select({ result: t.results, event: t.events, competition: t.competitions })
      .from(t.results)
      .innerJoin(t.events, eq(t.events.id, t.results.eventId))
      .innerJoin(t.competitions, eq(t.competitions.id, t.events.competitionId))
      .where(eq(t.results.competitorId, competitorId))
      .all()
      .filter((r) => !hidden.has(r.event.id))
    const points = new Map(
      ctx.db
        .select()
        .from(t.rankingPoints)
        .where(eq(t.rankingPoints.competitorId, competitorId))
        .all()
        .map((p) => [p.eventId, p.points]),
    )
    return rows
      .map(({ result, event, competition }) => ({
        resultId: result.id,
        eventId: event.id,
        competitorId,
        competitionId: competition.id,
        competitionName: competition.name,
        competitionDate: competition.date,
        eventNumber: event.number,
        dances: event.dances,
        ageGroup: event.ageGroup,
        class: event.class,
        discipline: event.discipline,
        place: result.place,
        placeFrom: result.placeFrom,
        placeTo: result.placeTo,
        points: points.get(event.id) ?? 0,
        usesPoints: event.usesPoints,
      }))
      .sort((a, b) => b.competitionDate.localeCompare(a.competitionDate) || a.eventNumber - b.eventNumber)
  },

  getStaffUsers: (ctx: Ctx) => ctx.db.select().from(t.staffUsers).where(eq(t.staffUsers.hidden, false)).orderBy(desc(sql`rowid`)).all().map(toStaff),

  // The latest 500 entries, or the latest 500 of one account, so a quiet account's activity is never pushed out by others
  getAuditLog: (ctx: Ctx, actorId?: string) =>
    ctx.db
      .select({ id: t.auditLog.id, actorId: t.auditLog.actorId, action: t.auditLog.action, target: t.auditLog.target, at: t.auditLog.at })
      .from(t.auditLog)
      .where(and(typeof actorId === 'string' && actorId ? eq(t.auditLog.actorId, actorId) : undefined, notInArray(t.auditLog.actorId, ctx.db.select({ id: t.staffUsers.id }).from(t.staffUsers).where(eq(t.staffUsers.hidden, true)))))
      .orderBy(desc(t.auditLog.at))
      .limit(500)
      .all()
      .map((a) => ({ id: a.id, actorId: a.actorId, action: a.action, target: a.target, at: a.at })),

  // Events that already have results, so the public site only links to what can be shown
  getResultEventIds: (ctx: Ctx, competitionId: string) => {
    const hidden = hiddenEventIds(ctx)
    const placed = ctx.db
      .selectDistinct({ id: t.events.id })
      .from(t.events)
      .innerJoin(t.results, eq(t.results.eventId, t.events.id))
      .where(eq(t.events.competitionId, competitionId))
      .all()
      .map((r) => r.id)
      .filter((id) => !hidden.has(id))
    // An earlier round published on its own also has something to show
    const held = isStaff(ctx) ? new Set<string>() : heldEventIds(ctx)
    const rounds = ctx.db
      .selectDistinct({ id: t.events.id })
      .from(t.events)
      .innerJoin(t.rounds, eq(t.rounds.eventId, t.events.id))
      .where(and(eq(t.events.competitionId, competitionId), eq(t.rounds.status, 'published')))
      .all()
      .map((r) => r.id)
      .filter((id) => !held.has(id))
    return [...new Set([...placed, ...rounds])]
  },
}

// getPayments returns plain payments, without the lines
function paymentDetailToPayment(ctx: Ctx, row: typeof t.payments.$inferSelect) {
  const { teamName: _teamName, lines: _lines, ...payment } = paymentDetail(ctx, row)
  return payment
}
