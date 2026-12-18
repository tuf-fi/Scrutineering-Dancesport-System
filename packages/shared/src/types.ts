import type {
  AgeGroup,
  Class,
  Dance,
  Discipline,
  EventKind,
  PayMethod,
  PaymentStatus,
  ProgramKind,
  ProgramStatus,
  Role,
  RoundStatus,
  RoundType,
  SubmissionStatus,
} from './enums.ts'

export type Id = string
// ISO 8601 string
export type Timestamp = string

export interface Competition {
  id: Id
  name: string
  date: string
  venue: string
  organizer: string
  // Who runs the scoring and results, printed as the Executor on result sheets; empty means the organizer
  executor?: string
  // Printed on the event reports: names picked from the Scrutineer and Chairperson of Adjudicators accounts, kept as text so they stay if an account is deleted
  scrutineer?: string
  chiefOfAdjudicator?: string
  compere?: string
  discJockey?: string
  // YYYY-MM-DD; after these the secretariat is warned that an entry is late or unpaid
  entryDeadline?: string | null
  feeDeadline?: string | null
  // The photo on its card on the home page: a JPEG, PNG or WebP picture as a data URL
  image?: string | null
  // Whether entering costs money. Off: no entry fee or membership is asked, and no payment or screenshot is needed
  paymentRequired: boolean
  // Finals are published as usual but their results stay private until they are revealed at the awarding
  holdResults?: boolean
  // When the results were revealed; null while they are still held
  resultsRevealedAt?: string | null
}

// Where a competition stands on holding its results until the awarding
export interface ResultsRelease {
  hold: boolean
  revealedAt: string | null
  // Events whose final is published and waiting to be revealed
  waiting: number
  // Events with a final in the competition
  total: number
}

// A competition that can be run on a venue laptop with no internet, and whether a laptop has it now
export interface OfflineDayCompetition {
  id: Id
  name: string
  date: string
  // When it was handed to a venue laptop; null while it is run online
  heldAt: Timestamp | null
}

export interface OfflineDayInfo {
  // True when this server is the venue laptop rather than the online server
  venue: boolean
  competitions: OfflineDayCompetition[]
}

// What loading a day file changed, or would change: rows by table
export interface OfflineDayCounts {
  replaced: Record<string, number>
  added: Record<string, number>
}

export interface Event {
  id: Id
  competitionId: Id
  // Event number, e.g. 47 for E47
  number: number
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  dances: Dance[]
  isSolo: boolean
  // Two dancers like a couple, but entered as a duo; isSolo is false
  isDuo?: boolean
  // A missing kind is a standard event
  kind?: EventKind
  // The province a closed event is open to
  province?: string
  // What the adjudicators may use in this event, shown under their numbers; empty uses the standard text for the age group
  syllabus?: string
  // Whether its results count towards the rankings; a missing value counts as on
  usesPoints?: boolean
  // The competition fee that prices it; an event without one cannot be entered when payment is required
  feeId?: Id | null
}

export interface Team {
  id: Id
  name: string
  contactName: string
  contactEmail: string
  contactPhone: string
}

// A record or team already on file with the name typed on a sign-up form; names and team only
export interface SimilarAccount {
  id: Id
  name: string
  teamName: string | null
}

// The heats of a round as back numbers, for the public live board; a final is one group
export interface RoundHeats {
  eventId: Id
  roundType: RoundType
  heats: number[][]
}

export interface Competitor {
  id: Id
  // A couple has two names; a solo dancer has one
  names: string[]
  // The back number in the competition asked for; null when none was asked for or none is given yet
  backNumber: number | null
  // The team danced for in that competition, otherwise the current one
  teamId: Id
  teamName?: string
  // Removed after dancing: kept so past results show who danced; on no new entry
  retired?: boolean
  details?: CompetitorDetails
}

// What the entry form asks for about each dancer
export type Gender = 'female' | 'male'

export interface DancerDetails {
  // YYYY-MM-DD
  birthDate: string
  // Only the Bicol Athletes list uses it (solo junior female); empty when not asked
  gender?: Gender | ''
  address: string
  email: string
  phone: string
}

// The rest of the entry form: where the team is from, its coach, and the membership
export interface CompetitorDetails {
  province: string
  coachId: Id | null
  // One entry per name; a dancer without details has empty fields
  dancers: DancerDetails[]
  // The year the athletes' membership was last paid for; it lasts until December
  memberYear: number | null
  memberMonth?: number | null
}

export interface Coach {
  id: Id
  name: string
  email: string
  phone: string
  // The years the coach's membership and Coaches Summit were last paid for
  memberYear: number | null
  summitYear: number | null
  // The month the membership was paid for (1 to 12), and what the Summit payment covers: a quarter or a competition name
  memberMonth?: number | null
  summitPeriod?: string | null
  // Given once, the first time the membership fee is paid: C-00001
  membershipId?: string | null
  // The dates the coach attended a Coaches Summit, newest first
  summits?: string[]
}

export type CoachInput = Omit<Coach, 'id' | 'membershipId'>

// One price a competition charges for its events; the admin adds, edits and removes them
export interface FeeItem {
  id: Id
  competitionId: Id
  name: string
  amount: number
  // What a dancer or couple pays for each entry after their first; null charges every entry in full
  extra: number | null
  // The price of a late entry at the venue; null charges it like any other entry
  late: number | null
}

// eventIds are the events this fee prices
export type FeeItemInput = Omit<FeeItem, 'id' | 'competitionId'> & { eventIds: Id[] }

// The yearly fees that no event carries; 0 charges nothing
export interface MembershipFees {
  athlete: number
  coach: number
  summit: number
}

export interface FeeLine {
  // The event an entry line is for; membership lines have none
  eventId?: Id
  label: string
  amount: number
}

export interface RegistrationQuote {
  lines: FeeLine[]
  total: number
  // The coach, when they have not paid this year; the secretariat may add their fees to this payment
  coach?: { name: string; membershipDue: boolean; summitDue: boolean }
  // Things the secretariat should look at; they do not stop the entry
  warnings: string[]
}

export interface RegistrationInput {
  competitorId: Id
  eventIds: Id[]
  method: PayMethod
  // A GCash or Maya reference number, or a bank slip number
  reference?: string
  // Also collect what the dancer's coach has not paid this year
  coachFees?: { membership: boolean; summit: boolean }
}

export interface RegistrationResult extends RegistrationQuote {
  paymentId: Id
}

export interface Entry {
  id: Id
  eventId: Id
  competitorId: Id
  scratched: boolean
  paymentId: Id | null
  // Added at the venue after entries closed
  late?: boolean
}

export interface Payment {
  id: Id
  teamId: Id
  entryIds: Id[]
  amountDue: number
  amountPaid: number | null
  referenceNumber: string | null
  receiptUrl: string | null
  status: PaymentStatus
  rejectionReason: string | null
  checkedBy: Id | null
  checkedAt: Timestamp | null
}

// One entry a payment covers, ready to show in the admin's checking view
export interface PaymentLine {
  entryId: Id
  eventId: Id
  eventNumber: number
  dances: Dance[]
  competitorNames: string[]
  fee: number
}

export interface PaymentDetail extends Payment {
  teamName: string
  lines: PaymentLine[]
}

export interface Adjudicator {
  id: Id
  name: string
  // A to Z, then AA, AB and so on
  letter: string
  // A picture of the adjudicator; a new adjudicator always has one
  photo?: string | null
  // False when they mark for experience: their marks are never counted or shown in results. Missing means counted.
  counted?: boolean
  // Position in the order they were added, for sorting newest first; missing in sample data
  added?: number
  // Deleted after marking: kept so past results show who marked; on no new panel, and the letter can be given again
  retired?: boolean
}

export interface AdjudicatorPin {
  competitionId: Id
  adjudicatorId: Id
  pin: string
}

export interface Panel {
  id: Id
  eventId: Id
  adjudicatorIds: Id[]
}

// What setPanels did: the events it changed, and the ones it left alone because they have started
export interface PanelsResult {
  changed: Id[]
  skipped: Id[]
}

export interface Round {
  id: Id
  eventId: Id
  type: RoundType
  // Number of competitors each adjudicator must mark X; null for the final
  recallNumber: number | null
  status: RoundStatus
}

export interface Heat {
  id: Id
  roundId: Id
  number: number
  competitorIds: Id[]
}

interface MarkBase {
  id: Id
  roundId: Id
  adjudicatorId: Id
  competitorId: Id
  dance: Dance
  submittedAt: Timestamp
}

// Every round before the final uses X marks; the final uses placings
export type Mark =
  | (MarkBase & { kind: 'x' })
  | (MarkBase & { kind: 'placing'; placing: number })

// One adjudicator's progress in a round; pushed live to the scrutineer board
export interface AdjudicatorSubmission {
  roundId: Id
  adjudicatorId: Id
  status: SubmissionStatus
  submittedAt: Timestamp | null
  // Set when a phone that was marking has stopped sending heartbeats: when it was last heard from
  quietSince?: Timestamp | null
  // The phone has confirmed marks for this round saved on it that the server does not have yet
  holdingMarks?: boolean
  // False for an adjudicator marking for experience; their marks are not counted. Missing means counted.
  counted?: false
}

export interface Result {
  id: Id
  eventId: Id
  competitorId: Id
  // Shared places such as 13 for a 13th to 18th tie are stored as the lowest place number
  place: number
  // The whole shared range, e.g. 13 to 18; equal to place when not shared. Absent in sample data.
  placeFrom?: number
  placeTo?: number
  // 'final' for a placing in the final; the round a competitor was cut in otherwise. Absent in sample data.
  stage?: string
  approvedBy: Id
  approvedAt: Timestamp
}

// One result in a competitor's history, with the event and competition it came from
export interface CompetitorHistoryLine {
  resultId: Id
  eventId: Id
  competitorId: Id
  competitionId: Id
  competitionName: string
  competitionDate: string
  eventNumber: number
  dances: Dance[]
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  place: number
  // The whole shared range when a final ended in a tie, e.g. 3 to 4; equal to place when not shared
  placeFrom?: number
  placeTo?: number
  points: number
  // The event counts towards the standings
  usesPoints: boolean
}

export interface PointsRow {
  // 1 to 7 for placings, null for a row given to everyone cut in a round
  place: number | null
  // Which round that row is for; a row without one is the semi-final
  round?: 'semi_final' | 'quarter_final'
  label: string
  points: number
}

export interface RankingPoint {
  id: Id
  competitorId: Id
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  competitionId: Id
  points: number
}

// Who signs a final's results, with the signature they saved on their account (null when they have none yet)
export interface SheetSigner {
  name: string
  signature: string | null
}

export interface SheetSignatures {
  scrutineer: SheetSigner | null
  chairperson: SheetSigner | null
}

export interface StaffUser {
  id: Id
  name: string
  username: string
  role: Role
  // Whether two-step sign-in is on for this account
  twoStep?: boolean
  // A picture of the person; a new account always has one
  photo?: string | null
}

// Who is signed in on this device
export interface SessionUser {
  id: Id
  name: string
  role: Role
  // The developer account: opens every staff screen
  dev?: true
  // Adjudicators only: their letter on the panel
  letter?: string
  // Sign-up only: a confirmation link was emailed to the new account
  confirmEmail?: boolean
}

export interface AuditEntry {
  id: Id
  actorId: Id
  action: string
  target: string
  at: Timestamp
}

// One entry shown in the secretariat's event view
export interface EntryRow {
  entryId: Id
  competitorId: Id
  names: string[]
  backNumber: number | null
  teamName: string
  scratched: boolean
  late: boolean
  // null when no payment is linked (past competitions)
  paymentStatus: PaymentStatus | null
}

export interface CompetitorRow extends Competitor {
  teamName: string
  // Entries that are not scratched, across all competitions
  entryCount: number
  // Only when no competition is asked for: every number held, so a search by number still finds them
  allBackNumbers?: number[]
  // With a competition: set once they have danced in it with a number, so the number on their results stays as it is
  numberFrozen?: boolean
}

// A late entry with its event and what the team owes for it
export interface LateEntryRow extends EntryRow {
  eventId: Id
  eventNumber: number
  dances: Dance[]
  fee: number
  paymentId: Id
}

export interface ScheduleItem {
  eventId: Id
  // 1 is first on the floor
  position: number
  eventNumber: number
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  dances: Dance[]
  isSolo: boolean
  // Couples entered, and the rounds with how many each recalls
  entryCount: number
  rounds: Array<{ type: RoundType; status: RoundStatus; recall: number | null }>
  // The rounds the scrutineer's advancement table gives an event of this size
  suggested: Array<{ type: RoundType; recall: number | null }>
}

// One line of the running order: a round, a break or the awarding
export interface ProgramRow {
  slotId: Id
  // The place in the line-up, 1 is first; what moving and "after line" count
  sequence: number
  // The sequence number the program shows: lines danced together share one
  number: number
  // Danced together with the line above: same number, same start, same minutes
  together: boolean
  kind: ProgramKind
  // "HH:MM" on the 24 hour clock; null until the secretariat sets the start time
  startTime: string | null
  minutes: number
  // Names a break or the awarding
  label: string | null
  // The rest is set for round slots only
  eventId: Id | null
  eventNumber: number | null
  ageGroup: AgeGroup | null
  class: Class | null
  discipline: Discipline | null
  isSolo: boolean | null
  dances: Dance[]
  roundType: RoundType | null
  // How many each adjudicator marks X; null for a final
  recallNumber: number | null
  // Dancing in this round, as far as it is known
  entryCount: number
  // Couples in each heat, in heat order; empty until the scrutineer has set the heats (and for a final)
  heats: number[]
  // Letters of the adjudicators on the event's panel
  panel: string[]
  // Letters of the adjudicators who judge this round: its set, or the whole panel when none was chosen
  adjudicators: string[]
  // A set was chosen for this round
  customSet: boolean
  status: ProgramStatus
}

export interface Program {
  // "HH:MM"; null until set
  start: string | null
  rows: ProgramRow[]
  // false while the program is kept from the public
  posted: boolean
}

// A round that has no line in the program yet; "Add new events" would put it there
export interface ProgramAddition {
  eventId: Id
  eventNumber: number
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  isSolo: boolean
  dances: Dance[]
  roundType: RoundType
}

// The adjudicators chosen for one round; rounds without a row are judged by the whole panel
export interface RoundSetRow {
  eventId: Id
  roundType: RoundType
  adjudicatorIds: Id[]
}

export interface ProgramSlotInput {
  // On a group of lines danced together, sets the minutes of all of them
  minutes?: number
  label?: string
  // Dance this round together with the line above it, or apart from it
  together?: boolean
}

// Two-step sign-in for the signed-in staff member
export interface TotpStatus {
  enabled: boolean
  // Recovery codes not used yet
  recoveryLeft: number
}

// What an authenticator app needs to add the account: the secret to type, and the address a QR code carries
export interface TotpSetup {
  secret: string
  uri: string
}

// Whose sessions an admin can end
export type AccountKind = 'staff' | 'adjudicator' | 'athlete' | 'member'

// A coach's or a team's own account: a name and an email to sign in with, and the coach or team record it stands for
// A coach's request to change the name or birth date on file; the secretariat decides
export interface MemberChangeRequest {
  name?: string
  birthDate?: string
  requestedAt: string
  rejectedReason?: string
}

export interface MemberChangeRow {
  memberId: string
  role: 'coach' | 'team'
  name: string
  birthDate: string
  requestedName: string
  requestedBirthDate: string
  requestedAt: string
}

export interface MemberAccount {
  id: string
  role: 'coach' | 'team'
  name: string
  email: string
  phone: string
  birthDate: string
  province: string
  address: string
  photo: string | null
  // The handwritten signature as a PNG data URL; null until it is drawn at the first sign-in
  signature: string | null
  // Set once the secretariat approves the claim
  linked: { id: string; name: string } | null
  claim: { id: string; name: string; requestedAt: string } | null
  emailVerified?: boolean
  changeRequest: MemberChangeRequest | null
}

// What a coach or team can change about their own account
export interface MemberInput {
  name: string
  phone: string
  birthDate: string
  province: string
  address: string
}

export interface MemberRosterRow {
  competitorId: string
  names: string[]
  // Which events the dancer may enter; null when the entry form did not say
  ageGroup?: AgeGroup | null
  backNumber: number | null
  teamName: string
  entries: number
  // The events already entered, and those with an entry request waiting; the entry form greys these out
  enteredEventIds: Id[]
  waitingEventIds: Id[]
  // What decides which events fit them: each dancer's birth date and the province they enter from
  birthDates: string[]
  province: string
}

export interface MemberPaymentRow {
  id: string
  competitionName: string
  // The competition's date, YYYY-MM-DD
  date: string
  amountDue: number
  amountPaid: number | null
  status: PaymentStatus
  // Where the payment screenshot can be seen, when one was sent online
  receiptUrl: string | null
  // Whose entries it pays for and in which events, so each row says what it is for
  names: string[]
  eventNumbers: number[]
  eventIds: Id[]
  // When the secretariat confirmed it
  paidAt: string | null
}

// A membership payment for one of the team's athletes, as it appears in the athlete's history
export interface MemberMembershipPaymentRow extends MembershipEvent {
  athleteId: Id
  athleteName: string
}

// One person on a team's or coach's list: an athlete account, a name on an entry form, or both, matched by name
export interface MemberDancerRow {
  name: string
  // Their athlete account, or the secretariat's record when they have no account yet
  athleteId: Id | null
  // The solo or couple to open; null until the secretariat puts them on an entry form
  competitorId: Id | null
  // The events they are entered in, scratched ones left out, with the partner they dance it with (null for a solo)
  entries: { competitionId: Id; eventId: Id; backNumber: number | null; partner: string | null }[]
}

export type MemberRosterEvent = Pick<Event, 'id' | 'competitionId' | 'number' | 'ageGroup' | 'class' | 'discipline' | 'dances' | 'isSolo'>

// What a linked coach or team sees: their dancers, and for a team its payments, for a coach the membership years
export interface MemberRoster {
  dancers: MemberDancerRow[]
  // The competitions and events the dancers are entered in, newest competition first
  competitions: { id: Id; name: string; date: string }[]
  events: MemberRosterEvent[]
  payments: MemberPaymentRow[]
  // A team's membership payments for its athletes, newest first
  membershipPayments: MemberMembershipPaymentRow[]
  membership: { memberYear: number | null; summitYear: number | null; membershipId?: string | null; summits?: string[] } | null
}

// A coach, team or athlete account waiting to be linked to a record, as the secretariat sees it
export interface MemberClaimRow {
  memberId: string
  role: 'coach' | 'team' | 'athlete'
  name: string
  email: string
  targetId: string
  targetName: string
  requestedAt: string
}

// A membership payment the athlete reported, waiting for the secretariat to confirm it
export interface MembershipRequest {
  year: number
  // How it was paid, e.g. GCash
  method: string
  // The screenshot of the payment as a data URL. Older requests carry a reference number instead.
  receipt?: string
  reference?: string
  requestedAt: Timestamp
  // The team that paid for the athlete
  paidBy?: string
  // Set when the secretariat could not confirm it; the team can send it again
  rejectedReason?: string
}

// What a team sends when it pays the membership fee for some of its athletes
export interface TeamMembershipInput {
  athleteIds: Id[]
  method: string
  receipt: string
}

export interface TeamMembershipRow {
  id: Id
  name: string
  membershipId: string | null
  status: 'paid' | 'waiting' | 'rejected' | 'unpaid'
  reason: string | null
}

// The team's membership page: its athletes, the fee and where to pay
export interface TeamMembershipPage {
  year: number
  fee: number
  methods: PaymentMethod[]
  athletes: TeamMembershipRow[]
}

// The signed-in athlete's own page
// One step in an athlete's membership payments, newest last
export interface MembershipEvent {
  at: Timestamp
  kind: 'sent' | 'confirmed' | 'rejected'
  year: number
  method?: string
  reference?: string
  reason?: string
  // Where the payment screenshot can be seen, once the secretariat decided on it
  receiptUrl?: string
}

// A change of team or coach the athlete asked for; the secretariat approves or turns it down
export interface ProfileChangeRequest {
  teamId: Id | null
  coachId: Id | null
  // A new name or birth date they ask for
  name?: string
  birthDate?: string
  requestedAt: Timestamp
  rejectedReason?: string
}

export interface AthleteProfile {
  id: Id
  email: string
  name: string
  // YYYY-MM-DD, or empty until filled in
  birthDate: string
  phone: string
  address: string
  province: string
  teamId: Id | null
  coachId: Id | null
  // The year the membership was last paid for; it lasts until December
  memberYear: number | null
  // The month it was paid, when known
  memberMonth?: number | null
  // Given once, the first time the membership fee is paid: A-00001
  membershipId?: string | null
  request: MembershipRequest | null
  // A small picture as a data URL, or null for the initials
  photo: string | null
  // The handwritten signature as a PNG data URL; null until it is drawn at the first sign-in
  signature: string | null
  history: MembershipEvent[]
  changeRequest: ProfileChangeRequest | null
  // False until they open the link in the confirmation email
  emailVerified?: boolean
  // The record they asked to be linked to, until the secretariat decides
  claim?: { id: Id; name: string; requestedAt: Timestamp } | null
}

// An athlete the secretariat added before they made an account
export interface AthleteRecord {
  id: Id
  name: string
  birthDate: string
  phone: string
  address: string
  province: string
  teamId: Id | null
  coachId: Id | null
  memberYear: number | null
  memberMonth?: number | null
  membershipId?: string | null
}

export type AthleteRecordInput = Omit<AthleteRecord, 'id' | 'membershipId'>

// What a member's ID card carries. Like a WDSF card it identifies the person; the QR code's check page says whether the
// membership is active. No address, phone or email is printed.
export interface MemberCard {
  kind: 'athlete' | 'coach'
  // The athlete account, athlete record or coach record
  id: Id
  // A-00001 or C-00001
  membershipId: string
  name: string
  photo: string | null
  // The handwritten signature as a PNG data URL; null until it is drawn at the first sign-in
  signature: string | null
  // YYYY-MM-DD for an athlete; empty for a coach or when not known
  birthDate: string
  teamName: string
  province: string
  // An athlete's coach; empty for a coach
  coachName: string
  memberYear: number | null
  // A coach's latest Coaches Summit, YYYY-MM-DD
  lastSummit: string | null
  // Printed into the QR code: shows the check page the card is real, so it may show the photo
  checkCode: string
}

// The signed-in athlete's or coach's own card; null until a membership ID is given (and, for a coach, the account is linked)
export interface MyMemberCard {
  card: MemberCard | null
  year: number
}

// What the public check page shows for a membership ID, as WDSF's athlete list does: who it is and whether it is active
export interface MemberCheck {
  kind: 'athlete' | 'coach'
  membershipId: string
  name: string
  teamName: string
  memberYear: number | null
  // The current year, to tell active from expired
  year: number
  // Only when the code from the card's QR matches, so a face can be compared with the card in hand
  photo: string | null
  // Signed-in staff get the record's id, to open it
  recordId?: Id
  // The dancer's public page, with every result, ranking and standing; for an athlete who has entered
  competitorId?: Id
  // A coach's Coaches Summit dates, newest first. Same access as the photo.
  summits?: string[]
}

// A dancer of a competitor's entry who is a BOSS member, for the dancer's public page: who they are and whether active
export interface CompetitorMember {
  name: string
  membershipId: string
  memberYear: number | null
  year: number
}

export type AthleteInput = Pick<AthleteProfile, 'name' | 'birthDate' | 'phone' | 'address' | 'province' | 'teamId' | 'coachId'>

export interface AthletePage {
  profile: AthleteProfile
  // The year a membership paid now would cover, its price, and where to pay
  year: number
  fee: number
  methods: PaymentMethod[]
}

// One athlete in the secretariat's list
export interface AthleteRow {
  id: Id
  name: string
  birthDate: string
  email: string
  phone: string
  teamName: string
  coachName: string
  memberYear: number | null
  memberMonth?: number | null
  membershipId?: string | null
  request: MembershipRequest | null
  changeRequest: ProfileChangeRequest | null
  // What they asked for: a new name or birth date, and the team and coach in words
  requestedName: string
  requestedBirthDate: string
  requestedTeamName: string
  requestedCoachName: string
  // Every membership payment sent, confirmed or turned down, oldest first
  history: MembershipEvent[]
}

// Something the system tells an athlete: a payment decided on, a change approved or turned down
export interface AthleteNotification {
  id: Id
  kind: 'membership_confirmed' | 'membership_rejected' | 'change_approved' | 'change_rejected' | 'link_approved' | 'link_rejected' | 'entry_approved' | 'entry_rejected' | 'alert'
  title: string
  detail: string
  // Where in the athlete's account it leads
  link: string | null
  createdAt: Timestamp
  // Null until the athlete has seen it
  readAt: Timestamp | null
}

// An event an adjudicator was on the panel of, and how many of its rounds they marked
export interface AdjudicatorAssignment {
  competitionId: Id
  competitionName: string
  competitionDate: string
  eventId: Id
  eventNumber: number
  dances: Dance[]
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  roundsMarked: number
}

// An entry of the competitors that carry an athlete's name
export interface MyEntry {
  entryId: Id
  eventId: Id
  competitionId: Id
  competitionName: string
  competitionDate: string
  eventNumber: number
  dances: Dance[]
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  scratched: boolean
  // Who is entered: the athlete's name, with a partner if there is one
  names: string[]
  // The team payment that covers this entry; null when the entry needs none
  paymentId: Id | null
  paymentStatus: PaymentStatus | null
}

// What the database holds about the competitors that carry an athlete's name. Nothing is confirmed by hand.
export interface MyActivity {
  competitorIds: Id[]
  results: CompetitorHistoryLine[]
  entries: MyEntry[]
}

export interface AthleteSignUp {
  name: string
  email: string
  password: string
  // Every account has a picture: a JPEG, PNG or WebP as a data URL
  photo: string
}

export interface ImportResult {
  created: number
  // Rows that could not be imported, by line number in the file
  skipped: Array<{ line: number; reason: string }>
}

// One competitor an adjudicator may mark in a round
export interface MarkingCompetitor {
  id: Id
  backNumber: number | null
  // null when the round has no heats yet
  heat: number | null
}

// What an adjudicator marks in the round that is on the floor
export interface MarkingTask {
  round: Round
  event: Event
  // Marks an X for exactly this many competitors per dance; null in the final, which is placed instead
  recallNumber: number | null
  dances: Dance[]
  competitors: MarkingCompetitor[]
}

// A heat danced again. Each adjudicator who had marked it re-marks just that heat, with as many X per dance as before.
export interface Redance {
  id: Id
  roundId: Id
  seq: number
  heat: number
  // The couples danced again: the chosen ones, or the whole heat
  competitorIds: Id[]
  reason: string
  startedAt: Timestamp
  // Null while it waits for marks
  doneAt: Timestamp | null
  // The adjudicators who must re-mark, and the ones who have
  required: Id[]
  redone: Id[]
  // How many X per dance each of them must give the heat again (what they gave it before)
  counts: Record<Id, Partial<Record<Dance, number>>>
}

// What one adjudicator has to re-mark after a redance
export interface RedanceTask {
  seq: number
  heat: number
  competitorIds: Id[]
  counts: Partial<Record<Dance, number>>
}

export type AdjudicatorState =
  | { status: 'waiting' }
  | { status: 'marking'; task: MarkingTask; redance?: RedanceTask }
  | { status: 'submitted'; task: MarkingTask }

// One dance's marks: the competitors given an X, or in a final everyone in order from 1st place down
export interface MarkSubmission {
  dance: Dance
  competitorIds: Id[]
}

// An adjudicator's drawn signature on a round, as a PNG data URL, printed on the scores sheet
export interface RoundSignature {
  adjudicatorId: Id
  signature: string
}

export interface DemoRound {
  roundId: Id
  label: string
}

// A round in the scrutineer's dashboard, with its event
export interface RoundRow {
  roundId: Id
  eventId: Id
  eventNumber: number
  dances: Dance[]
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  type: RoundType
  recallNumber: number | null
  status: RoundStatus
  // On the floor now: several rounds of a competition can be, each with its own adjudicators
  onFloor: boolean
  heatCount: number
  entryCount: number
  // The round's line number in the program, null when it has no line yet
  sequence: number | null
  // The scrutineer has sent the round to the chairperson, who approves it
  approvalRequested?: boolean
}

export interface HeatAssignment {
  competitorId: Id
  heat: number
  didNotDance?: boolean
}

export interface RecallRow {
  competitorId: Id
  backNumber: number | null
  names: string[]
  xCount: number
  rank: number
  // tied: on the cutoff with the same X count as someone outside it, and not decided yet
  outcome: 'recalled' | 'tied' | 'out'
  // Staff only: removed from everything public by a confirmed incident
  didNotDance?: boolean
  // The chairperson took this couple out of the recall, or put them in, whatever the marks say
  override?: { action: 'add' | 'remove'; reason: string; byName: string | null }
}

// What one adjudicator has picked in a round: sent, or still on the phone. Only the scrutineer and the chairperson see it.
export interface LivePick {
  adjudicatorId: Id
  // submitted: the marks are in; marking: what the phone has picked so far; none: nothing picked yet
  state: 'submitted' | 'marking' | 'none'
  dances: Array<{ dance: Dance; numbers: Array<number | null> }>
}

// A number the chairperson excused from an event, for example one that cannot come
export interface Excuse {
  eventId: Id
  competitorId: Id
  backNumber: number | null
  names: string[]
  reason: string
  byName: string | null
  at: string
}

export interface TieDecision {
  // Recall everyone on the tie, or only those above it
  choice: 'more' | 'fewer'
  proposedBy: Id
  confirmedBy: Id | null
  // Who confirmed it, so screens need not read the staff list
  confirmedByName?: string | null
}

// A tie in a final that the Skating System leaves as a shared place
export interface FinalTieDecision {
  mode: 'keep' | 'order'
  // For 'order': the tied competitors, best first
  order: Id[]
  proposedBy: Id
  confirmedBy: Id | null
  confirmedByName?: string | null
}

export interface FinalTie {
  roundId: Id
  // Each shared place and the competitors who share it; empty when the final has no tie
  groups: Array<{ place: number; competitors: Array<{ competitorId: Id; backNumber: number | null; names: string[] }> }>
  decision: FinalTieDecision | null
}

export interface RecallTable {
  roundId: Id
  recallNumber: number
  adjudicatorCount: number
  submittedCount: number
  rows: RecallRow[]
  // How many will be recalled under the current decision
  recalled: number
  tie: { xCount: number; count: number; decision: TieDecision | null } | null
}

export interface SkatingRow {
  competitorId: Id
  backNumber: number | null
  names: string[]
  // Each adjudicator's placing, or 1 or 0 for an X in earlier rounds; null when they have not marked yet
  marks: Record<Id, number | null>
  // Single-dance final: how many adjudicators placed this competitor at or above 1st, 2nd, 3rd...
  majority: number[]
  // Single-dance final: the column (1 to n) ticked on the sheet, the first one where the couple holds a majority
  placedColumn: number | null
  check: string
  total: number
  // The place as the compere reads it; a shared place shows its best place, e.g. 2 for a tie for 2nd and 3rd
  place: number
  shared: boolean
  // Multi-dance final: the place in each dance, and the rule that decided the overall place
  dancePlaces: Array<{ dance: Dance; place: number }>
  // More than one dance: each dance's marks by adjudicator, its place, and in a final the Skating System working (counts per column, the ticked column)
  byDance: Array<{ dance: Dance; marks: Record<Id, number | null>; place: number | null; majority: number[]; placedColumn: number | null }>
  decidedBy: 'total' | 'rule10' | 'rule11' | 'shared' | null
  didNotDance?: boolean
}

export interface SkatingTable {
  roundId: Id
  kind: 'x' | 'placing'
  // False until every adjudicator on the panel has submitted; places are provisional until then
  complete: boolean
  adjudicators: Array<{ id: Id; letter: string }>
  places: number
  rows: SkatingRow[]
}

// What the barker needs: who is on the floor, and who comes next, so they can line the competitors up
export interface BarkerCompetitor {
  backNumber: number | null
  names: string[]
}

export interface BarkerHeat {
  // Null when the round has no heats (a final)
  heat: number | null
  competitors: BarkerCompetitor[]
}

export interface BarkerEvent {
  eventId: Id
  eventNumber: number
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  dances: Dance[]
  isSolo: boolean
  roundType: RoundType
  heats: BarkerHeat[]
}

export interface BarkerBoard {
  competitionName: string | null
  // The rounds on the floor now
  ongoing: BarkerEvent[]
  next: BarkerEvent | null
}

// One thing for the compere to read out; the compere steps through them in order
export interface Announcement {
  id: Id
  // results: the slide that says it is time for the results, before the first place is read
  kind: 'call' | 'recall' | 'finalists' | 'results' | 'result'
  roundId: Id
  eventNumber: number
  dances: Dance[]
  ageGroup: AgeGroup
  class: Class
  discipline: Discipline
  roundType: RoundType
  // call: the heat going to the floor
  heat: number | null
  // call: this heat is danced again
  redance?: boolean
  // How many couples each adjudicator selects in this round (its recall number); null in a final
  select: number | null
  // call, recall, finalists: the back numbers to read, lowest first
  numbers: number[]
  // Semi-final and final only: who the numbers are, for the wall to name them; empty in earlier rounds
  entries: Array<{ backNumber: number; names: string[]; teamName: string }>
  // result: one competitor and their place
  result: { place: number; backNumber: number | null; names: string[]; teamName: string; teamLogo?: string | null } | null
}

export interface PaymentMethod {
  name: string
  accountName: string
  number: string
  note?: string
}

// What the secretariat keeps about a team
export type TeamInput = Omit<Team, 'id'>

// Leaving paymentRequired out keeps what is saved, or turns it on for a new competition
export type CompetitionInput = Omit<Competition, 'id' | 'paymentRequired'> & { paymentRequired?: boolean }

export type EventInput = Omit<Event, 'id' | 'competitionId'>

export interface RankingFilter {
  ageGroup?: AgeGroup
  class?: Class
  discipline?: Discipline
}

// What the venue server says about its database copies
export interface BackupStatus {
  targets: Array<{ path: string; ok: boolean; lastBackupAt: Timestamp | null; error: string | null }>
  lastBackupAt: Timestamp | null
}

// The sample app's sign-in hints; the real server never sends these
export interface SampleCredentials {
  password: string
  usernames: string[]
  athleteEmail?: string
  coachEmail?: string
  teamEmail?: string
  pins: Array<{ letter: string; pin: string }>
}

// The membership fees and where teams send payment, set by the organizer. Event prices belong to each competition.
export interface PaymentSettings {
  memberships: MembershipFees
  methods: PaymentMethod[]
}

// ---- Entering a competition online ----

export type EntryRequestStatus = 'waiting' | 'approved' | 'rejected'

// What a team (or an athlete, for themselves) sends: who, which events, and the payment already made
export interface EntryRequestInput {
  competitorId: Id
  eventIds: Id[]
  // GCash, Maya or bank; cash and unpaid are for the venue
  method: PayMethod
  reference: string
  // A screenshot of the payment as a data URL
  receipt: string
}

export interface EntryRequest {
  id: Id
  competitorId: Id
  names: string[]
  competitionId: Id
  competitionName: string
  eventNumbers: number[]
  total: number
  warnings: string[]
  method: PayMethod
  reference: string
  status: EntryRequestStatus
  rejectedReason: string | null
  createdAt: Timestamp
  decidedAt: Timestamp | null
  // Who sent it: a team's account or an athlete
  requesterRole: 'team' | 'athlete'
  requesterName: string
  // Where the sender and the staff can see the screenshot; the staff list also carries the picture itself
  receiptUrl?: string
  receipt?: string
}

// A pop-up pushed to the screens of some roles the moment something needs their attention. Nothing is stored; it is only
// shown to whoever has a screen open at that moment.
export interface AlertNote {
  title: string
  detail: string
  // Where in the app it leads
  link: string | null
}

// What a delete would take with it, so a screen can show it before the person confirms
export type DeleteKind = 'event' | 'competition' | 'ageGroup' | 'eventKind' | 'class' | 'team' | 'coach' | 'competitor' | 'adjudicator' | 'staff' | 'athlete'

export interface DeleteImpactItem {
  label: string
  count: number
  // One line for each record, so the person can see exactly what the count is made of; empty for plain counts such as marks
  lines: string[]
  // 'delete' rows go; 'change' rows stay (people, adjudicators) and only lose a link to what is being deleted
  effect: 'delete' | 'change'
  // One sentence under the label saying what the list is
  hint?: string
  // Lines under a heading each (events under their competition); a line's second row, after a line break, is its detail
  groups?: Array<{ title: string; lines: string[] }>
}

export interface DeleteImpact {
  kind: DeleteKind
  id: string
  name: string
  // Set when it cannot be deleted yet, such as a team that still has dancers
  blocked: string | null
  // Replaces the usual line under the title, when the delete keeps the record (an adjudicator who marked is retired)
  note?: string
  items: DeleteImpactItem[]
}

// What the admin sets for the public home page
export interface SiteSettings {
  // A data URL, or null for the built-in picture
  heroImage: string | null
  // The picture beside the sign-in forms; null for the built-in one
  signInImage: string | null
}

// ---- The public report of one event, in the order of the printed result sheet ----

export interface EventReportPerson {
  competitorId: Id
  backNumber: number | null
  names: string[]
  team: string
}

export interface EventReportPlaced extends EventReportPerson {
  place: number
  placeFrom: number
  placeTo: number
}

// One round's marks, one row per competitor; a final lists placings, an earlier round the X marks (1) given
export interface EventReportRound {
  roundType: RoundType
  isFinal: boolean
  dances: Dance[]
  // Letters in the order of every marks array below
  letters: string[]
  rows: Array<
    EventReportPerson & {
      perDance: Array<{ dance: Dance; marks: Array<number | null>; place: number | null }>
      // A final: the place it was given; an earlier round: not used
      place: number | null
      // A final: the dance places added up; an earlier round: the X marks received
      total: number
      recalled: boolean | null
    }
  >
}

// The role accounts an admin can pick from for a competition's Scrutineer and Chief of Adjudicator
export interface OfficialChoices {
  scrutineers: string[]
  chiefsOfAdjudicator: string[]
  comperes: string[]
}

export interface EventReport {
  competition: { name: string; date: string; venue: string; organizer: string; executor: string }
  scrutineer: string
  chiefOfAdjudicator: string
  compere: string
  discJockey: string
  adjudicators: Array<{ letter: string; name: string }>
  // The final first, then each earlier round from the latest back: who was placed or cut in it
  listing: Array<{ roundType: RoundType; isFinal: boolean; rows: EventReportPlaced[] }>
  // Every competitor, best first, with what they got in each round they danced
  ranking: Array<EventReportPlaced & { rounds: Array<{ roundType: RoundType; isFinal: boolean; value: number }> }>
  // The final first, then each earlier round from the latest back
  rounds: EventReportRound[]
}

// One medal-winning entry of a competition: a top-three place in a final
export interface MedalAward {
  eventId: Id
  eventNumber: number
  ageGroup: Event['ageGroup']
  class: Event['class']
  discipline: Event['discipline']
  dances: Event['dances']
  place: number
  competitorId: Id
  names: string[]
  teamName: string
}
