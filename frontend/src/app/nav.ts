import { Role } from '@bis/shared'
import {
  Activity,
  ArrowLeftRight,
  Award,
  Banknote,
  Building2,
  CalendarClock,
  CalendarDays,
  Clock,
  ClipboardCheck,
  ClipboardList,
  History,
  Image as ImageIcon,
  IdCard,
  Inbox,
  Layers,
  Link2,
  ShieldCheck,
  LayoutGrid,
  FileText,
  ListChecks,
  ListOrdered,
  Trophy,
  UserX,
  Users,
  Medal,
  Megaphone,
  Wallet,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  // Matches only its own path, not nested ones (the section's landing screen)
  end?: boolean
  // Other paths that count as this item, like a profile under its list
  also?: string[]
  // Shown in the staff sidebar
  icon?: LucideIcon
  // The small heading this item sits under in the staff sidebar; items with the same one are shown together
  group?: string
}

export type StaffRole = typeof Role.Admin | typeof Role.Secretariat | typeof Role.Scrutineer | typeof Role.Chairperson

const scrutineerNav: NavItem[] = [
  { to: '/scrutineer', label: 'Rounds', end: true, icon: Layers, group: 'Running the day' },
  { to: '/scrutineer/heats', label: 'Heats', icon: LayoutGrid, group: 'Running the day' },
  { to: '/scrutineer/schedule', label: 'Schedule', icon: CalendarClock, group: 'Running the day' },
  { to: '/scrutineer/program', label: 'Program', icon: ListOrdered, group: 'Running the day' },
  { to: '/scrutineer/panels', label: 'Panels', icon: ClipboardCheck, group: 'Running the day' },
  { to: '/scrutineer/advancement', label: 'Advancement', icon: ListChecks, group: 'Running the day' },
  { to: '/scrutineer/live', label: 'Live board', icon: Activity, group: 'Marking and results' },
  { to: '/scrutineer/paper-marks', label: 'Paper marks', icon: FileText, group: 'Marking and results' },
  { to: '/scrutineer/recall', label: 'Recall', icon: ListChecks, group: 'Marking and results' },
  { to: '/scrutineer/results', label: 'Results', icon: Award, group: 'Marking and results' },
  { to: '/scrutineer/medals', label: 'Medal tally', icon: Medal, group: 'Marking and results' },
  { to: '/scrutineer/incidents', label: 'Incidents', icon: UserX, group: 'Marking and results' },
  { to: '/scrutineer/certificates', label: 'Certificates', icon: Award, group: 'Marking and results' },
  { to: '/scrutineer/security', label: 'Security', icon: ShieldCheck, group: 'System' },
]

// The secretariat's work. The admin can do all of it too, so these screens sit in the admin's menu as well.
const entriesNav: NavItem[] = [
  { to: '/secretariat', label: 'Events', end: true, icon: CalendarDays, group: 'Entries' },
  { to: '/secretariat/teams', label: 'Teams', icon: Building2, group: 'Entries' },
  { to: '/secretariat/coaches', label: 'Coaches', icon: Users, group: 'Entries' },
  { to: '/secretariat/athletes', label: 'Athletes', icon: IdCard, group: 'Entries' },
  { to: '/secretariat/entry-requests', label: 'Entry requests', icon: Inbox, group: 'Entries' },
  { to: '/secretariat/account-links', label: 'Account links', icon: Link2, group: 'Entries' },
  { to: '/secretariat/profile-changes', label: 'Profile changes', icon: ArrowLeftRight, group: 'Entries' },
  { to: '/secretariat/late-entries', label: 'Late entries', icon: Clock, group: 'Entries' },
]
const dayNav: NavItem[] = [
  { to: '/secretariat/schedule', label: 'Schedule', icon: CalendarClock, group: 'The day' },
  { to: '/secretariat/heats', label: 'Heats', icon: LayoutGrid, group: 'The day' },
  { to: '/secretariat/program', label: 'Program', icon: ListOrdered, group: 'The day' },
  { to: '/secretariat/event-list', label: 'Event list', icon: ClipboardList, group: 'The day' },
  { to: '/secretariat/medals', label: 'Medal tally', icon: Medal, group: 'The day' },
]

export const staffNav: Record<StaffRole, NavItem[]> = {
  admin: [
    { to: '/admin/competitions', label: 'Competitions', icon: Trophy, group: 'Setup' },
    { to: '/admin/past-competition', label: 'Past competition', icon: History, group: 'Setup' },
    { to: '/admin/categories', label: 'Kinds, classes and age groups', icon: Layers, group: 'Setup' },
    { to: '/admin/adjudicators', label: 'Adjudicators and panels', icon: ClipboardCheck, group: 'Setup' },
    ...entriesNav,
    ...dayNav,
    // The scrutineer's and the chairperson's screens; the admin can do all of it too
    { to: '/scrutineer', label: 'Rounds', end: true, icon: Layers, group: 'The day' },
    { to: '/scrutineer/advancement', label: 'Advancement', icon: ListChecks, group: 'The day' },
    { to: '/scrutineer/live', label: 'Live board', icon: Activity, group: 'The day' },
    { to: '/scrutineer/paper-marks', label: 'Paper marks', icon: FileText, group: 'The day' },
    { to: '/scrutineer/recall', label: 'Recall', icon: ListChecks, group: 'The day' },
    { to: '/admin/results', label: 'Results', icon: Award, group: 'The day' },
    { to: '/admin/incidents', label: 'Incidents', icon: UserX, group: 'The day' },
    { to: '/admin/points', label: 'Points table', icon: ListOrdered, group: 'Scoring and fees' },
    { to: '/admin/payments', label: 'Payments', icon: Wallet, group: 'Scoring and fees' },
    { to: '/admin/fees', label: 'Fees and payment details', icon: Banknote, group: 'Scoring and fees' },
    { to: '/admin/offline-day', label: 'Offline day', icon: WifiOff, group: 'System' },
    { to: '/admin/certificates', label: 'Certificates', icon: Award, group: 'System' },
    { to: '/admin/site', label: 'Home page', icon: ImageIcon, group: 'System' },
    { to: '/admin/staff', label: 'Staff accounts', icon: Users, group: 'System' },
    { to: '/admin/security', label: 'Security', icon: ShieldCheck, group: 'System' },
  ],
  secretariat: [...entriesNav, ...dayNav, { to: '/secretariat/panels', label: 'Panels', icon: ClipboardCheck, group: 'The day' }, { to: '/secretariat/security', label: 'Security', icon: ShieldCheck, group: 'System' }],
  scrutineer: scrutineerNav,
  // The chairperson watches, marks on paper, decides ties, reads results, and sees the program and the athletes; starts and takes rounds off the floor; setting up the rest is the scrutineer's
  chairperson: [
    ...scrutineerNav.filter((item) => ['/scrutineer', '/scrutineer/schedule', '/scrutineer/program', '/scrutineer/live', '/scrutineer/paper-marks', '/scrutineer/recall', '/scrutineer/results', '/scrutineer/medals', '/scrutineer/incidents', '/scrutineer/security'].includes(item.to)),
    { to: '/secretariat/athletes', label: 'Athletes', icon: IdCard, group: 'Entries' },
  ],
}

export const publicNav: NavItem[] = [
  { to: '/', label: 'Home', end: true },
  { to: '/competitions', label: 'Competitions' },
  { to: '/live', label: 'Live board' },
  { to: '/athletes', label: 'Athletes', also: ['/competitors'] },
  { to: '/results', label: 'Results' },
  { to: '/standings', label: 'Standings' },
]

// The announcer has one screen; the account page's sidebar offers it so there is a way back
export const compereNav: NavItem[] = [{ to: '/compere', label: 'Announcer', icon: Megaphone, group: 'The day' }]

// The barker has two screens: the floor now, and the next event
export const barkerNav: NavItem[] = [
  { to: '/barker', label: 'On the floor', icon: Megaphone, group: 'The day', end: true },
  { to: '/barker/next', label: 'Up next', icon: Clock, group: 'The day' },
]


// The developer account: the admin's menu plus every other staff screen, each once
export const devNav: NavItem[] = (() => {
  const all = [...staffNav.admin, ...staffNav.scrutineer, ...staffNav.secretariat, ...staffNav.chairperson, ...compereNav, ...barkerNav]
  const seen = new Set<string>()
  return all.filter((i) => !seen.has(i.to) && !seen.has(i.label + i.group) && seen.add(i.to) && seen.add(i.label + i.group))
})()

// Staff and adjudicators sign in here; it is not linked from any public page
export const STAFF_SIGN_IN = '/staff-access'

// A page to return to after signing in; only a path on this site counts
export const safeNext = (value: string | null | undefined) => (value && /^\/(?!\/)/.test(value) ? value : null)

// The entry page for one competition; someone signed out signs in first and then lands on it
export function registerPath(competitionId: string, signedIn: boolean) {
  const enter = `/team/register?competition=${competitionId}`
  return signedIn ? enter : `/login?as=team&next=${encodeURIComponent(enter)}`
}

// Where each role lands after signing in
export const roleHome: Record<Role, string> = {
  admin: '/admin',
  secretariat: '/secretariat',
  scrutineer: '/scrutineer',
  chairperson: '/scrutineer/live',
  adjudicator: '/adjudicator/waiting',
  athlete: '/athlete',
  coach: '/coach',
  team: '/team',
  compere: '/compere',
  barker: '/barker',
  public: '/',
}
