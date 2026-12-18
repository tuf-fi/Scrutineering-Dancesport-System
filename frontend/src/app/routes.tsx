import { Role } from '@bis/shared'
import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { AdjudicatorsPage } from '../features/admin/AdjudicatorsPage.tsx'
import { CategoriesPage } from '../features/admin/CategoriesPage.tsx'
import { CompetitionsPage } from '../features/admin/CompetitionsPage.tsx'
import { EventListPage } from '../features/admin/EventListPage.tsx'
import { EventListPrintPage } from '../features/print/EventListPrintPage.tsx'
import { OfflineDayPage } from '../features/admin/OfflineDayPage.tsx'
import { PastImportPage } from '../features/admin/PastImportPage.tsx'
import { PaymentsPage } from '../features/admin/PaymentsPage.tsx'
import { FeesPage } from '../features/admin/FeesPage.tsx'
import { SitePage } from '../features/admin/SitePage.tsx'
import { TeamsPage } from '../features/secretariat/TeamsPage.tsx'
import { PrivacyPage } from '../features/public/PrivacyPage.tsx'
import { PointsPage } from '../features/admin/PointsPage.tsx'
import { StaffPage } from '../features/admin/StaffPage.tsx'
import { AccountPage, AthletePage, EditAccountPage, EntriesPage, MembershipPage, NotificationsPage, PaymentsPage as MyPaymentsPage, PasswordPage, RankingsPage as MyRankingsPage, ResultsPage as MyResultsPage } from '../features/athlete/AthletePage.tsx'
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from '../features/auth/EmailLinkPages.tsx'
import { AthleteSignIn, MemberSignIn, SignInPage } from '../features/athlete/AthleteSignIn.tsx'
import { EntryRequestsPage } from '../features/secretariat/EntryRequestsPage.tsx'
import { AccountLinksPage } from '../features/secretariat/AccountLinksPage.tsx'
import { ProfileChangesPage } from '../features/secretariat/ProfileChangesPage.tsx'
import { AthletesPage } from '../features/secretariat/AthletesPage.tsx'
import { AdjudicatorSignIn } from '../features/adjudicator/AdjudicatorSignIn.tsx'
import { MarkPage } from '../features/adjudicator/MarkPage.tsx'
import { SubmittedPage } from '../features/adjudicator/SubmittedPage.tsx'
import { Waiting } from '../features/adjudicator/Waiting.tsx'
import { StaffAccountPage } from '../features/auth/StaffAccountPage.tsx'
import { StaffSignIn } from '../features/auth/StaffSignIn.tsx'
import { DesignPreview } from '../features/dev/DesignPreview.tsx'
import { BarkerPage } from '../features/barker/BarkerPage.tsx'
import { CompereHome } from '../features/compere/CompereHome.tsx'
import { CompetitionPage } from '../features/public/CompetitionPage.tsx'
import { CompetitionsPage as PublicCompetitionsPage } from '../features/public/CompetitionsPage.tsx'
import { EventResultsPage } from '../features/public/EventResultsPage.tsx'
import { HomePage } from '../features/public/HomePage.tsx'
import { CompetitorPage } from '../features/public/CompetitorPage.tsx'
import { AthleteDirectoryPage } from '../features/public/AthleteDirectoryPage.tsx'
import { RankingsPage } from '../features/public/RankingsPage.tsx'
import { HeatsPage } from '../features/scrutineer/HeatsPage.tsx'
import { IncidentsPage } from '../features/scrutineer/IncidentsPage.tsx'
import { PaperMarksPage } from '../features/scrutineer/PaperMarksPage.tsx'
import { LivePage } from '../features/scrutineer/LivePage.tsx'
import { RecallPage } from '../features/scrutineer/RecallPage.tsx'
import { ResultsPage } from '../features/scrutineer/ResultsPage.tsx'
import { RoundsPage } from '../features/scrutineer/RoundsPage.tsx'
import { CertificateLayoutPage } from '../features/scrutineer/CertificateLayoutPage.tsx'
import { AdvancementPage } from '../features/scrutineer/AdvancementPage.tsx'
import { PanelsPage } from '../features/secretariat/PanelsPage.tsx'
import { CertificatesPage } from '../features/print/CertificatesPage.tsx'
import { BlankSheetsPage } from '../features/print/BlankSheetsPage.tsx'
import { FinalResultsPage } from '../features/print/FinalResultsPage.tsx'
import { HeatListPage } from '../features/print/HeatListPage.tsx'
import { PrintIndexPage } from '../features/print/PrintIndexPage.tsx'
import { ProgramPrintPage } from '../features/print/ProgramPrintPage.tsx'
import { PinCardsPage } from '../features/print/PinCardsPage.tsx'
import { ProgramQrPrintPage } from '../features/print/ProgramQrPrintPage.tsx'
import { MemberCardsPage } from '../features/print/MemberCardsPage.tsx'
import { MyCardPage } from '../features/card/MyCardPage.tsx'
import { CheckMemberPage } from '../features/public/CheckMemberPage.tsx'
import { QualifiedPage } from '../features/print/QualifiedPage.tsx'
import { ScoresPage } from '../features/print/ScoresPage.tsx'
import { EventPage } from '../features/secretariat/EventPage.tsx'
import { EventsPage } from '../features/secretariat/EventsPage.tsx'
import { CoachesPage } from '../features/secretariat/CoachesPage.tsx'
import { LateEntriesPage } from '../features/secretariat/LateEntriesPage.tsx'
import { SecurityPage } from '../features/account/SecurityPage.tsx'
import { ProgramPage as ProgramPublicPage } from '../features/public/ProgramPage.tsx'
import { LivePublicPage } from '../features/public/LivePublicPage.tsx'
import { LiveNowPage } from '../features/public/LiveNowPage.tsx'
import { ProgramPage } from '../features/secretariat/ProgramPage.tsx'
import { MedalsPage } from '../features/secretariat/MedalsPage.tsx'
import { SchedulePage } from '../features/secretariat/SchedulePage.tsx'
import { AdjudicatorLayout } from './layouts/AdjudicatorLayout.tsx'
import { CompereLayout } from './layouts/CompereLayout.tsx'
import { PrintLayout } from './layouts/PrintLayout.tsx'
import { StaffLayout } from './layouts/StaffLayout.tsx'
import { PublicLayout } from './layouts/TopNavLayout.tsx'
import { STAFF_SIGN_IN } from './nav.ts'
import { MemberAccountPage, MemberDancersPage, MemberEditPage, MemberEntriesPage, MemberHome, MemberRegisterPage, MemberRequestsPage, MemberLinkPage, MemberNotificationsPage, MemberPasswordPage, MemberMembershipPage, MemberPaymentsPage, MemberRankingsPage, MemberResultsPage } from '../features/athlete/MemberHome.tsx'
import { NotFound } from './NotFound.tsx'
import { LegacyRankings } from './LegacyRankings.tsx'
import { StaffNotificationsPage } from '../features/auth/StaffNotificationsPage.tsx'
import { RequireRole } from './RequireRole.tsx'
import { RootLayout } from './RootLayout.tsx'

const STAFF = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson]

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: STAFF_SIGN_IN, element: <StaffSignIn /> },

      {
        path: '/adjudicator',
        children: [
          { index: true, element: <AdjudicatorSignIn /> },
          {
            element: <RequireRole roles={[Role.Adjudicator]} signInPath="/adjudicator" />,
            children: [
              {
                element: <AdjudicatorLayout />,
                children: [
                  { path: 'waiting', element: <Waiting /> },
                  { path: 'mark', element: <MarkPage /> },
                  { path: 'submitted', element: <SubmittedPage /> },
                ],
              },
            ],
          },
        ],
      },

      // The public sign-in for athletes, coaches and teams; staff use their own address
      { path: '/login', element: <SignInPage /> },
      { path: '/sign-in', element: <Navigate to="/login" replace /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },

      {
        path: '/athlete',
        children: [
          { path: 'sign-in', element: <AthleteSignIn /> },
          {
            element: <RequireRole roles={[Role.Athlete]} signInPath="/athlete/sign-in" />,
            children: [
              {
                element: <PublicLayout />,
                children: [
                  {
                    element: <AthletePage />,
                    children: [
                      { index: true, element: <AccountPage /> },
                      { path: 'edit', element: <EditAccountPage /> },
                      { path: 'id-card', element: <MyCardPage /> },
                      { path: 'membership', element: <MembershipPage /> },
                      { path: 'payments', element: <MyPaymentsPage /> },
                      { path: 'results', element: <MyResultsPage /> },
                      { path: 'rankings', element: <MyRankingsPage /> },
                      { path: 'entries', element: <EntriesPage /> },
                      { path: 'notifications', element: <NotificationsPage /> },
                      { path: 'password', element: <PasswordPage /> },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },

      ...(['coach', 'team'] as const).map((kind) => ({
        path: `/${kind}`,
        children: [
          { path: 'sign-in', element: <MemberSignIn kind={kind} /> },
          {
            element: <RequireRole roles={[kind === 'team' ? Role.Team : Role.Coach]} signInPath={`/${kind}/sign-in`} />,
            children: [
              {
                element: <PublicLayout />,
                children: [
                  {
                    element: <MemberHome />,
                    children: [
                      { index: true, element: <MemberAccountPage /> },
                      { path: 'link', element: <MemberLinkPage /> },
                      { path: 'edit', element: <MemberEditPage /> },
                      { path: 'notifications', element: <MemberNotificationsPage /> },
                      { path: 'dancers', element: <MemberDancersPage /> },
                      { path: 'results', element: <MemberResultsPage /> },
                      { path: 'rankings', element: <MemberRankingsPage /> },
                      { path: 'entries', element: <MemberEntriesPage /> },
                      { path: 'password', element: <MemberPasswordPage /> },
                      ...(kind === 'coach' ? [{ path: 'id-card', element: <MyCardPage /> }] : []),
                      ...(kind === 'team'
                        ? [
                            { path: 'payments', element: <MemberPaymentsPage /> },
                            { path: 'membership', element: <MemberMembershipPage /> },
                            { path: 'register', element: <MemberRegisterPage /> },
                            { path: 'requests', element: <MemberRequestsPage /> },
                          ]
                        : []),
                    ],
                  },
                ],
              },
            ],
          },
        ],
      })),

      {
        path: '/admin',
        element: <RequireRole roles={[Role.Admin]} signInPath={STAFF_SIGN_IN} />,
        children: [
          {
            element: <StaffLayout />,
            children: [
              { index: true, element: <Navigate to="/admin/competitions" replace /> },
              { path: 'competitions', element: <CompetitionsPage /> },
              { path: 'categories', element: <CategoriesPage /> },
              { path: 'staff', element: <StaffPage /> },
              { path: 'adjudicators', element: <AdjudicatorsPage /> },
              { path: 'points', element: <PointsPage /> },
              { path: 'payments', element: <PaymentsPage /> },
              { path: 'fees', element: <FeesPage /> },
              { path: 'offline-day', element: <OfflineDayPage /> },
              { path: 'past-competition', element: <PastImportPage /> },
              { path: 'site', element: <SitePage /> },
              { path: 'results', element: <ResultsPage /> },
              { path: 'incidents', element: <IncidentsPage /> },
              { path: 'event-list', element: <EventListPage /> },
              { path: 'certificates', element: <CertificateLayoutPage /> },
              { path: 'security', element: <SecurityPage /> },
            ],
          },
        ],
      },
      {
        path: '/secretariat',
        element: <RequireRole roles={[Role.Secretariat, Role.Admin, Role.Chairperson]} signInPath={STAFF_SIGN_IN} />,
        children: [
          {
            element: <StaffLayout />,
            children: [
              // The chairperson only sees the athletes list here
              { path: 'athletes', element: <AthletesPage /> },
              {
                element: <RequireRole roles={[Role.Secretariat, Role.Admin]} signInPath={STAFF_SIGN_IN} />,
                children: [
                  { index: true, element: <EventsPage /> },
                  { path: 'events/:eventId', element: <EventPage /> },
                  { path: 'teams', element: <TeamsPage /> },
                  { path: 'coaches', element: <CoachesPage /> },
                  { path: 'account-links', element: <AccountLinksPage /> },
                  { path: 'profile-changes', element: <ProfileChangesPage /> },
                  { path: 'entry-requests', element: <EntryRequestsPage /> },
                  { path: 'late-entries', element: <LateEntriesPage /> },
                  { path: 'schedule', element: <SchedulePage /> },
                  { path: 'heats', element: <HeatsPage /> },
                  { path: 'program', element: <ProgramPage /> },
                  { path: 'event-list', element: <EventListPage /> },
                  { path: 'medals', element: <MedalsPage /> },
                  { path: 'panels', element: <PanelsPage /> },
                  { path: 'security', element: <SecurityPage /> },
                ],
              },
            ],
          },
        ],
      },
      {
        path: '/scrutineer',
        element: <RequireRole roles={[Role.Scrutineer, Role.Chairperson, Role.Admin]} signInPath={STAFF_SIGN_IN} />,
        children: [
          {
            element: <StaffLayout />,
            children: [
              { index: true, element: <RoundsPage /> },
              {
                element: <RequireRole roles={[Role.Scrutineer, Role.Admin]} signInPath={STAFF_SIGN_IN} />,
                children: [
                  { path: 'heats', element: <HeatsPage /> },
                  { path: 'panels', element: <PanelsPage /> },
                  { path: 'advancement', element: <AdvancementPage /> },
                  { path: 'certificates', element: <CertificateLayoutPage /> },
                ],
              },
              { path: 'paper-marks', element: <PaperMarksPage /> },
              { path: 'schedule', element: <SchedulePage /> },
              { path: 'program', element: <ProgramPage /> },
              { path: 'live', element: <LivePage /> },
              { path: 'recall', element: <RecallPage /> },
              { path: 'results', element: <ResultsPage /> },
              { path: 'medals', element: <MedalsPage /> },
              { path: 'incidents', element: <IncidentsPage /> },
              { path: 'security', element: <SecurityPage /> },
            ],
          },
        ],
      },

      { path: '/mc', element: <Navigate to="/compere" replace /> },
      {
        path: '/compere',
        element: <RequireRole roles={[Role.Compere, Role.Chairperson]} signInPath={STAFF_SIGN_IN} />,
        children: [{ element: <CompereLayout />, children: [{ index: true, element: <CompereHome /> }] }],
      },

      {
        path: '/barker',
        element: <RequireRole roles={[Role.Barker, ...STAFF]} signInPath={STAFF_SIGN_IN} />,
        children: [{ element: <StaffLayout />, children: [{ index: true, element: <BarkerPage view="floor" /> }, { path: 'next', element: <BarkerPage view="next" /> }] }],
      },

      {
        // What the system told this staff member, kept after its pop-up is gone
        path: '/notifications',
        element: <RequireRole roles={[...STAFF, Role.Compere, Role.Barker]} signInPath={STAFF_SIGN_IN} />,
        children: [{ element: <StaffLayout />, children: [{ index: true, element: <StaffNotificationsPage /> }] }],
      },

      {
        // Every staff member's own account: their name and their password
        path: '/account',
        element: <RequireRole roles={[...STAFF, Role.Compere, Role.Barker]} signInPath={STAFF_SIGN_IN} />,
        children: [{ element: <StaffLayout />, children: [{ index: true, element: <StaffAccountPage /> }] }],
      },

      {
        path: '/print',
        element: <RequireRole roles={STAFF} signInPath={STAFF_SIGN_IN} />,
        children: [
          {
            element: <PrintLayout />,
            children: [
              { index: true, element: <PrintIndexPage /> },
              { path: 'event-list/:competitionId', element: <EventListPrintPage /> },
              { path: 'heats/:eventId', element: <HeatListPage /> },
              { path: 'recall/:eventId', element: <QualifiedPage /> },
              { path: 'scores/:eventId', element: <ScoresPage /> },
              { path: 'results/:eventId', element: <FinalResultsPage /> },
              { path: 'certificates/:eventId', element: <CertificatesPage /> },
              { path: 'blank-sheets/:eventId', element: <BlankSheetsPage /> },
              { path: 'pin-cards/:competitionId', element: <PinCardsPage /> },
              { path: 'program-qr/:competitionId', element: <ProgramQrPrintPage /> },
              { path: 'member-cards/:kind', element: <MemberCardsPage /> },
            ],
          },
        ],
      },

      // The program is public, so its printout is too
      {
        path: '/competitions/:competitionId/program/print',
        element: <PrintLayout />,
        children: [{ index: true, element: <ProgramPrintPage /> }],
      },

      ...(import.meta.env.DEV ? [{ path: '/dev/design', element: <DesignPreview /> }] : []),

      {
        path: '/',
        element: <PublicLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'competitions', element: <PublicCompetitionsPage /> },
          { path: 'competitions/:competitionId', element: <CompetitionPage /> },
          { path: 'competitions/:competitionId/program', element: <ProgramPublicPage /> },
          { path: 'live/:competitionId', element: <LivePublicPage /> },
          { path: 'live', element: <LiveNowPage /> },
          { path: 'competitions/:competitionId/events/:eventId', element: <EventResultsPage /> },
          { path: 'results', element: <PublicCompetitionsPage results /> },
          { path: 'results/:competitionId', element: <CompetitionPage resultsOnly /> },
          { path: 'results/:competitionId/events/:eventId', element: <EventResultsPage /> },
          { path: 'athletes', element: <AthleteDirectoryPage /> },
          { path: 'standings', element: <RankingsPage /> },
          { path: 'rankings', element: <LegacyRankings /> },
          { path: 'privacy', element: <PrivacyPage /> },
          { path: 'verify/:membershipId', element: <CheckMemberPage /> },
          { path: 'competitors/:id', element: <CompetitorPage /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
