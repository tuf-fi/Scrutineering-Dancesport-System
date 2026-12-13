import { RoundStatus } from '@bis/shared'
import { useLocation, useParams } from 'react-router'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/index.ts'
import { useCompetition, useDocumentTitle, useEvent, useRounds, useCatalog } from '../../hooks/index.ts'
import { eventCode, eventDances, formatDate } from '../../lib/format.ts'
import { EventReportView } from './EventReport.tsx'
import { PublicHeader } from './PublicHeader.tsx'

export function EventResultsPage() {
  const { eventGrade } = useCatalog()
  const { competitionId = '', eventId = '' } = useParams()
  // Opened from Results, it stays in Results: the nav and the back link
  const section = useLocation().pathname.startsWith('/results') ? 'results' : 'competitions'
  const event = useEvent(eventId)
  const competition = useCompetition(competitionId)
  const rounds = useRounds(eventId)
  useDocumentTitle(event.data ? `${eventCode(event.data)} ${eventDances(event.data)}` : 'Results')

  if (event.isError) return <ErrorState onRetry={() => void event.refetch()} />
  if (!event.data || !competition.data) return <Skeleton className="h-24 w-full max-w-xl" />

  const published = (rounds.data ?? []).filter((r) => r.status === RoundStatus.Published)
  const final = published.find((r) => r.recallNumber === null)

  return (
    <div className="flex flex-col gap-8">
      <PublicHeader
        back={{ to: `/${section}/${competitionId}`, label: competition.data.name }}
        eyebrow={formatDate(competition.data.date)}
        title={`${eventCode(event.data)} ${eventGrade(event.data)}`}
        description={
          <>
            <span className="block">{eventDances(event.data)}</span>
            <span className="block">{competition.data.venue}</span>
          </>
        }
      />

      {published.length > 0 ? (
        <EventReportView eventId={eventId} finalRoundId={final?.id} />
      ) : rounds.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <EmptyState title="No results yet" description="The results appear here once they are published." />
      )}
    </div>
  )
}
